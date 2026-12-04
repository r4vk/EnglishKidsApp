# M4 Pipeline AI — plan implementacji

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gdy admin doda słówko, worker w tle znajduje dla niego obrazki (Openverse + Wikimedia, ocena wizyjna, w razie braku: obrazek AI) i generuje wymowę; admin widzi postęp, błędy z „Ponów”, przyciski ponownego generowania i licznik budżetu.

**Architecture:** Kolejka w tabeli `jobs` (claim przez `FOR UPDATE SKIP LOCKED`), osobny proces `worker.js` z tego samego obrazu. Dostawca AI i źródło obrazków to interfejsy z dwiema implementacjami: atrapa (pliki z `seed-assets`, bez sieci — dev, CI, E2E) i prawdziwa (OpenAI + Openverse + Wikimedia). Worker nigdy nie zmienia plików słówka zatwierdzonego, więc nie zmienia tego, co widzą dzieci, i nie musi unieważniać migawki treści w procesie aplikacji.

**Tech Stack:** Node 26, TypeScript 7, Hono, Drizzle + Postgres 16, sharp, Zod 4, React 19, Vitest 5, Playwright 1.65.

**Spec:** [../specs/2026-12-04-englishkidsapp-design.md](../specs/2026-12-04-englishkidsapp-design.md) (sekcje 7.2–7.5, 8, 10)

## Global Constraints

- Licencje obrazków z wyszukiwarek: tylko CC0, PDM (domena publiczna), CC BY, CC BY-SA; nigdy NC ani ND (spec 7.3).
- Do ~20 kandydatów z wyszukiwania, ocena 0–10 z uzasadnieniem, najlepsze 4 powyżej progu zostają kandydatami; brak takich → automatycznie `generate_image` (spec 7.3). Próg: **6**, liczba: **4**, wyniki z każdego źródła: **10**.
- `generate_image`: stały styl „prosta, kolorowa ilustracja dla dzieci, jeden obiekt, białe tło, bez napisów”, **2 warianty** (spec 7.3).
- Obrazki: WebP ~512 px, nazwa = hash treści (`processImage` + `storeMediaFile` z M3).
- Admin zawsze zatwierdza; worker nigdy nie ustawia statusu `approved` i nie zmienia obrazka ani nagrania słówka, które jest `approved`.
- Budżet miesięczny `EK_MONTHLY_BUDGET_USD`: po wyczerpaniu worker nie bierze nowych zadań, admin widzi komunikat (spec 7.5). Miesiąc liczony w UTC.
- Do 3 prób z przerwą; potem słówko `failed` z treścią błędu i przyciskiem „Ponów” (spec 7.5).
- Dev i CI: `EK_AI_PROVIDER=mock` (domyślnie) — zero ruchu sieciowego. Prod: `openai` + klucz (już wymuszone w `config.ts`).
- Wikimedia wymaga opisowego User-Agent: `EnglishKidsApp (+https://github.com/r4vk/EnglishKidsApp)` — bez e-maila.
- Repo publiczne: żadnych kluczy, adresów IP ani szczegółów infrastruktury. Klucz OpenAI tylko w env.
- Komunikaty dla admina po polsku; kod, nazwy i komentarze po angielsku (jak w M1–M3).

## Review Focus

1. OpenAI odpowiada 429/5xx albo zwraca ocenę spoza 0–10 lub nie-JSON → próba się powtarza, po 3 próbach słówko `failed` z czytelnym błędem; ocena spoza zakresu jest przycinana, nie wywraca zadania.
2. Wynik wyszukiwania z licencją NC/ND/nieznaną, miniatura 404, nie-obrazek albo plik > 5 MB → ten jeden wynik jest pomijany, zadanie idzie dalej.
3. Restart workera w trakcie zadania lub dwa workery naraz → żadne zadanie nie jest brane dwa razy; „wiszące” `running` wraca do kolejki, a liczba prób dalej jest ograniczona.
4. Admin zatwierdza, zmienia tekst albo usuwa słówko, gdy jego zadanie trwa → worker nie rusza plików zatwierdzonego słówka, nagranie starego tekstu jest odrzucane, zadanie usuniętego słówka kończy się bez błędu.
5. Budżet dokładnie osiągnięty, przekroczony w trakcie miesiąca, nowy miesiąc; usunięcie słówka → worker staje i rusza w nowym miesiącu; usunięcie słówka nie zmniejsza wydanej kwoty.

---

### Task 1: Kolejka zadań i status słówka

