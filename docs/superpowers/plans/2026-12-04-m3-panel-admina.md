# M3 Panel admina — plan implementacji

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin zakłada rozdział, dopisuje słówka, daje każdemu obrazek i wymowę (wgranie pliku albo wybór kandydata), zatwierdza, publikuje i ukrywa — a dziecko widzi zmianę przy następnym uruchomieniu modułu. Panel chroniony przez Cloudflare Access z weryfikacją JWT w aplikacji.

**Architecture:** Serwer dostaje warstwę `/api/admin/*`: middleware Access (JWT przez `jose`, w `dev` wyłączony) i ochronę przed żądaniami z obcych stron, trasy rozdziałów i słówek (Drizzle, prawdziwy Postgres w testach), upload obrazka (`sharp` → WebP 512 px) i nagrania MP3. Każdy zapis woła `content.invalidate()`. Reguły stanu słówka i publikacji to czyste funkcje w `apps/server/src/admin/rules.ts`. Typy żądań i odpowiedzi to schematy Zod w `packages/shared`. Panel to druga sekcja tej samej SPA: `main.tsx` wybiera ją po ścieżce `/admin` i ładuje leniwie (osobny chunk `admin-*`, którego service worker nie precache'uje i dla którego nie przechwytuje nawigacji).

**Tech Stack:** Hono, Drizzle, Zod, `jose` (JWT/JWKS), `sharp` (obrazy; prebuilt dla linux-musl arm64), React 19 + Vite 8, Vitest 5 + Testing Library, Playwright (desktop).

**Spec:** [../specs/2026-12-04-englishkidsapp-design.md](../specs/2026-12-04-englishkidsapp-design.md) (rozdz. 3, 4, 7.1, 7.2, 7.6, 8) · Etapy: [roadmap](2026-12-04-roadmap.md)

## Global Constraints

- **Gałąź bazowa:** `m3-panel-admina` wychodzi z `m2-czesc-dziecieca` (panel żyje w `apps/web` obok części dziecięcej i rusza service worker z M2). PR do `main` po scaleniu PR M2.
- **Bez AI i bez kolejki w M3.** Zapis słówka nie tworzy zadań; to robi M4 (`find_images`, `generate_audio`). M3 musi być używalne samo: obrazek i wymowę admin wgrywa z pliku albo wybiera z kandydatów (tabela `candidates`, w M3 wypełniana tylko w testach).
- **Stan słówka jest wyliczany**, nie ustawiany ręcznie: brak obrazka lub nagrania → `pending`; oba są, brak zatwierdzenia → `needs_review`; zatwierdzone → `approved`. Każda zmiana obrazka, nagrania lub tekstu zdejmuje zatwierdzenie. Zmiana tekstu usuwa nagranie (stara wymowa nie pasuje) i zostawia obrazek (spec 7.2.6). `processing` i `failed` zostają dla M4.
- **Publikacja** możliwa tylko przy ≥ 2 słówkach widocznych dla dzieci (`approved` + obrazek + nagranie), jak `MIN_VISIBLE_WORDS` w `visibility.ts`. Ukrycie i ponowna publikacja bez kasowania. Usuwanie rozdziału i słówka — z potwierdzeniem w UI (`window.confirm`).
- **Każdy zapis w `/api/admin/*` woła `content.invalidate()`** — dziecko dostaje nową paczkę przy następnym `GET /api/content`.
- **Access (spec 7.6):** w `prod` każde `/api/admin/*` wymaga nagłówka `Cf-Access-Jwt-Assertion` z poprawnym podpisem (JWKS `https://<EK_CF_ACCESS_TEAM_DOMAIN>/cdn-cgi/access/certs`), `aud` = `EK_CF_ACCESS_AUD`, `iss` = `https://<EK_CF_ACCESS_TEAM_DOMAIN>`, nieprzeterminowany, `email` (małe litery) z `EK_ADMIN_EMAILS`. Brak/zły token → 401 `{error:"unauthorized"}`, obcy e-mail → 403 `{error:"forbidden"}`. W `dev` weryfikacja wyłączona, tożsamość `dev@localhost`, panel pokazuje pasek „DEV”.
- **Żądania zmieniające** (`POST`/`PATCH`/`DELETE`) w `/api/admin/*` muszą mieć nagłówek `Origin` równy originowi żądania (albo `Sec-Fetch-Site: same-origin`); inaczej 403 `{error:"cross_site"}` — ciasteczko Access idzie też z formularzy z obcych stron.
- **Uploady:** obrazek ≤ 10 MB (JPEG, PNG, WebP, GIF, SVG — rozpoznawane przez `sharp`, nie po rozszerzeniu), zapis jako WebP, dłuższy bok 512 px (bez powiększania), źródło `upload`; opcjonalne pola licencja/autor/źródło trafiają do `assets` (bez licencji obrazek nie pojawia się w „Autorach ilustracji”). Nagranie ≤ 2 MB, tylko MP3 (nagłówek `ID3` albo ramka MPEG `0xFFE`), zapis bez przetwarzania, źródło `upload`. Pliki przez istniejące `storeMediaFile` (nazwa = sha256).
- **Panel po polsku**, dla dorosłego; style z istniejących tokenów `theme.css` (bez nowych makiet — spec wymaga makiet tylko dla części dziecięcej). Dziecko nigdy nie pobiera kodu panelu.
- Kod i identyfikatory po angielsku, dokumentacja i commity po polsku. Biome bez nowych wyjątków. Nowe zależności tylko: `jose`, `sharp` (server).

## Review Focus

1. **Wygasła sesja Access w otwartym panelu** — Cloudflare odpowiada na `fetch` przekierowaniem do logowania (HTML albo błąd CORS), a nie JSON-em. Oczekiwane: panel nie pokazuje „Unexpected token <”, tylko przeładowuje stronę (Access pokaże logowanie). Test w Task 5: `reloads the page when the admin API stops answering JSON`.
2. **Service worker z M2 przechwytuje `/admin`** — podanie zapamiętanego szkieletu ominęłoby przekierowanie Access i pokazało panel bez logowania (a potem same błędy API). Oczekiwane: nawigacja `/admin*` idzie zawsze do sieci. Test w Task 5: `admin navigation is never served from cache`.
3. **Zmiana tekstu słówka w opublikowanym rozdziale** — dziecko nie może dostać „dog” z wymową „cat”. Oczekiwane: słówko znika z paczki do ponownego zatwierdzenia, a gdy rozdział spadnie poniżej 2 widocznych słówek, znika cały rozdział (zachowanie `visibility.ts`). Test w Task 3: `editing the text hides the word from children until approved again`.
4. **Plik udający obrazek lub MP3** (np. `.jpg`, który jest HTML-em; plik 50 MB) — nie może trafić do `/media`. Oczekiwane: 415 `{error:"unsupported_media"}` / 413 `{error:"too_large"}`, nic nie zapisane. Testy w Task 4: `rejects a file that is not an image`, `rejects an upload over the limit`, `rejects audio that is not mp3`.
5. **Formularz z obcej strony przy zalogowanym adminie** (CSRF) — ciasteczko Access jest dołączane. Oczekiwane: 403 bez zmian w bazie. Test w Task 1: `rejects a write without a same-origin Origin`.

---

## Struktura plików

```
packages/shared/src/
  admin-api.ts                    schematy Zod żądań i odpowiedzi panelu (+ eksport w index.ts)
apps/server/
  package.json                    + jose, sharp
  src/admin/
    auth.ts                       accessAuth(config, opts?) — middleware Hono; sameOriginWrites()
    rules.ts                      wordStatus(), canPublish() — czyste funkcje
    queries.ts                    adminChapterList(), adminChapterDetail() — odczyty dla panelu
    chapters.ts                   trasy rozdziałów
    words.ts                      trasy słówek (CRUD, kolejność, zatwierdzanie, okładka, kandydaci)
    uploads.ts                    trasy uploadu obrazka i nagrania; processImage(), isMp3()
    routes.ts                     adminRoutes(deps) — składa powyższe pod /api/admin
  src/app.ts                      + app.route("/", adminRoutes(...)) przed spaRoutes
  test/admin-*.test.ts
apps/web/
  vite.config.ts                  chunk panelu nazwany admin-[hash]
  vite.sw.config.ts               precache bez plików admin-*
  src/main.tsx                    /admin* → leniwie AdminApp, bez rejestracji SW na /admin
  src/sw/strategy.ts              nawigacja /admin* → passthrough
  src/admin/
    api.ts                        adminApi(fetch?) — klient z obsługą wygasłego Access
    AdminApp.tsx                  router ścieżek /admin i /admin/chapters/:id, pasek DEV
    ChaptersPage.tsx              lista, nowy rozdział, publikuj/ukryj, usuń
    ChapterPage.tsx               słówka rozdziału
    WordRow.tsx                   jeden wiersz słówka (podgląd, odsłuch, upload, zatwierdź, okładka, kolejność, usuń)
    admin.css
  test/admin-*.test.tsx
  e2e/admin-flow.spec.ts          tylko projekt desktop
```

## Kontrakt API (`/api/admin`, JSON, typy w `packages/shared/src/admin-api.ts`)

| Metoda i ścieżka | Wejście | Wynik |
|---|---|---|
| `GET /me` | — | `AdminMe {email, env}` |
| `GET /chapters` | — | `AdminChapterSummary[]` (wszystkie statusy; `wordCount`, `visibleCount`, `coverImageUrl`) |
| `POST /chapters` | `ChapterCreate {number, title}` | 201 `AdminChapterSummary`; 409 `{error:"number_taken"}` |
| `GET /chapters/:id` | — | `AdminChapterDetail {…summary, coverWordId, words: AdminWord[]}` |
| `PATCH /chapters/:id` | `ChapterUpdate {number?, title?, coverWordId?}` | `AdminChapterSummary`; 409 jak wyżej; 400 gdy `coverWordId` spoza rozdziału |
| `POST /chapters/:id/status` | `{status: "published"\|"hidden"}` | `AdminChapterSummary`; 409 `{error:"too_few_words"}` przy publikacji |
| `DELETE /chapters/:id` | — | 204 |
| `POST /chapters/:id/words` | `WordCreate {text, aiHint?}` | 201 `AdminWord` (na końcu kolejności) |
| `PATCH /words/:id` | `WordUpdate {text?, aiHint?}` | `AdminWord` |
| `POST /words/:id/move` | `{direction: "up"\|"down"}` | `AdminWord[]` (rozdział w nowej kolejności) |
| `POST /words/:id/approve` | — | `AdminWord`; 409 `{error:"incomplete"}` bez obrazka lub nagrania |
| `POST /words/:id/image` | multipart: `file`, `license?`, `author?`, `sourceUrl?` | `AdminWord`; 413/415 |
| `POST /words/:id/audio` | multipart: `file` | `AdminWord`; 413/415 |
| `POST /words/:id/candidates/:candidateId/select` | — | `AdminWord`; 404 gdy kandydat innego słówka |
| `DELETE /words/:id` | — | 204 |

`AdminWord = {id, chapterId, text, aiHint, status, sortOrder, imageUrl|null, audioUrl|null, image: {license, author, sourceUrl}|null, candidates: {id, imageUrl, score, reason}[]}`. Nieznane id → 404 `{error:"not_found"}`; zły JSON/pola → 400 `{error:"invalid", issues}`. Teksty przycinane, `text` 1–40 znaków, `title` 1–60, `number` 1–999.

---

### Task 1: Dostęp do panelu — Access JWT, ochrona przed obcymi stronami, `/api/admin/me`

**Files:**
- Modify: `apps/server/package.json` (+ `jose`)
- Create: `apps/server/src/admin/auth.ts`, `apps/server/src/admin/routes.ts`
- Modify: `apps/server/src/app.ts`
- Create: `packages/shared/src/admin-api.ts` (na razie `AdminMe`), modify `packages/shared/src/index.ts`
- Test: `apps/server/test/admin-auth.test.ts`

**Interfaces:**
- Produces: `accessAuth(config: Config, opts?: { jwks?: JWTVerifyGetKey }): MiddlewareHandler<AdminEnv>` — ustawia `c.var.adminEmail`; `sameOriginWrites(): MiddlewareHandler`; `type AdminEnv = { Variables: { adminEmail: string } }`; `adminRoutes(deps: { config: Config; db: Db; content: ContentCache; jwks?: JWTVerifyGetKey }): Hono` montowane w `createApp` przed `spaRoutes`; `AppDeps` dostaje opcjonalne `jwks` (tylko dla testów).

- [ ] **Step 1: Write the failing tests** — w testach para kluczy z `generateKeyPair("RS256")`, `createLocalJWKSet({keys:[publicJwk]})`, tokeny z `new SignJWT({email}).setIssuer("https://team.example.com").setAudience("aud-1").setExpirationTime("5m").sign(privateKey)`; config `prod`-podobny zbudowany obiektem (nie przez `loadConfig`), `cfAccessTeamDomain: "team.example.com"`, `cfAccessAud: "aud-1"`, `adminEmails: ["admin@example.com"]`.
  - `dev skips verification and reports a dev identity` — `GET /api/admin/me` bez nagłówka w `dev` → 200 `{email:"dev@localhost", env:"dev"}`.
  - `prod rejects a request without a token` → 401 `{error:"unauthorized"}`.
  - `prod accepts a valid token for a listed admin` → 200 `{email:"admin@example.com", env:"prod"}` (e-mail w tokenie `Admin@Example.com` — porównanie bez wielkości liter).
  - `prod rejects a token for someone else` → 403 `{error:"forbidden"}`.
  - `prod rejects a wrong audience, an expired token and a foreign key` → 401 dla każdego.
  - `rejects a write without a same-origin Origin` — `POST /api/admin/chapters` z `Origin: https://evil.example` → 403 `{error:"cross_site"}`; bez `Origin` i bez `Sec-Fetch-Site` → 403; z `Origin` równym `new URL(c.req.url).origin` → nie 403 (404/400 jest OK na tym etapie).
  - `public routes stay open` — `GET /api/content` w `prod` bez tokenu → 200.

- [ ] **Step 2: Run** `pnpm --filter @ek/server vitest run test/admin-auth.test.ts` — Expected: FAIL (moduł `admin/auth` nie istnieje).

- [ ] **Step 3: Implement** `auth.ts` i `routes.ts` (`jwtVerify(token, jwks ?? createRemoteJWKSet(new URL(\`https://${team}/cdn-cgi/access/certs\`)), {issuer, audience})`; `createRemoteJWKSet` tworzony raz na proces). `GET /me` zwraca `{email: c.var.adminEmail, env: config.appEnv}`. `pnpm --filter @ek/server add jose`.

- [ ] **Step 4: Run** ten sam test, potem `pnpm --filter @ek/server test` — Expected: PASS, wszystkie dotychczasowe testy serwera zielone.

- [ ] **Step 5: Commit** `feat(server): dostęp do panelu admina — weryfikacja Cloudflare Access i ochrona przed obcymi stronami`

### Task 2: Reguły i rozdziały

**Files:**
- Create: `apps/server/src/admin/rules.ts`, `apps/server/src/admin/queries.ts`, `apps/server/src/admin/chapters.ts`
- Modify: `apps/server/src/admin/routes.ts`, `packages/shared/src/admin-api.ts`
- Test: `apps/server/test/admin-rules.test.ts`, `apps/server/test/admin-chapters.test.ts`

**Interfaces:**
- Consumes: `adminRoutes`, `AdminEnv` (Task 1); `makeChapter`, `makeAsset`, `useTestDb` (helpers z M1).
- Produces: `wordStatus(w: {hasImage: boolean; hasAudio: boolean; approved: boolean}): "pending" | "needs_review" | "approved"`; `isVisible(w: {status; imageAssetId; audioAssetId}): boolean`; `canPublish(words: {status; imageAssetId; audioAssetId}[]): boolean` (≥ 2 widoczne); `adminChapterList(db): Promise<AdminChapterSummary[]>`; `adminChapterDetail(db, id): Promise<AdminChapterDetail | null>`; schematy `ChapterCreate`, `ChapterUpdate`, `ChapterStatusChange`, `AdminChapterSummary`, `AdminChapterDetail`, `AdminWord`. Testy tras robią żądania przez `createApp({config: devConfig, db, content})` z `Origin: http://localhost`; `content` to `ContentCache` ze szpiegiem na `invalidate`.

- [ ] **Step 1: Write the failing tests**
  - rules: `status follows the assets and the approval` — (false,true,false)→`pending`; (true,false,true)→`pending`; (true,true,false)→`needs_review`; (true,true,true)→`approved`. `publishing needs two visible words` — 1 widoczne + 1 `needs_review` → false; 2 widoczne → true.
  - chapters: `lists every chapter with counts` (draft, published, hidden; `visibleCount` liczy tylko widoczne). `creates a chapter as a draft` (201, `status:"draft"`, `invalidate` wywołane). `refuses a duplicate number` (409 `number_taken`, także w `PATCH`). `validates input` (`title:""` → 400 `invalid`). `publishes only with two visible words` (409 `too_few_words`; po dodaniu drugiego zatwierdzonego → 200 `published`, a `GET /api/content` zawiera rozdział). `hides and republishes without deleting` (`hidden` → znika z `/api/content`, słówka zostają w `GET /chapters/:id`). `sets the cover to a word of the chapter` (`coverWordId` słówka z innego rozdziału → 400; własnego → `coverImageUrl` w `/api/content` to obrazek tego słówka). `deletes a chapter with its words` (204, potem 404). `unknown chapter is 404`.

- [ ] **Step 2: Run** `pnpm --filter @ek/server vitest run test/admin-rules.test.ts test/admin-chapters.test.ts` — Expected: FAIL (brak modułów).

- [ ] **Step 3: Implement** reguły, zapytania (jedno zapytanie z `left join` obrazka okładki i agregacją liczników; słówka po `sortOrder, id`) i trasy. Konflikt unikalności Postgresa (`23505`) → 409 `number_taken`. Każdy zapis kończy się `content.invalidate()`.

- [ ] **Step 4: Run** te testy i `pnpm --filter @ek/server test` — Expected: PASS.

- [ ] **Step 5: Commit** `feat(server): API admina — rozdziały, publikacja i ukrywanie`

### Task 3: Słówka — dodawanie, edycja, kolejność, zatwierdzanie, kandydaci, usuwanie

**Files:**
- Create: `apps/server/src/admin/words.ts`
- Modify: `apps/server/src/admin/routes.ts`, `apps/server/src/admin/queries.ts` (`adminWord(db, id)`), `packages/shared/src/admin-api.ts`
- Test: `apps/server/test/admin-words.test.ts`

**Interfaces:**
- Consumes: `wordStatus`, `adminChapterDetail` (Task 2).
- Produces: schematy `WordCreate`, `WordUpdate`, `WordMove`; `adminWord(db, id): Promise<AdminWord | null>`; `setWordAssets(db, wordId, patch: {imageAssetId?; audioAssetId?}): Promise<AdminWord>` — zapisuje i przelicza status (`approved` zdjęte) — używa go Task 4.

- [ ] **Step 1: Write the failing tests**
  - `adds a word at the end as pending` (`sortOrder` = max+1, `status:"pending"`, `imageUrl:null`).
  - `editing the text hides the word from children until approved again` — rozdział opublikowany z 3 zatwierdzonymi; `PATCH {text:"dog2"}` → `status:"pending"`, `audioUrl:null`, `imageUrl` bez zmian; `/api/content` nie ma tego słówka; po zmianie drugiego słówka rozdział znika z `/api/content` (1 widoczne).
  - `editing only the hint keeps the approval` (`aiHint` zmienione, `status` nadal `approved`).
  - `moves a word up and down within its chapter` (zamiana `sortOrder` z sąsiadem; ruch pierwszego w górę = bez zmian, 200).
  - `approves only a complete word` (bez nagrania → 409 `incomplete`; komplet `needs_review` → `approved`, `invalidate` wywołane).
  - `selecting a candidate sets the picture and asks for review` (kandydat → `imageUrl` z jego assetu, `status:"needs_review"`; kandydat innego słówka → 404).
  - `lists candidates by rank` (`candidates` w `AdminWord` posortowane po `rank`).
  - `deletes a word and clears it as the cover` (204; `coverWordId` rozdziału → `null`).

- [ ] **Step 2: Run** `pnpm --filter @ek/server vitest run test/admin-words.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implement** trasy. Zmiana kolejności w transakcji. Usunięcie słówka zeruje `chapters.cover_word_id`, gdy wskazywał na nie (brak FK — komentarz w schemacie).

- [ ] **Step 4: Run** test i `pnpm --filter @ek/server test` — Expected: PASS.

- [ ] **Step 5: Commit** `feat(server): API admina — słówka, kolejność, zatwierdzanie i wybór kandydata`

### Task 4: Wgrywanie obrazka i nagrania

**Files:**
- Modify: `apps/server/package.json` (+ `sharp`), `Dockerfile` tylko jeśli build na alpine tego wymaga (sprawdzić `docker compose build app`)
- Create: `apps/server/src/admin/uploads.ts`
- Modify: `apps/server/src/admin/routes.ts`
- Test: `apps/server/test/admin-uploads.test.ts` (fixture: `apps/server/seed-assets/*.svg`, MP3 z `apps/web/src/assets/prompts/`)

**Interfaces:**
- Consumes: `setWordAssets` (Task 3), `storeMediaFile` (M1).
- Produces: `processImage(bytes: Uint8Array): Promise<{webp: Uint8Array; width: number; height: number}>` (rzuca `UnsupportedMedia`); `isMp3(bytes: Uint8Array): boolean`; limity `IMAGE_MAX_BYTES = 10 * 1024 * 1024`, `AUDIO_MAX_BYTES = 2 * 1024 * 1024`, `IMAGE_MAX_SIDE = 512`.

- [ ] **Step 1: Write the failing tests**
  - `stores an uploaded picture as webp` — SVG z seed-assets → 200, `imageUrl` kończy się `.webp`, plik istnieje w `mediaDir` (katalog tymczasowy), `GET /media/<plik>` → `image/webp`, dłuższy bok = 512 (`sharp(file).metadata()`); asset `source:"upload"`.
  - `keeps licence details for credits` — upload z `license:"CC BY 4.0"`, `author:"Ala"` → po zatwierdzeniu i publikacji `/api/credits` zawiera wpis z tym autorem; bez licencji → brak wpisu.
  - `does not enlarge a small picture` — PNG 100×80 (z `sharp({create:…})`) → 100×80.
  - `rejects a file that is not an image` — HTML nazwany `cat.jpg` → 415 `unsupported_media`, `mediaDir` pusty, słówko bez zmian.
  - `rejects an upload over the limit` — 10 MB + 1 → 413 `too_large`.
  - `stores an mp3 recording` → `audioUrl` `.mp3`, bajty identyczne z wgranymi; słówko z obrazkiem → `needs_review`.
  - `rejects audio that is not mp3` — WAV (`RIFF`) → 415.
  - `upload on an approved word asks for review again` → `status:"needs_review"`.

- [ ] **Step 2: Run** `pnpm --filter @ek/server vitest run test/admin-uploads.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implement** — `c.req.parseBody()`, limit sprawdzany na `File.size` **i** przez `bodyLimit` Hono (`maxSize` = limit + 64 KB na pola formularza) przed parsowaniem; `sharp(bytes, {limitInputPixels: 40_000_000}).rotate().resize({width: 512, height: 512, fit: "inside", withoutEnlargement: true}).webp({quality: 82})`. `pnpm --filter @ek/server add sharp`, potem `docker compose build app` — Expected: obraz się buduje, `docker compose up -d app` i `/healthz` → `db: ok`.

- [ ] **Step 4: Run** test i `pnpm --filter @ek/server test` — Expected: PASS.

- [ ] **Step 5: Commit** `feat(server): wgrywanie obrazka (WebP 512 px) i nagrania MP3 w panelu`

### Task 5: Klient panelu, wejście `/admin`, service worker

**Files:**
- Modify: `apps/web/src/main.tsx`, `apps/web/vite.config.ts`, `apps/web/vite.sw.config.ts`, `apps/web/src/sw/strategy.ts`
- Create: `apps/web/src/admin/api.ts`, `apps/web/src/admin/AdminApp.tsx` (szkielet: pasek DEV + „Rozdziały”), `apps/web/src/admin/admin.css`
- Test: `apps/web/test/admin-api.test.ts`, `apps/web/test/sw-strategy.test.ts` (dopisane przypadki)

**Interfaces:**
- Consumes: schematy z `@ek/shared` (Task 1–3).
- Produces: `adminApi(deps?: { fetch?: typeof fetch; reload?: () => void })` z metodami 1:1 do tabeli kontraktu (`me()`, `chapters()`, `createChapter(body)`, `chapter(id)`, `updateChapter(id, body)`, `setChapterStatus(id, status)`, `deleteChapter(id)`, `addWord(chapterId, body)`, `updateWord(id, body)`, `moveWord(id, direction)`, `approveWord(id)`, `uploadImage(id, file, meta)`, `uploadAudio(id, file)`, `selectCandidate(id, candidateId)`, `deleteWord(id)`); błąd API → `AdminApiError {status, code}`; `isAdminPath(pathname: string): boolean`.

- [ ] **Step 1: Write the failing tests**
  - `parses responses with the shared schemas` (fake fetch → obiekty typu `AdminChapterSummary`).
  - `turns an api error into AdminApiError` (409 `{error:"number_taken"}` → `code:"number_taken"`).
  - `reloads the page when the admin API stops answering JSON` — odpowiedź 200 `text/html` albo `fetch` rzucający `TypeError` (CORS po przekierowaniu Access) albo 401 → `reload` wywołane raz.
  - `admin navigation is never served from cache` — `routeRequest({url:"https://h/admin/chapters/3", mode:"navigate", …})` → `"passthrough"`; `/admin` → `"passthrough"`; `/adminx` → `"navigation"` (tylko `/admin` i `/admin/…`).
  - `isAdminPath` — `/admin`, `/admin/`, `/admin/chapters/1` → true; `/`, `/adminx` → false.

- [ ] **Step 2: Run** `pnpm --filter @ek/web vitest run test/admin-api.test.ts test/sw-strategy.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implement** — `main.tsx`: na `/admin*` renderuje `lazy(() => import("./admin/AdminApp.js"))` w `Suspense` i **nie** rejestruje SW; poza tym jak w M2. `vite.config.ts`: `build.rollupOptions.output.chunkFileNames: (c) => c.name === "AdminApp" ? "assets/admin-[hash].js" : "assets/[name]-[hash].js"` (i odpowiednio `assetFileNames` dla CSS panelu — `admin.css` importowany tylko z `AdminApp.tsx`). `vite.sw.config.ts`: filtr `!f.startsWith("admin-")`.

- [ ] **Step 4: Run** test, `pnpm --filter @ek/web test`, `pnpm --filter @ek/web build` i `ls apps/web/dist/assets | grep '^admin-'` — Expected: PASS; istnieje `admin-*.js`; `grep -c admin- apps/web/dist/sw.js` → 0.

- [ ] **Step 5: Commit** `feat(web): wejście do panelu /admin, klient API i service worker omijający panel`

### Task 6: Ekran „Rozdziały” w panelu

**Files:**
- Create: `apps/web/src/admin/ChaptersPage.tsx`
- Modify: `apps/web/src/admin/AdminApp.tsx` (router: `/admin` → lista, `/admin/chapters/:id` → szczegóły; `pushState` + `popstate`), `admin.css`
- Test: `apps/web/test/admin-chapters.test.tsx` (fake `adminApi` przekazany propsem)

**Interfaces:**
- Consumes: `adminApi` (Task 5).
- Produces: `<AdminApp api?>`, `<ChaptersPage api onOpen(id)>`; pasek „DEV” gdy `me().env === "dev"`.

- [ ] **Step 1: Write the failing tests**
  - `shows a DEV bar in dev` / `no DEV bar in prod`.
  - `lists chapters with status and counts` (np. „Rozdział 1 · Animals · opublikowany · 4/5 widoczne”).
  - `creates a chapter and opens it` (formularz numer+tytuł → `createChapter`, potem `onOpen(id)`); `shows the number_taken error in Polish` („Rozdział o tym numerze już istnieje”).
  - `publish is disabled below two visible words` (przycisk „Opublikuj” `disabled` przy `visibleCount < 2`); `hide and publish call the api`.
  - `deletes only after confirmation` (`window.confirm` → false: brak wywołania; true: `deleteChapter`).

- [ ] **Step 2: Run** `pnpm --filter @ek/web vitest run test/admin-chapters.test.tsx` — Expected: FAIL.

- [ ] **Step 3: Implement.** Tabela/lista z dużymi, czytelnymi przyciskami; status jako etykieta kolorem z tokenów (`--ok` opublikowany, `--grid` szkic, `--oops` ukryty).

- [ ] **Step 4: Run** test i `pnpm --filter @ek/web test` — Expected: PASS.

- [ ] **Step 5: Commit** `feat(web): panel — lista rozdziałów, publikacja i ukrywanie`

### Task 7: Ekran rozdziału — słówka

**Files:**
- Create: `apps/web/src/admin/ChapterPage.tsx`, `apps/web/src/admin/WordRow.tsx`
- Modify: `admin.css`
- Test: `apps/web/test/admin-chapter.test.tsx`

**Interfaces:**
- Consumes: `adminApi`, `AdminWord` (Task 3, 5).
- Produces: `<ChapterPage api chapterId onBack>`.

- [ ] **Step 1: Write the failing tests**
  - `adds a word` (pole „Słówko” + „Podpowiedź dla AI (opcjonalnie)” → `addWord`, wiersz pojawia się ze statusem „brak obrazka i nagrania”).
  - `shows what a word is missing` — etykiety: `pending` bez obrazka → „brak obrazka”, bez nagrania → „brak nagrania”; `needs_review` → „do zatwierdzenia”; `approved` → „zatwierdzone”.
  - `uploads a picture with licence fields and an mp3` (`user.upload` na `input[type=file]` → `uploadImage(id, file, {license, author, sourceUrl})` / `uploadAudio`).
  - `plays the recording` (przycisk „Odsłuchaj” → `HTMLMediaElement.prototype.play` wywołane dla `audioUrl`).
  - `approve is enabled only for a complete word`.
  - `picks a candidate` (miniatury kandydatów → `selectCandidate`).
  - `sets the cover` („Okładka” → `updateChapter(chapterId, {coverWordId})`, oznaczenie przy słówku).
  - `edits the text after a warning` (zmiana tekstu zatwierdzonego słówka pokazuje ostrzeżenie „Słówko zniknie z ćwiczeń do ponownego zatwierdzenia, nagranie zostanie usunięte”, wymaga potwierdzenia).
  - `moves and deletes a word` (strzałki → `moveWord`; usuń → `confirm` → `deleteWord`).

- [ ] **Step 2: Run** `pnpm --filter @ek/web vitest run test/admin-chapter.test.tsx` — Expected: FAIL.

- [ ] **Step 3: Implement.** Po każdej operacji wiersz/rozdział odświeżany z odpowiedzi API (bez lokalnego zgadywania stanu). Odsłuch przez `new Audio(url).play()`.

- [ ] **Step 4: Run** test i `pnpm --filter @ek/web test` — Expected: PASS.

- [ ] **Step 5: Commit** `feat(web): panel — słówka rozdziału, obrazki, nagrania i zatwierdzanie`

### Task 8: E2E przepływu admina, dokumentacja

**Files:**
- Create: `apps/web/e2e/admin-flow.spec.ts`, fixture `apps/web/e2e/fixtures/` (mały PNG i MP3 — kopie istniejących plików z licencją, nie nowe źródła)
- Modify: `apps/web/playwright.config.ts` (spec admina tylko w projekcie `desktop`), `README.md` (sekcja „Panel admina”: `/admin`, w dev bez logowania, zmienne Access), `docs/superpowers/plans/2026-12-04-roadmap.md` (link do tego planu)

**Interfaces:**
- Consumes: wszystko powyżej; aplikacja z `docker compose up --build -d app` (dev, Access wyłączony).

- [ ] **Step 1: Write the test** `admin creates a chapter that a child can open`: numer losowy 900–998; `/admin` → widać „DEV”; nowy rozdział → dwa słówka („sun”, „moon”) → każde: obrazek + MP3 → „Zatwierdź” → „Opublikuj” → nowa karta `/` → Start → rozdział o tym numerze widoczny → otwiera ćwiczenia. `afterAll`: usunięcie rozdziału przez API (`DELETE` z `Origin`). Drugi test: `admin navigation is not taken over by the service worker` — po wizycie dziecka (SW aktywny) `page.goto("/admin")` → odpowiedź z sieci (`response.fromServiceWorker() === false`).

- [ ] **Step 2: Run** `docker compose up --build -d app && pnpm --filter @ek/web e2e` — Expected: wszystkie projekty zielone, admin tylko na desktop.

- [ ] **Step 3: Commit** `test(web): E2E panelu admina; docs: README i roadmapa`

---

## Zostawione wykonawcy

- Układ i drobne teksty panelu (w granicach Global Constraints).
- Czy `AdminWord` ma pole `updatedAt` (przydatne przy podwójnym kliknięciu) — niewymagane.
- Sprzątanie osieroconych plików mediów po podmianie obrazka — poza M3 (do zanotowania jako drobiazg).