**Files:**
- Create: `apps/server/src/ai/queue.ts`
- Modify: `apps/server/src/db/schema.ts` (`jobs.wordId`: `onDelete: "set null"`), nowa migracja z `drizzle-kit generate`
- Modify: `apps/server/src/admin/rules.ts` (dodaj `pipelineStatus`)
- Modify: `packages/shared/src/admin-api.ts` (`JobType`, `AdminJob`, `AiStatus`)
- Test: `apps/server/test/ai-queue.test.ts`, `apps/server/test/admin-rules.test.ts`

**Interfaces:**
- Produces (shared): `JobType = z.enum(["find_images","generate_image","generate_audio"])`; `AdminJob = {type: JobType, status: "queued"|"running"|"failed", error: string|null}`; `AiStatus = {provider: "mock"|"openai", spentUsd: number, budgetUsd: number, exhausted: boolean, queued: number, running: number, failed: number}`.
- Produces (queue.ts):
  - `MAX_ATTEMPTS = 3`, `BACKOFF_MS = [30_000, 120_000]`
  - `interface ClaimedJob { id: number; type: JobType; wordId: number | null; attempts: number }`
  - `enqueue(db, type: JobType, wordId: number): Promise<number>` — jeśli dla słówka jest już `queued` zadanie tego typu, zwraca jego id (bez duplikatu).
  - `claimNext(db, now?: Date): Promise<ClaimedJob | null>` — jedno `UPDATE … WHERE id = (SELECT … WHERE status='queued' AND run_after <= now ORDER BY run_after, id FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING …`, ustawia `running`, `attempts+1`, `updated_at=now`.
  - `completeJob(db, id, costUsd: number): Promise<void>` — `done`, dolicza koszt.
  - `failJob(db, id, error: string, costUsd: number, now?: Date): Promise<"retry"|"failed">` — dolicza koszt; `attempts < MAX_ATTEMPTS` → `queued`, `run_after = now + BACKOFF_MS[attempts-1]`; inaczej `failed`. Błąd obcięty do 500 znaków.
  - `requeueStale(db, olderThan: Date): Promise<number>` — `running` z `updated_at < olderThan`: przy `attempts >= MAX_ATTEMPTS` → `failed` z błędem „Zadanie przerwane (restart workera).”, inaczej → `queued`.
  - `monthSpentUsd(db, now?: Date): Promise<number>` — suma `cost_usd` zadań utworzonych od początku miesiąca UTC.
  - `wordJobs(db, wordId): Promise<AdminJob[]>` — dla każdego typu **najnowsze** zadanie (po id), jeśli nie jest `done`.
  - `queueCounts(db): Promise<{queued, running, failed}>` — `failed` liczy tylko zadania, które są najnowsze dla swojej pary (słówko, typ).
  - `refreshWordStatus(db, wordId): Promise<void>` — liczy `pipelineStatus` i zapisuje `words.status`.
- Produces (rules.ts): `pipelineStatus(w: {hasImage, hasAudio, approved: boolean, active: boolean, failed: JobType[]}): WordStatus` — kolejność: zatwierdzone z obrazkiem i nagraniem → `approved`; `active` → `processing`; nieudane `find_images`/`generate_image` bez obrazka albo `generate_audio` bez nagrania → `failed`; inaczej `wordStatus(...)`.

- [ ] **Step 1: Testy reguły** w `admin-rules.test.ts`: `pipelineStatus` dla: approved+active → `approved`; active → `processing`; failed `generate_audio` bez nagrania → `failed`; failed `find_images`, ale obrazek wgrany ręcznie i jest nagranie → `needs_review`; brak zadań → jak `wordStatus`.
- [ ] **Step 2: Testy kolejki** w `ai-queue.test.ts` (prawdziwy Postgres, `useTestDb`):
  - `enqueue does not duplicate a queued job of the same type`
  - `claimNext takes the oldest due job and skips future ones` (`run_after` w przyszłości nie jest brany)
  - `two concurrent claims never return the same job` (`Promise.all` dwóch `claimNext` przy jednym zadaniu → jeden `null`)
  - `failJob retries with backoff, then fails after 3 attempts` (run_after = now+30 s, potem +120 s, trzecia porażka → `"failed"`)
  - `failJob and completeJob add up the cost`
  - `requeueStale puts a hung job back and fails one that used all attempts`
  - `monthSpentUsd counts only this UTC month` (zadanie z `created_at` z poprzedniego miesiąca pominięte)
  - `deleting a word keeps its jobs and their cost` (po migracji `word_id` → `NULL`, koszt nadal w sumie)
  - `wordJobs shows the latest job per type and hides a failure superseded by a newer job`
  - `refreshWordStatus marks a word processing while a job is queued`
- [ ] **Step 3:** Uruchom `pnpm --filter @ek/server test -- ai-queue admin-rules` → FAIL (brak modułu / funkcji).
- [ ] **Step 4:** Zmień FK w `schema.ts`, wygeneruj migrację (`pnpm --filter @ek/server drizzle-kit generate --name jobs_word_set_null`), dodaj typy w shared, zaimplementuj `queue.ts` i `pipelineStatus`.
- [ ] **Step 5:** `pnpm --filter @ek/server test` → PASS (cały pakiet; `schema.test.ts` też).
- [ ] **Step 6: Commit** `feat(server): job queue and pipeline word status`

### Task 2: Dostawca AI — atrapa i OpenAI

**Files:**
- Modify: `apps/server/src/config.ts` (+ `config.test.ts`)
- Create: `apps/server/src/ai/provider.ts`, `apps/server/src/ai/mock-provider.ts`, `apps/server/src/ai/openai-provider.ts`
- Test: `apps/server/test/ai-openai.test.ts`, `apps/server/test/ai-mock.test.ts`

**Interfaces:**
- Produces (config): `Config.openai: { visionModel: string; imageModel: string; imageQuality: "low"|"medium"|"high"; ttsMode: "speech"|"chat-audio"; ttsModel: string; ttsVoice: string }`, `Config.workerPollMs: number`. Zmienne: `EK_OPENAI_VISION_MODEL` (domyślnie `gpt-5-mini`), `EK_OPENAI_IMAGE_MODEL` (`gpt-image-2`), `EK_OPENAI_IMAGE_QUALITY` (`medium`), `EK_OPENAI_TTS_MODE` (`speech`), `EK_OPENAI_TTS_MODEL` (domyślnie `gpt-4o-mini-tts` dla `speech`, `gpt-audio-1.5` dla `chat-audio`), `EK_OPENAI_TTS_VOICE` (`fable`), `EK_WORKER_POLL_MS` (`2000`).
- Produces (provider.ts):
  ```ts
  interface Meter { usd: number }                       // handler dolicza koszty na bieżąco
  interface ScoreInput { word: string; hint: string | null; title: string; image: Uint8Array; mime: string }
  interface AiProvider {
    scoreImage(input: ScoreInput, meter: Meter): Promise<{ score: number; reason: string }>; // score przycięty do 0–10
    generateImages(input: { word: string; hint: string | null }, meter: Meter): Promise<Uint8Array[]>; // 2 obrazki
    speak(text: string, meter: Meter): Promise<Uint8Array>; // MP3
  }
  class AiError extends Error {}                        // komunikat czytelny dla admina
  ```
- Produces: `mockProvider(): AiProvider` — `scoreImage`: 9, gdy `title` zawiera słowo (bez wielkości liter), inaczej 2, powód po polsku; `generateImages`: 2 różne proste SVG (kolorowe kształty, bez tekstu); `speak`: `seed-assets/<słowo>.mp3`, a gdy go nie ma — `apple.mp3`. Koszt 0.
- Produces: `openaiProvider(opts: { apiKey: string; config: Config["openai"]; fetch?: typeof fetch }): AiProvider`:
  - `scoreImage`: `POST /v1/chat/completions`, model `visionModel`, wiadomość z tekstem i `image_url` jako data URL, `response_format: json_schema` `{score: number, reason: string}` (strict). Polecenie: oceń 0–10, czy obrazek jednoznacznie pokazuje słowo dziecku, które nie umie czytać: jeden wyraźny obiekt, bez napisów, nie straszny; `reason` — jedno krótkie zdanie po polsku. Koszt z `usage` wg tabeli cen na 1M tokenów: `gpt-5-mini` 0.25/2.00, `gpt-5-nano` 0.05/0.40; nieznany model → 1.25/10.00.
  - `generateImages`: `POST /v1/images/generations` `{model, prompt, n: 2, size: "1024x1024", quality, output_format: "png"}` → `data[].b64_json`. Prompt po angielsku realizuje styl ze spec 7.3 (wskazówka admina w nawiasie). Koszt za obrazek: low 0.006, medium 0.053, high 0.211.
  - `speak`, tryb `speech`: `POST /v1/audio/speech` `{model, voice, input, instructions, response_format: "mp3"}`; `instructions`: wyraźny, przyjazny brytyjski angielski, wolno, tylko podane słowo. Tryb `chat-audio`: `POST /v1/chat/completions` `{model, modalities: ["text","audio"], audio: {voice, format: "mp3"}}`, wiadomość systemowa „read exactly the user's text, nothing else”, wynik z `choices[0].message.audio.data` (base64). Koszt: stała ostrożna kwota 0.002 USD za wywołanie.
  - Błąd HTTP → `AiError("OpenAI <status>: <error.message>")`; brak oczekiwanych pól → `AiError("OpenAI: nieoczekiwana odpowiedź")`.

- [ ] **Step 1: Testy configu:** domyślne wartości `openai.*` i `workerPollMs`; `EK_OPENAI_TTS_MODE=chat-audio` bez modelu → `ttsModel = "gpt-audio-1.5"`; zła jakość obrazka → `ConfigError`.
- [ ] **Step 2: Testy OpenAI z fałszywym `fetch`** (zapisuje żądania, zwraca przygotowane odpowiedzi):
  - `scoreImage sends the image as a data URL and parses the JSON score`
  - `scoreImage clamps a score outside 0-10` (14 → 10, -2 → 0)
  - `scoreImage counts the cost from usage` (1000 in + 100 out na `gpt-5-mini` → 0.00045)
  - `generateImages asks for two 1024 images and decodes them`, koszt 2 × 0.053
  - `speak in speech mode posts instructions and returns the mp3 bytes`
  - `speak in chat-audio mode decodes the base64 audio`
  - `an HTTP error becomes an AiError with the API message` (429 `{"error":{"message":"Rate limit"}}`)
  - `a reply without a score is an AiError`
  - nagłówek `Authorization: Bearer <klucz>` w każdym żądaniu.
- [ ] **Step 3: Testy atrapy:** `mock scores a matching title high and others low`; `mock generates two different images that sharp can read`; `mock speaks the seed recording of a known word`.
- [ ] **Step 4:** `pnpm --filter @ek/server test -- config ai-openai ai-mock` → FAIL.
- [ ] **Step 5:** Implementacja.
- [ ] **Step 6:** Te same testy → PASS; `pnpm --filter @ek/server typecheck` czysto.
- [ ] **Step 7: Commit** `feat(server): AI provider with mock and OpenAI`

### Task 3: Źródła obrazków — Openverse, Wikimedia, atrapa

**Files:**
- Create: `apps/server/src/ai/image-source.ts` (interfejs + licencje), `apps/server/src/ai/openverse.ts`, `apps/server/src/ai/wikimedia.ts`, `apps/server/src/ai/seed-source.ts`
- Test: `apps/server/test/ai-sources.test.ts`

**Interfaces:**
- Produces:
  ```ts
  interface ImageHit { source: "openverse" | "wikimedia" | "seed"; title: string; thumbUrl: string;
    sourceUrl: string | null; license: string; author: string | null; attribution: string | null }
  interface ImageSource { search(query: string): Promise<ImageHit[]>; download(hit: ImageHit): Promise<Uint8Array> }
  const USER_AGENT = "EnglishKidsApp (+https://github.com/r4vk/EnglishKidsApp)";
  normalizeLicense(raw: string, version?: string | null): string | null  // null = odrzuć
  webImageSource(opts?: { fetch?: typeof fetch; perSource?: number }): ImageSource  // Openverse + Wikimedia, każde do 10, wyniki połączone
  seedImageSource(): ImageSource  // trafienie tylko dla słowa z seed-assets/manifest.json
  ```
- `normalizeLicense`: `cc0` / `CC0 1.0` → `"CC0 1.0"`; `pdm` / `Public domain` / `PD-…` → `"Public Domain"`; `by` + `4.0` / `CC BY 4.0` → `"CC BY 4.0"`; `by-sa` + `3.0` / `CC BY-SA 3.0` → `"CC BY-SA 3.0"`; wszystko z `NC` lub `ND`, `GFDL`, puste, nieznane → `null`.
- Openverse: `GET https://api.openverse.org/v1/images/?q=<q>&license=cc0,pdm,by,by-sa&page_size=10`, pola `title, thumbnail, foreign_landing_url, license, license_version, creator, attribution`.
- Wikimedia: `GET https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=<q>&gsrnamespace=6&gsrlimit=10&prop=imageinfo&iiprop=url|extmetadata|mime&iiurlwidth=512&format=json&origin=*`; licencja z `extmetadata.LicenseShortName.value`, autor z `Artist.value` bez znaczników HTML; tylko `image/jpeg|png|svg+xml|webp`; `thumburl`, `descriptionurl`.
- `download`: `fetch` z `User-Agent`, `AbortSignal.timeout(15_000)`; odrzuca status ≠ 200, `content-type` nie `image/*` i więcej niż 5 MB (`AiError`).
- Błąd jednego źródła (sieć, 429, 5xx) nie przerywa drugiego: `search` zwraca wyniki tego, które odpowiedziało; gdy padną oba → `AiError("Wyszukiwarki obrazków nie odpowiadają")`.

- [ ] **Step 1: Testy** z fałszywym `fetch` (odpowiedzi w kształcie prawdziwych API):
  - `normalizeLicense accepts CC0, PD, BY, BY-SA and rejects NC, ND and GFDL` (tabela przypadków)
  - `openverse hits carry licence, author and landing page`
  - `wikimedia drops non-free and non-image files and strips HTML from the author`
  - `wikimedia and openverse requests send the descriptive User-Agent without an e-mail`
  - `one failing source does not hide the other's results`
  - `both sources failing is an AiError`
  - `download rejects a 404, a non-image and a file over 5 MB`
  - `seed source finds apple and nothing for kiwi`
- [ ] **Step 2:** `pnpm --filter @ek/server test -- ai-sources` → FAIL.
- [ ] **Step 3:** Implementacja.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5: Commit** `feat(server): Openverse, Wikimedia and seed image sources`

### Task 4: Obsługa zadań

**Files:**
- Create: `apps/server/src/ai/handlers.ts`
- Modify: `apps/server/src/admin/words.ts` (przenieś `setWordAssets` do `apps/server/src/word-assets.ts`, by worker nie importował tras), `apps/server/src/admin/uploads.ts` (eksport `processImage`, `upsertAsset` bez zmian zachowania)
- Test: `apps/server/test/ai-handlers.test.ts`

**Interfaces:**
- Consumes: Task 1 (`enqueue`, `ClaimedJob`), Task 2 (`AiProvider`, `Meter`, `AiError`), Task 3 (`ImageSource`, `ImageHit`), M3 (`processImage`, `storeMediaFile`, `upsertAsset`, `setWordAssets`).
- Produces:
  ```ts
  interface JobDeps { db: Db; mediaDir: string; ai: AiProvider; images: ImageSource }
  const SCORE_THRESHOLD = 6; const MAX_CANDIDATES = 4;
  runJob(deps: JobDeps, job: ClaimedJob, meter: Meter): Promise<void>
  ```
- `find_images`: wyszukaj po `words.text`; dla każdego trafienia: pobierz → `processImage` → `scoreImage` (z `aiHint`); trafienie, które rzuci błąd przy pobieraniu lub przetwarzaniu, jest pomijane (ocena — błąd OpenAI — przerywa zadanie, bo próba się powtórzy). Usuń stare kandydatury słówka, zapisz do 4 najlepszych z oceną ≥ 6 jako assety (`source` = źródło, licencja, autor, `sourceUrl`, `attributionText`) i kandydatury (`rank` 0..3, `reason`). Gdy słówko nie ma obrazka i nie jest `approved` → `setWordAssets` z najlepszym. Gdy nic nie przeszło progu → `enqueue(generate_image)`.
- `generate_image`: `generateImages` → `processImage` → assety `source: "generated"`, `license: null`, `attributionText: "Ilustracja wygenerowana przez AI (OpenAI)"`; dopisz kandydatury za istniejącymi (score 0, reason „Wygenerowany przez AI”); słówko bez obrazka i nie `approved` → pierwszy jako obrazek.
- `generate_audio`: zapamiętaj tekst, `speak` → `storeMediaFile(…, "mp3")` → asset `kind: "audio", source: "tts"`; jeśli słówko nadal ma ten sam tekst i nie jest `approved` → `setWordAssets` z nagraniem.
- Słówko usunięte (`wordId` null lub brak wiersza) → nic nie rób (zadanie się kończy).

- [ ] **Step 1: Testy** (prawdziwy Postgres, katalog mediów w tmp, sztuczne `AiProvider`/`ImageSource` w teście):
  - `find_images keeps the best four above the threshold in score order`
  - `find_images pre-selects the best picture for a word without one`
  - `find_images replaces old candidates`
  - `find_images skips a hit whose download fails`
  - `find_images with nothing above the threshold queues generate_image`
  - `find_images stores licence, author and source of each candidate`
  - `generate_image adds two AI candidates with the AI attribution`
  - `generate_audio sets the recording`
  - `generate_audio discards a recording of text that changed meanwhile`
  - `jobs never change the picture or recording of an approved word` (find_images + generate_audio na `approved` → obrazek i nagranie bez zmian, kandydatury dopisane)
  - `a job for a deleted word finishes without error`
  - `the meter adds up the provider costs`
- [ ] **Step 2:** `pnpm --filter @ek/server test -- ai-handlers` → FAIL.
- [ ] **Step 3:** Implementacja.
- [ ] **Step 4:** `pnpm --filter @ek/server test` → PASS (testy uploadów z M3 nadal zielone po przeniesieniu `setWordAssets`).
- [ ] **Step 5: Commit** `feat(server): find_images, generate_image and generate_audio jobs`

### Task 5: Proces workera, compose, CI

**Files:**
- Create: `apps/server/src/ai/worker-loop.ts`, `apps/server/src/worker.ts`
- Modify: `apps/server/package.json` (skrypt `worker`: `tsx --conditions=source src/worker.ts`), `docker-compose.yml` (usługa `worker`), `.github/workflows/ci.yml` (job `e2e` uruchamia workera)
- Test: `apps/server/test/ai-worker.test.ts`

**Interfaces:**
- Consumes: Task 1 (kolejka), Task 4 (`runJob`, `JobDeps`).
- Produces:
  ```ts
  interface WorkerDeps extends JobDeps { budgetUsd: number; now?: () => Date; log?: (msg: string) => void }
  workerTick(deps: WorkerDeps): Promise<"idle" | "budget" | "ran">
  runWorker(deps: WorkerDeps, opts: { pollMs: number; signal: AbortSignal }): Promise<void>
  const STALE_AFTER_MS = 10 * 60_000;
  ```
- `workerTick`: `monthSpentUsd >= budgetUsd` → `"budget"` (nic nie bierze); `claimNext` → brak → `"idle"`; inaczej `runJob` z nowym `Meter` → `completeJob(meter.usd)` albo przy wyjątku `failJob(message, meter.usd)`; potem `refreshWordStatus`; → `"ran"`.
- `runWorker`: `requeueStale(now - STALE_AFTER_MS)` na starcie i co 5 min; po `"ran"` od razu następny tick, po `"idle"`/`"budget"` czeka `pollMs`; wyjątek ticku (np. baza jeszcze bez migracji) jest logowany, pętla czeka `pollMs` i próbuje dalej; kończy się po `signal.abort()` (bieżące zadanie dokończone).
- `worker.ts`: `loadConfig` (błąd → wyjście 1 jak w `main.ts`), `createDb`, dostawca i źródło wg `aiProvider` (`mock` → `mockProvider()` + `seedImageSource()`), log startu bez klucza, SIGTERM/SIGINT → abort → zamknięcie bazy. Worker nie uruchamia migracji (robi to aplikacja).
- Compose: usługa `worker` z obrazem `englishkids:dev`, `command: ["node", "apps/server/dist/worker.js"]`, te same `EK_DATABASE_URL`, `EK_MEDIA_DIR`, wolumen `media:/data/media`, `depends_on: app: condition: service_healthy`, `healthcheck: disable: true` (HEALTHCHECK obrazu sprawdza `/healthz`, którego worker nie ma), `restart: unless-stopped`.
- CI `e2e`: po starcie aplikacji `node apps/server/dist/worker.js &` z tym samym env.

- [ ] **Step 1: Testy:**
  - `a tick runs a queued job and marks the word for review` (atrapa + `seedImageSource`, słówko „apple”, po `find_images` i `generate_audio` status `needs_review`)
  - `a failing job is retried and then marks the word failed with the error` (dostawca rzucający `AiError`; trzy ticki z `now` przesuniętym o backoff → status `failed`, `wordJobs` pokazuje błąd)
  - `an exhausted budget stops the worker from taking jobs` (koszt zadań = budżet → `"budget"`, zadanie dalej `queued`)
  - `the budget is free again in a new month`
  - `runWorker stops when the signal aborts`
- [ ] **Step 2:** `pnpm --filter @ek/server test -- ai-worker` → FAIL.
- [ ] **Step 3:** Implementacja + compose + CI.
- [ ] **Step 4:** `pnpm --filter @ek/server test` → PASS; `pnpm -r build`; `docker compose up -d --build app worker` (nigdy `-v`, bez `-p`) → `docker compose ps` pokazuje `worker` jako running, log „worker started (mock)”.
- [ ] **Step 5: Commit** `feat: worker process for the AI pipeline`

### Task 6: API admina dla pipeline'u

**Files:**
- Modify: `apps/server/src/admin/words.ts`, `apps/server/src/admin/queries.ts`, `apps/server/src/admin/routes.ts`; Create: `apps/server/src/admin/ai.ts`
- Modify: `packages/shared/src/admin-api.ts` (`AdminWord.jobs: z.array(AdminJob)`)
- Test: `apps/server/test/admin-ai.test.ts`, istniejące `admin-words.test.ts`

**Interfaces:**
- Consumes: Task 1 (`enqueue`, `wordJobs`, `refreshWordStatus`, `monthSpentUsd`, `queueCounts`).
- Produces (trasy pod `/api/admin`, każda zwraca `AdminWord`, błędy jak w M3):
  - `POST /chapters/:id/words` → dodatkowo `find_images` + `generate_audio`, status `processing`.
  - `PATCH /words/:id` ze zmianą tekstu → dodatkowo `generate_audio`.
  - `POST /words/:id/search-images` → `find_images`; `POST /words/:id/generate-image` → `generate_image`; `POST /words/:id/generate-audio` → `generate_audio`. Na zatwierdzonym słówku najpierw zdejmują zatwierdzenie (status przeliczony, `content.invalidate()`), dzięki czemu worker może podmienić pliki.
  - `POST /words/:id/retry` → ponownie kolejkuje każdy typ, którego najnowsze zadanie jest `failed`; bez takich → 409 `nothing_to_retry`.
  - `GET /ai` → `AiStatus`.
- `adminWord`/`adminChapterDetail` wypełniają `jobs` z `wordJobs`.

- [ ] **Step 1: Testy** w `admin-ai.test.ts`:
  - `adding a word queues find_images and generate_audio and shows it processing`
  - `changing the text queues new pronunciation only`
  - `search-images on an approved word takes the approval away and invalidates content`
  - `generate-image and generate-audio queue their job`
  - `retry queues the failed job types again`; `retry without failures is 409`
  - `GET /ai reports provider, spending, budget and queue counts`; `exhausted is true when spending reaches the budget`
  - `the word shows a failed job with its error`
  Dopasuj w `admin-words.test.ts` oczekiwania, które zakładały status `pending` po dodaniu słówka.
- [ ] **Step 2:** `pnpm --filter @ek/server test -- admin-ai admin-words` → FAIL.
- [ ] **Step 3:** Implementacja.
- [ ] **Step 4:** `pnpm --filter @ek/server test` i `pnpm --filter @ek/shared test` → PASS.
- [ ] **Step 5: Commit** `feat(server): admin API for the AI pipeline`

### Task 7: Panel — postęp, przyciski, błędy, budżet

**Files:**
- Modify: `apps/web/src/admin/api.ts`, `messages.ts`, `ChapterPage.tsx`, `ChaptersPage.tsx`, `WordRow.tsx`, `admin.css`; Create: `apps/web/src/admin/AiBanner.tsx`
- Test: `apps/web/test/admin-ai.test.tsx`, fałszywe dane w `apps/web/test/admin-fakes.ts` (`jobs: []`)

**Interfaces:**
- Consumes: Task 6 (trasy i `AiStatus`, `AdminWord.jobs`).
- Produces (api.ts): `aiStatus(): Promise<AiStatus>`, `searchImages(id)`, `generateImage(id)`, `generateAudio(id)`, `retryWord(id)` → `Promise<AdminWord>`.
- Teksty (dokładnie):
  - status `processing`: „W toku…”, `failed`: „Błąd”
  - przyciski w szczegółach słówka: „Szukaj obrazków ponownie”, „Wygeneruj obrazek AI”, „Wygeneruj wymowę ponownie” (wyłączony, gdy zadanie tego typu jest `queued`/`running`), przy błędzie: „Ponów”
  - błąd zadania: „<nazwa zadania>: <error>”, nazwy: „Szukanie obrazków”, „Generowanie obrazka”, „Generowanie wymowy”
  - baner przy wyczerpanym budżecie: „Budżet AI na ten miesiąc się wyczerpał (wydano X z Y USD). Nowe zadania poczekają do przyszłego miesiąca albo do podniesienia EK_MONTHLY_BUDGET_USD.”
  - stała linia pod nagłówkiem listy rozdziałów: „AI: wydano X z Y USD w tym miesiącu” (X, Y z 2 miejscami po przecinku); dla atrapy dopisek „(atrapa, bez OpenAI)”.
- `ChapterPage`: gdy któreś słówko ma zadanie `queued`/`running`, po 3 s pobiera rozdział ponownie (i tak dalej, aż nic nie trwa); timer czyszczony przy odmontowaniu.

- [ ] **Step 1: Testy** (Testing Library, fałszywe `fetch`, `vi.useFakeTimers` tam, gdzie polling):
  - `a processing word shows W toku and the chapter refreshes until it is done`
  - `polling stops when the page unmounts`
  - `a failed word shows the job error and Ponów retries it`
  - `the AI buttons call their endpoints and update the row`
  - `Wygeneruj wymowę ponownie is disabled while pronunciation is being generated`
  - `the budget banner appears when the budget is exhausted`
  - `the chapters page shows the monthly AI spending`
- [ ] **Step 2:** `pnpm --filter @ek/web test -- admin-ai` → FAIL.
- [ ] **Step 3:** Implementacja.
- [ ] **Step 4:** `pnpm --filter @ek/web test` → PASS (cały pakiet, w tym testy panelu z M3).
- [ ] **Step 5: Commit** `feat(web): AI pipeline in the admin panel`

### Task 8: E2E, polecenia głosem OpenAI, test dymny, dokumentacja

**Files:**
- Modify: `apps/web/e2e/admin-flow.spec.ts` (+ ewentualnie nowy `apps/web/e2e/admin-ai.spec.ts`)
- Modify: `apps/web/scripts/make-prompts.sh` (TTS OpenAI zamiast espeak-ng)
- Create: `apps/server/scripts/ai-smoke.ts` + skrypt `ai-smoke` w `apps/server/package.json`
- Modify: `apps/web/src/screens/CreditsScreen.tsx` (+ jego test), `README.md`, `.env.example`, `docs/superpowers/plans/2026-12-04-roadmap.md` (link do tego planu)

**Interfaces:**
- Consumes: wszystko powyżej; E2E na obrazie z compose z działającym workerem (atrapa).
- `make-prompts.sh`: wymaga `OPENAI_API_KEY` w env (brak → komunikat i wyjście 1); dla każdego polecenia `curl` do `/v1/audio/speech` (`gpt-4o-mini-tts`, głos `coral`, `instructions`: ciepło, wyraźnie, spokojnie, po polsku, do sześciolatka, `response_format: wav`), potem w Dockerze `ffmpeg -af loudnorm -ar 44100 -ac 1 -b:a 64k` → `<id>.mp3`. Klucza nie zapisuje nigdzie.
- `ai-smoke.ts <słowo>`: bez bazy; `openaiProvider` + `webImageSource` z env, drukuje trafienia z licencją i oceną, zapisuje miniatury, 2 obrazki AI i MP3 do katalogu tymczasowego, na końcu łączny koszt. Służy wyborowi modeli z prawdziwym kluczem (spec 10).
- Kredyty, sekcja „Głosy” (dokładnie): „Wymowa słówek i polskie polecenia są generowane syntetycznie (model AI OpenAI lub syntezator espeak-ng). To nie są nagrania prawdziwych osób. Część ilustracji wygenerowano modelem AI (OpenAI).”

- [ ] **Step 1: Test kredytów** — tekst sekcji „Głosy” jak wyżej → FAIL → zmiana → PASS.
- [ ] **Step 2: E2E** (desktop): admin dodaje „apple” → w ciągu 15 s status „Do sprawdzenia” z obrazkiem od atrapy → „Zatwierdź”; dodaje „kiwi” → pojawiają się 2 kandydatury AI. Dopasuj `admin-flow.spec.ts`, jeśli zakładał status po dodaniu słówka.
- [ ] **Step 3:** `docker compose up -d --build app worker`, seed, `pnpm --filter @ek/web e2e` → wszystkie projekty PASS (poprzednio 23 passed, 3 skipped + nowe).
- [ ] **Step 4:** `make-prompts.sh`, `ai-smoke.ts`, README (sekcja „Pipeline AI”: zmienne, atrapa, worker, budżet, test dymny), `.env.example` (nowe `EK_OPENAI_*`, `EK_WORKER_POLL_MS`, bez wartości kluczy), link w roadmapie. `bash -n apps/web/scripts/make-prompts.sh`; `pnpm --filter @ek/server typecheck`.
- [ ] **Step 5:** `pnpm lint && pnpm typecheck && pnpm test` → wszystko zielone.
- [ ] **Step 6: Commit** `feat: AI pipeline end to end, OpenAI prompt voice script, docs`

Po M4 (poza tym planem, wymaga klucza właściciela): `pnpm --filter @ek/server ai-smoke apple` i `OPENAI_API_KEY=… apps/web/scripts/make-prompts.sh`, potem commit nowych plików poleceń.
