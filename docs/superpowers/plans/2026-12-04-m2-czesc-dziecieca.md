# M2 Część dziecięca — plan implementacji

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dziecko na komputerze, tablecie i telefonie przechodzi pełną ścieżkę Start → Rozdziały → Ćwiczenia → moduł do 100% → Brawo, z poleceniami głosowymi, gwiazdkami w `localStorage` i działaniem z pamięci urządzenia (service worker), zgodnie z zaakceptowanymi makietami.

**Architecture:** Cała logika gry to czyste funkcje TypeScript (`apps/web/src/engine/`) testowane jednostkowo: kolejka modułu z regułą 100%, budowanie pytań i dystraktorów, postęp. Warstwa React (`screens/`, `exercises/`) tylko wyświetla stan i zgłasza `correct`/`wrong`. Dźwięk przez jeden odtwarzacz Web Audio (dekodowanie z wyprzedzeniem), efekty syntetyzowane w kodzie, polskie polecenia jako pliki MP3 w repo. Ręcznie napisany service worker budowany drugim przebiegiem Vite (lista plików szkieletu z manifestu Vite). Nawigacja to reducer stanu ekranów (bez routera URL) — każda sesja zaczyna się od „Start”, który i tak jest potrzebny do odblokowania dźwięku.

**Tech Stack:** React 19, Vite 8, TypeScript 7, Vitest 5 (+ jsdom, @testing-library/react, @testing-library/user-event), Playwright (chromium + webkit), @fontsource/andika i @fontsource/patrick-hand (SIL OFL), espeak-ng (polecenia, przez Dockera), Hono (jedna zmiana w serwerze).

**Spec:** [../specs/2026-12-04-englishkidsapp-design.md](../specs/2026-12-04-englishkidsapp-design.md) (rozdz. 3, 4, 6, 8 „Testy i CI”) · **Makiety (zaakceptowane 2026-12-04):** [../mockups/m2-screens.html](../mockups/m2-screens.html) · Etapy: [roadmap](2026-12-04-roadmap.md)

## Global Constraints

- **Dziecko nie musi nic czytać.** Jedyny tekst widoczny w części dziecięcej: angielskie słówka w ćwiczeniach i numery rozdziałów. Wszystkie przyciski to ikony; każdy ekran ma polecenie głosowe PL i przycisk 💬 „powtórz polecenie”. Wyjątek: podstrona „Autorzy ilustracji” (dla dorosłych).
- **AI nie jest wywoływane** w części dziecięcej; po pierwszym wejściu do rozdziału ćwiczenia nie wykonują żadnych zapytań sieciowych.
- **Zero danych o dziecku:** żadnych ciasteczek, analityki, zewnętrznych zapytań (fonty self-hosted, nie Google Fonts). Postęp tylko w `localStorage`, klucz `ek.progress.v1`.
- **Reguła 100%** (spec 6.2): błąd nie restartuje modułu; słówko z błędem trzeba jeszcze raz zaliczyć bez błędu, wraca na koniec kolejki. Wyjście w połowie = brak gwiazdki i brak zapisu.
- **Urządzenia** (spec 6.4): cele dotyku ≥ 64 px (CSS), brak interakcji tylko na hover, Pointer Events, `touch-action: none` na planszy łączenia, `touch-action: manipulation` na całej aplikacji (bez zoomu podwójnym tapnięciem).
- **Liczby opcji:** wybór — 4 kafelki, 3 gdy `matchMedia("(max-width: 599px)")`; warianty z głośnikami — zawsze 3. Łączenie — do 4 par, do 3 przy `max-width: 599px`.
- **Kolory rodzajów** (z makiet): `--c-snd: #ffa63d` (zaczyna się od dźwięku), `--c-img: #4fd18b` (od obrazka), `--c-txt: #ff86bd` (od napisu), `--c-warm: #ffd23f` (rozgrzewka i łączenie). Tusz `--ink: #1d3557`, kratka `--grid: #dbe8f5`, margines `--margin: #f4a3a8`, `--ok: #2ba84a`, `--oops: #e5677a`, `--star: #f2b705`. Kroje: Andika (słówka, napisy), Patrick Hand (numery rozdziałów).
- **Kolejność menu ćwiczeń** (od najłatwiejszego): `yes-no`, `snd-img`, `img-txt`, `snd-txt`, `txt-img`, `img-snd`, `txt-snd`, `match-img-txt`, `match-img-snd`.
- Kod i identyfikatory po angielsku, dokumentacja i commit messages po polsku (jak w M1). Biome bez wyjątków poza istniejącymi.
- Bez nowych zależności w `apps/server`.

## Review Focus

1. **iPhone z przełącznikiem wyciszenia** — Web Audio na iOS jest wtedy niemy, a dziecko nie wie dlaczego. Oczekiwane: przy „Start” ustawiamy `navigator.audioSession.type = "playback"` (gdy dostępne) i odblokowujemy kontekst w geście. Test w Task 4: `unlock sets audio session to playback when available`.
2. **Mało słówek** — paczka z jednym rozdziałem o 2 słówkach: wybór dostaje 1 dystraktor (2 kafelki), łączenie 2 pary, „Zgadza się?” nadal ma pary błędne. Nic się nie zapętla ani nie wywala. Testy w Task 2: `offers fewer options when the bundle is small`, `yes-no mismatch uses another word even with two words`.
3. **To samo słówko w dwóch rozdziałach** (np. „orange” w Fruit i Colors) — dystraktor o tym samym tekście lub obrazku dałby dwie poprawne odpowiedzi. Test w Task 2: `never offers a distractor with the target's text or image`.
4. **Szybkie podwójne dotknięcie** w trakcie animacji „dobrze” (700 ms) — liczy się podwójnie albo zalicza błąd następnemu słówku. Oczekiwane: odpowiedzi ignorowane, dopóki pytanie jest zablokowane. Test w Task 7: `ignores taps while the answer animation runs`.
5. **`localStorage` niedostępny lub uszkodzony** (Safari w trybie prywatnym, ręcznie zmieniony JSON) — aplikacja działa, postęp trzymany w pamięci. Testy w Task 3: `falls back to memory when storage throws`, `ignores corrupted progress`.

---

## Struktura plików

```
apps/web/
  package.json                      + vitest, jsdom, testing-library, playwright, fontsource; skrypty test, e2e, build (2 przebiegi)
  vite.config.ts                    + build.manifest, test config (vitest)
  vite.sw.config.ts                 drugi przebieg: src/sw/sw.ts → dist/sw.js (iife), wstrzykuje listę precache
  playwright.config.ts
  index.html                        theme-color, bez zewnętrznych fontów
  scripts/make-prompts.sh           polecenia PL (espeak-ng pl w Dockerze) → src/assets/prompts/*.mp3
  src/
    main.tsx                        render + rejestracja SW (tylko PROD)
    App.tsx                         stan nawigacji, dostawcy (treść, dźwięk, postęp)
    engine/
      kinds.ts                      ExerciseKind, EXERCISE_KINDS (kolejność menu), metadane (kolor, ikony, polecenie)
      module.ts                     kolejka modułu i reguła 100%
      questions.ts                  dystraktory, pytania wyboru, „Zgadza się?”, rundy łączenia
      random.ts                     Rng, shuffle
    progress.ts                     localStorage + gwiazdki
    nav.ts                          reducer ekranów + integracja z historią przeglądarki
    content.ts                      useContent(), prefetchChapter()
    audio/
      player.ts                     createPlayer(): unlock, load (dekodowanie), play, stop
      sfx.ts                        efekty: ok, oops, fanfare (oscylatory)
      prompts.ts                    PromptId → URL (importy MP3)
      AudioProvider.tsx             kontekst React z odtwarzaczem
    sw/
      strategy.ts                   routeRequest(), mediaToPrune() — czyste funkcje
      sw.ts                         service worker
      register.ts                   registerServiceWorker()
    ui/
      theme.css                     tokeny z makiet, kratka, naklejki, animacje (shake, pop), prefers-reduced-motion
      Frame.tsx                     tło zeszytu + pasek (wstecz, 💬, kropki postępu)
      Sticker.tsx, SpeakerButton.tsx, KindIcon.tsx, ProgressDots.tsx, icons.tsx
    screens/
      StartScreen.tsx, ChaptersScreen.tsx, ExercisesScreen.tsx, DoneScreen.tsx, CreditsScreen.tsx, ErrorScreen.tsx
    exercises/
      ModuleRunner.tsx              silnik modułu ↔ komponent ćwiczenia, polecenie na starcie, zapis gwiazdki
      ChoiceExercise.tsx            6 wariantów wyboru
      YesNoExercise.tsx
      MatchExercise.tsx             łączenie liniami (2 warianty)
      hit.ts                        hitTest() — czysta funkcja
    assets/prompts/*.mp3
  test/                             testy jednostkowe i komponentów (vitest)
  e2e/                              Playwright
apps/server/src/routes/spa.ts       /sw.js z Cache-Control: no-cache
.github/workflows/ci.yml            + job e2e
```

---

### Task 1: Infrastruktura testów w `apps/web` i silnik modułu

**Files:**
- Modify: `apps/web/package.json`, `apps/web/vite.config.ts`, `apps/web/tsconfig.json` (dodać `test`, typy `vitest/globals` niepotrzebne — importy jawne)
- Create: `apps/web/src/engine/random.ts`, `apps/web/src/engine/module.ts`, `apps/web/test/module.test.ts`

**Interfaces:**
- Produces:
  - `type Rng = () => number` (wartości z [0,1)); `shuffle<T>(items: readonly T[], rng: Rng): T[]` (Fisher–Yates, nie mutuje wejścia).
  - `type ModuleState = { readonly queue: readonly number[]; readonly passed: readonly number[]; readonly flagged: readonly number[]; readonly total: number }`
  - `createModule(wordIds: readonly number[], rng: Rng): ModuleState` — kolejka = potasowane id.
  - `nextRound(state: ModuleState, size: number): number[]` — pierwsze `min(size, queue.length)` id.
  - `markWrong(state: ModuleState, wordId: number): ModuleState` — dodaje do `flagged` (idempotentnie).
  - `completeRound(state: ModuleState, roundIds: readonly number[]): ModuleState` — usuwa id rundy z kolejki; oflagowane wracają na koniec kolejki (odflagowane), pozostałe trafiają do `passed`. Id spoza kolejki ignoruje (wypełniacze rund łączenia).
  - `isDone(state: ModuleState): boolean` — pusta kolejka.

- [ ] **Step 1: Konfiguracja** — dodać devDependencies `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`; skrypt `"test": "vitest run"`; w `vite.config.ts` sekcja `test: { environment: "jsdom", include: ["test/**/*.test.{ts,tsx}"], setupFiles: ["test/setup.ts"] }` (`setup.ts` importuje `@testing-library/jest-dom/vitest`).

- [ ] **Step 2: Testy silnika** (`test/module.test.ts`), z deterministycznym `rng = () => 0`:

```ts
test("creates a queue with every word once", () => {
  const s = createModule([1, 2, 3], () => 0);
  expect([...s.queue].sort()).toEqual([1, 2, 3]);
  expect(s.total).toBe(3);
});
test("passes a word answered without a mistake", () => {
  const m = createModule([1, 2], () => 0);
  const first = m.queue[0]!;
  const s = completeRound(m, [first]);
  expect(s.passed).toEqual([first]);
  expect(s.queue).not.toContain(first);
});
test("requeues a word answered after a mistake at the end", () => {
  let s = createModule([1, 2, 3], () => 0);
  const id = nextRound(s, 1)[0]!;
  s = completeRound(markWrong(s, id), [id]);
  expect(s.queue.at(-1)).toBe(id);
  expect(s.passed).not.toContain(id);
  expect(s.flagged).toEqual([]);
});
test("finishes only when every word is passed without a mistake", () => { /* 2 słówka, błąd na pierwszym → isDone false po 2 rundach, true po 3 */ });
test("completeRound ignores filler ids outside the queue", () => { /* runda [id, 999] → passed zawiera id, nie 999 */ });
test("nextRound never returns more than the queue holds", () => { expect(nextRound(createModule([1], rng), 4)).toHaveLength(1); });
test("shuffle keeps all items and does not mutate input", ...);
```

- [ ] **Step 3: Uruchomić** `pnpm --filter @ek/web test` → Expected: FAIL (brak modułów).
- [ ] **Step 4: Zaimplementować** `random.ts` i `module.ts`.
- [ ] **Step 5: Uruchomić** `pnpm --filter @ek/web test && pnpm typecheck` → Expected: PASS.
- [ ] **Step 6: Commit** `feat(web): silnik modułu z regułą 100% i infrastruktura testów`

---

### Task 2: Rodzaje ćwiczeń, dystraktory i budowanie pytań

**Files:**
- Create: `apps/web/src/engine/kinds.ts`, `apps/web/src/engine/questions.ts`, `apps/web/test/questions.test.ts`

**Interfaces:**
- Consumes: `Rng`, `shuffle` (Task 1); `PublicWord`, `BundleChapter`, `ContentBundle` z `@ek/shared`.
- Produces:
  - `type Form = "snd" | "img" | "txt"`
  - `type ExerciseKind = "yes-no" | "snd-img" | "img-txt" | "snd-txt" | "txt-img" | "img-snd" | "txt-snd" | "match-img-txt" | "match-img-snd"`
  - `EXERCISE_KINDS: readonly ExerciseKind[]` w kolejności z Global Constraints.
  - `KIND_INFO: Record<ExerciseKind, { mechanic: "choice" | "yes-no" | "match"; stimulus?: Form; answer?: Form; color: "snd" | "img" | "txt" | "warm"; prompt: PromptId }>` — `color` = forma bodźca dla wyboru, `warm` dla `yes-no` i `match-*`. `PromptId` zdefiniowany tutaj: `"pick-chapter" | "pick-exercise" | "yes-no" | "snd-img" | "snd-txt" | "img-txt" | "txt-img" | "pick-sound" | "match-img-txt" | "match-img-snd" | "bravo"` (warianty `img-snd` i `txt-snd` dzielą `pick-sound`).
  - `type WordPool = { chapter: readonly PublicWord[]; others: readonly PublicWord[] }`; `poolFor(bundle: ContentBundle, chapterId: number): WordPool`.
  - `pickDistractors(target: PublicWord, pool: WordPool, count: number, rng: Rng): PublicWord[]` — najpierw z rozdziału, potem z innych; bez słówek o tym samym tekście (bez rozróżniania wielkości liter, po `trim`) ani tym samym `imageUrl` co cel lub co już wybrane; może zwrócić mniej niż `count`.
  - `type ChoiceQuestion = { kind: ExerciseKind; target: PublicWord; options: PublicWord[] }` — opcje potasowane, zawierają cel; `buildChoice(kind, target, pool, optionCount, rng): ChoiceQuestion`.
  - `type YesNoQuestion = { target: PublicWord; shown: PublicWord; matches: boolean }` — obrazek `target`, odtwarzana wymowa `shown`; `buildYesNo(target, pool, rng): YesNoQuestion` — `matches` z prawdopodobieństwem 0,5 (`rng() < 0.5`); przy niezgodności `shown` = jeden dystraktor.
  - `type MatchRound = { pairs: PublicWord[]; left: PublicWord[]; right: PublicWord[] }` — `left` obrazki, `right` napisy/głośniki, obie kolumny niezależnie potasowane; `buildMatchRound(roundWords: readonly PublicWord[], passedWords: readonly PublicWord[], rng): MatchRound` — gdy runda ma 1 słówko, dobiera do 2 wypełniaczy z `passedWords` (tylko dla kolumn; silnik je ignoruje).

- [ ] **Step 1: Testy** (`test/questions.test.ts`), dane: helper `word(id, text, img = \`/media/${id}.svg\`)`:

```ts
test("menu order is easiest first", () => expect(EXERCISE_KINDS).toEqual(["yes-no","snd-img","img-txt","snd-txt","txt-img","img-snd","txt-snd","match-img-txt","match-img-snd"]));
test("takes distractors from the same chapter first", ...);      // rozdział 4 słówka, inne 10 → 3 dystraktory z rozdziału
test("fills missing distractors from other chapters", ...);       // rozdział 2 słówka → 1 z rozdziału + 2 z innych
test("never offers a distractor with the target's text or image", ...); // "Orange" w innym rozdziale, "orange " i ten sam imageUrl → pominięte
test("offers fewer options when the bundle is small", () => {    // jedyny rozdział, 2 słówka
  expect(buildChoice("snd-img", a, pool, 4, rng).options).toHaveLength(2);
});
test("choice options contain the target exactly once", ...);
test("yes-no mismatch uses another word even with two words", ...); // rng → 0.9 ⇒ matches false, shown.id !== target.id
test("yes-no match plays the target itself", ...);                  // rng → 0.1 ⇒ matches true, shown === target
test("single-word match round gets fillers from passed words", ...); // 1 słówko + 2 zaliczone → pairs.length 1, left.length 3
test("match columns hold the same words", ...);
```

- [ ] **Step 2: Uruchomić** `pnpm --filter @ek/web test` → Expected: FAIL.
- [ ] **Step 3: Zaimplementować** `kinds.ts`, `questions.ts`.
- [ ] **Step 4: Uruchomić** → Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): rodzaje ćwiczeń, dystraktory i budowanie pytań`

---

### Task 3: Postęp i gwiazdki

**Files:**
- Create: `apps/web/src/progress.ts`, `apps/web/test/progress.test.ts`

**Interfaces:**
- Consumes: `ExerciseKind`, `EXERCISE_KINDS` (Task 2).
- Produces:
  - `type Progress = Record<string, ExerciseKind[]>` (klucz = `String(chapterId)`).
  - `createProgressStore(storage: Pick<Storage, "getItem" | "setItem"> | null): ProgressStore` z metodami `get(): Progress`, `isDone(chapterId: number, kind: ExerciseKind): boolean`, `markDone(chapterId: number, kind: ExerciseKind): void`, `subscribe(fn: () => void): () => void`.
  - `chapterStars(progress: Progress, chapterId: number): number` — 0–5: `done === 0 ? 0 : Math.max(1, Math.floor(done * 5 / EXERCISE_KINDS.length))`; liczone tylko rodzaje z `EXERCISE_KINDS` (stare/nieznane wpisy ignorowane).
  - `browserProgressStore()` — `createProgressStore(window.localStorage)`, a gdy dostęp do `localStorage` rzuca — `createProgressStore(null)`.

- [ ] **Step 1: Testy:**

```ts
test("marks an exercise done and persists it under ek.progress.v1", ...); // fake storage Map → JSON pod kluczem
test("loads saved progress on creation", ...);
test("ignores corrupted progress", ...);                 // getItem → "{oops" ⇒ get() = {}
test("falls back to memory when storage throws", ...);   // setItem rzuca QuotaExceededError ⇒ isDone nadal true w tej sesji
test("markDone is idempotent", ...);
test("stars: 0 for none, 1 for one, 5 for all nine", ...);
test("stars ignore unknown kinds", ...);
test("notifies subscribers on change", ...);
```

- [ ] **Step 2:** `pnpm --filter @ek/web test` → Expected: FAIL.
- [ ] **Step 3:** Implementacja `progress.ts`.
- [ ] **Step 4:** → Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): postęp w localStorage i gwiazdki rozdziałów`

---

### Task 4: Dźwięk — odtwarzacz, efekty i polskie polecenia

**Files:**
- Create: `apps/web/src/audio/player.ts`, `apps/web/src/audio/sfx.ts`, `apps/web/src/audio/prompts.ts`, `apps/web/src/audio/AudioProvider.tsx`, `apps/web/scripts/make-prompts.sh`, `apps/web/src/assets/prompts/*.mp3`, `apps/web/test/player.test.ts`
- Modify: `apps/web/src/vite-env.d.ts` jeśli trzeba (`*.mp3` jest w `vite/client`)

**Interfaces:**
- Consumes: `PromptId` (Task 2).
- Produces:
  - `type Player = { unlock(): Promise<void>; load(url: string): Promise<void>; play(url: string): Promise<void>; stop(): void; context: AudioContext }`
  - `createPlayer(deps: { ctx: AudioContext; fetch: typeof fetch; nav?: Navigator }): Player`:
    - `unlock()` — w geście użytkownika: `nav.audioSession.type = "playback"` gdy `audioSession` istnieje; `ctx.resume()`; odtworzenie 1-próbkowego cichego bufora (iOS).
    - `load(url)` — `fetch` → `arrayBuffer` → `decodeAudioData`; bufor w `Map`; równoległe wywołania dla tego samego URL współdzielą jedną obietnicę; błąd nie jest zapamiętywany (następne `load` próbuje ponownie).
    - `play(url)` — zatrzymuje poprzednie źródło, ładuje w razie potrzeby, startuje nowe; obietnica kończy się po `ended` albo po `stop()`.
  - `sfx(ctx: AudioContext, name: "ok" | "oops" | "fanfare"): void` — krótkie dźwięki z oscylatorów (ok: dwa rosnące tony ~120 ms; oops: miękki niski „bum” ~150 ms, sinus z opadającą częstotliwością; fanfare: 4 nuty arpeggio). Bez plików, więc bez licencji.
  - `PROMPTS: Record<PromptId, string>` — URL-e z importów `../assets/prompts/<id>.mp3`.
  - `AudioProvider` + `usePlayer(): Player`; `ctx` tworzony leniwie przy pierwszym `unlock()`. Testy komponentów wstrzykują atrapę przez `AudioProvider player={fake}`.

- [ ] **Step 1: Testy** (`test/player.test.ts`) z atrapą `AudioContext` (obiekt z `resume`, `decodeAudioData`, `createBufferSource` zwracającym źródło z `start/stop/onended`, `createBuffer`, `destination`):

```ts
test("unlock sets audio session to playback when available", ...);  // nav = { audioSession: { type: "auto" } } ⇒ "playback"
test("unlock works without audioSession", ...);
test("load fetches and decodes a url once for concurrent calls", ...); // 2× load ⇒ fetch wywołany 1×
test("a failed load is retried next time", ...);
test("play stops the previous sound", ...);                         // play(a), play(b) ⇒ źródło a.stop() wywołane
test("play resolves when the sound ends", ...);
```

- [ ] **Step 2:** → Expected: FAIL.
- [ ] **Step 3: Implementacja** `player.ts`, `sfx.ts`, `AudioProvider.tsx`.
- [ ] **Step 4: Polecenia głosowe.** `scripts/make-prompts.sh` na wzór `apps/server/scripts/make-seed-audio.sh` (alpine + `espeak-ng -v pl -s 140` + `ffmpeg loudnorm`, 44,1 kHz mono 64 kb/s) generuje do `src/assets/prompts/` pliki o nazwach `PromptId`. Teksty (dokładnie te):

| PromptId | Tekst |
|---|---|
| `pick-chapter` | Wybierz rozdział. |
| `pick-exercise` | Wybierz ćwiczenie. |
| `yes-no` | Posłuchaj. Czy to słowo pasuje do obrazka? |
| `snd-img` | Posłuchaj i dotknij obrazka. |
| `snd-txt` | Posłuchaj i dotknij napisu. |
| `img-txt` | Popatrz na obrazek i dotknij pasującego napisu. |
| `txt-img` | Popatrz na napis i dotknij pasującego obrazka. |
| `pick-sound` | Posłuchaj głośników i wybierz ten, który pasuje. |
| `match-img-txt` | Połącz obrazki z napisami. |
| `match-img-snd` | Posłuchaj głośników i połącz je z obrazkami. |
| `bravo` | Brawo! |

Uruchomić skrypt, odsłuchać 2–3 pliki, zacommitować MP3. Ruling do ledgera: espeak-ng brzmi syntetycznie; w M4 skrypt można przełączyć na TTS OpenAI (polski głos) bez zmian w kodzie aplikacji.

- [ ] **Step 5:** `pnpm --filter @ek/web test && pnpm typecheck && pnpm lint` → Expected: PASS.
- [ ] **Step 6: Commit** `feat(web): odtwarzacz Web Audio, efekty i polskie polecenia głosowe`

---

### Task 5: Service worker i praca z pamięci urządzenia

**Files:**
- Create: `apps/web/src/sw/strategy.ts`, `apps/web/src/sw/sw.ts`, `apps/web/src/sw/register.ts`, `apps/web/vite.sw.config.ts`, `apps/web/test/sw-strategy.test.ts`
- Modify: `apps/web/package.json` (`"build": "vite build && vite build --config vite.sw.config.ts"`), `apps/web/vite.config.ts` (`build.manifest: true`), `apps/web/src/main.tsx`, `apps/server/src/routes/spa.ts`, `apps/server/test/spa.test.ts`

**Interfaces:**
- Consumes: `ContentBundle` (typ, `import type` — SW nie może dociągać Zoda).
- Produces:
  - `type Route = "shell-asset" | "content" | "media" | "navigation" | "passthrough"`
  - `routeRequest(req: { url: string; method: string; mode: RequestMode; hasRange: boolean }, origin: string): Route` — inne originy, metody ≠ GET i żądania z `Range` → `passthrough`; `/assets/*` → `shell-asset`; `/api/content` → `content`; `/media/*` → `media`; `mode === "navigate"` → `navigation`; reszta → `passthrough`.
  - `mediaToPrune(cachedPaths: readonly string[], bundle: ContentBundle): string[]` — ścieżki `/media/*` z cache, których nie ma w paczce (obrazki, nagrania, okładki).
  - `sw.ts` — stałe wstrzykiwane przez `vite.sw.config.ts` (`define`): `__PRECACHE__: string[]` (z `dist/.vite/manifest.json`: wszystkie `file`, `css`, `assets` + `"/"`), `__BUILD_ID__` (sha256 listy, 12 znaków). Cache: `ek-shell-${__BUILD_ID__}`, `ek-content`, `ek-media`.
    - `install`: precache listy do `ek-shell-*`, `skipWaiting()`.
    - `activate`: usuwa inne `ek-shell-*`, `clients.claim()`.
    - `shell-asset`: cache-first (`ek-shell-*`), przy braku — sieć i zapis.
    - `navigation`: network-first, przy błędzie sieci — `"/"` z `ek-shell-*`.
    - `content`: network-first (przeglądarka sama dokleja `If-None-Match`); odpowiedź 200 → zapis do `ek-content` i przycięcie `ek-media` przez `mediaToPrune`; 304 obsługuje przeglądarka; błąd sieci → ostatnia wersja z `ek-content`, a bez niej — błąd.
    - `media`: cache-first (`ek-media`), zapisywane tylko odpowiedzi 200.
  - `registerServiceWorker(): void` — `navigator.serviceWorker.register("/sw.js")` po `load`, tylko gdy `import.meta.env.PROD` i API dostępne.
  - Serwer: `GET /sw.js` → `Cache-Control: no-cache` (pozostałe pliki bez zmian).

- [ ] **Step 1: Testy strategii** (`test/sw-strategy.test.ts`):

```ts
test("routes hashed assets to the shell cache", ...);           // /assets/index-abc.js → "shell-asset"
test("routes the content bundle network-first", ...);           // /api/content → "content"
test("routes media cache-first", ...);                          // /media/<64hex>.svg → "media"
test("passes through range requests, other origins and POST", ...);
test("routes page loads as navigation", ...);                   // mode "navigate", /  → "navigation"
test("passes through credits and health", ...);                 // /api/credits, /healthz → "passthrough"
test("prunes media no longer in the bundle", ...);              // cache [/media/a.svg, /media/b.mp3], paczka zna a.svg → ["/media/b.mp3"]
test("keeps chapter covers", ...);
```

- [ ] **Step 2: Test serwera** w `apps/server/test/spa.test.ts`: `test("serves the service worker without caching", ...)` — plik `sw.js` w tymczasowym `webDir` → `Cache-Control: no-cache`, `Content-Type` JavaScript.
- [ ] **Step 3:** `pnpm test` → Expected: FAIL w obu nowych plikach testów.
- [ ] **Step 4:** Implementacja `strategy.ts`, `sw.ts`, `vite.sw.config.ts` (tryb lib, `formats: ["iife"]`, `fileName: () => "sw.js"`, `emptyOutDir: false`, wtyczka czytająca manifest w `config()` i ustawiająca `define`), `register.ts`, zmiana w `spa.ts`.
- [ ] **Step 5:** `pnpm test && pnpm --filter @ek/web build && ls apps/web/dist/sw.js && grep -c '/assets/' apps/web/dist/sw.js` → Expected: testy PASS, plik istnieje, licznik ≥ 1.
- [ ] **Step 6: Commit** `feat(web): service worker — szkielet, paczka treści i media w pamięci urządzenia`

---

### Task 6: Wygląd, nawigacja i ekrany wejścia

**Files:**
- Create: `apps/web/src/ui/*` (z Struktury plików), `apps/web/src/nav.ts`, `apps/web/src/content.ts`, `apps/web/src/screens/{StartScreen,ChaptersScreen,ExercisesScreen,CreditsScreen,ErrorScreen}.tsx`, `apps/web/test/nav.test.ts`, `apps/web/test/screens.test.tsx`
- Modify: `apps/web/src/App.tsx` (zastępuje zaślepkę M1), `apps/web/src/main.tsx`, `apps/web/index.html`, `apps/web/package.json` (`@fontsource/andika`, `@fontsource/patrick-hand`)

**Interfaces:**
- Consumes: `PROMPTS`, `usePlayer` (Task 4); `chapterStars`, `browserProgressStore` (Task 3); `EXERCISE_KINDS`, `KIND_INFO` (Task 2); `ContentBundle` (shared).
- Produces:
  - `type Screen = { name: "start" } | { name: "chapters" } | { name: "exercises"; chapterId: number } | { name: "module"; chapterId: number; kind: ExerciseKind } | { name: "done"; chapterId: number; kind: ExerciseKind } | { name: "credits" }`
  - `navReducer(screen: Screen, action: { type: "open"; to: Screen } | { type: "back" }): Screen` — `back`: `chapters`/`credits` → `start`, `exercises` → `chapters`, `module`/`done` → `exercises` tego rozdziału, `start` → `start`.
  - `useNav(): [Screen, (to: Screen) => void, () => void]` — `open` robi `history.pushState`, `popstate` wywołuje `back` (przycisk wstecz Androida i przeglądarki).
  - `useContent(): { status: "loading" } | { status: "error"; retry: () => void } | { status: "ready"; bundle: ContentBundle }` — jedno `fetch("/api/content")` przy starcie aplikacji, walidacja `ContentBundle.parse`.
  - `prefetchChapter(chapter: BundleChapter, player: Player): Promise<void>` — `fetch` każdego `imageUrl` (SW zapisuje) + `player.load` każdego `audioUrl`; błędy pojedynczych plików nie odrzucają całości.
  - Komponenty UI: `Frame({ onBack?, prompt?: PromptId, progress?: { done: number; total: number }, children })` — `prompt` odtwarzany automatycznie przy montowaniu i przyciskiem 💬; `Sticker`, `SpeakerButton({ url, size })`, `KindIcon({ kind })`, `ProgressDots({ done, total })` (kropki do 10, powyżej — pasek).

Wygląd ekranów odwzorowuje sekcję 1 makiet: Start (wielki przycisk ▶ w kolorze `--sun`, dwie naklejki dekoracyjne z okładek pierwszych rozdziałów, mała ikona ⓘ w rogu → `credits`), Rozdziały (naklejki z taśmą: okładka + numer krojem Patrick Hand + 5 gwiazdek; siatka zawija się; polecenie `pick-chapter`), Ćwiczenia (siatka 3×3 kart w kolorach rodzaju z ikonami na białych żetonach, gwiazdka w białym kółku przy ukończonych; polecenie `pick-exercise`; przy wejściu `prefetchChapter`). Credits: lista z `/api/credits` (miniatura, autor, licencja, link do źródła) + stałe akapity o syntetycznych głosach (espeak-ng, a od M4 AI) i krojach (SIL OFL); bez sieci — komunikat i przycisk ↻. Error: ⚠️ i ↻ (`retry`). `theme.css` respektuje `prefers-reduced-motion` (bez potrząsania i podskoków).

- [ ] **Step 1: Testy nawigacji** (`test/nav.test.ts`): `back from module returns to the chapter's exercises`, `back from exercises returns to chapters`, `back from start stays on start`, `open replaces the screen`.
- [ ] **Step 2: Testy ekranów** (`test/screens.test.tsx`, atrapa playera i paczka z 2 rozdziałami):

```tsx
test("start button unlocks audio and opens chapters", ...);     // klik ▶ ⇒ player.unlock wywołane, widać 2 rozdziały
test("chapters show number and stars from progress", ...);     // markDone(1,"snd-img") ⇒ rozdział 1 ma 1 pełną gwiazdkę (aria-label "1 z 5")
test("exercise menu lists nine kinds in order with done badge", ...);
test("shows a retry button when content fails to load", ...);
test("no visible Polish text on child screens", ...);           // Start/Rozdziały/Ćwiczenia: textContent zawiera tylko cyfry, ★/☆ i słówka
```

Elementy interaktywne mają `aria-label` po polsku (dla czytników ekranu i testów), nie widoczny tekst.

- [ ] **Step 3:** → Expected: FAIL.
- [ ] **Step 4:** Implementacja (fonty przez `import "@fontsource/andika/400.css"` itd. w `main.tsx`; `index.html`: `<meta name="theme-color" content="#fdfeff">`, `lang="pl"`).
- [ ] **Step 5:** `pnpm test && pnpm typecheck && pnpm lint && pnpm --filter @ek/web build` → Expected: PASS. Ręcznie: `docker compose up --build`, otworzyć `http://localhost:3000` w panelu przeglądarki, porównać z sekcją 1 makiet na 1280×900 i 375×812.
- [ ] **Step 6: Commit** `feat(web): wygląd zeszytu, nawigacja i ekrany Start, Rozdziały, Ćwiczenia, Autorzy`

---

### Task 7: Moduł i ćwiczenia wyboru (6 wariantów) + Brawo

**Files:**
- Create: `apps/web/src/exercises/ModuleRunner.tsx`, `apps/web/src/exercises/ChoiceExercise.tsx`, `apps/web/src/screens/DoneScreen.tsx`, `apps/web/test/choice.test.tsx`
- Modify: `apps/web/src/App.tsx` (ekrany `module` i `done`)

**Interfaces:**
- Consumes: silnik (Task 1), `buildChoice`, `poolFor`, `KIND_INFO` (Task 2), `ProgressStore` (Task 3), `usePlayer`, `sfx`, `PROMPTS` (Task 4), `Frame`, `SpeakerButton`, `Sticker` (Task 6).
- Produces:
  - `type ExerciseProps = { round: PublicWord[]; pool: WordPool; passed: PublicWord[]; onCorrect: (wordId: number) => void; onWrong: (wordId: number) => void; onRoundDone: () => void; rng: Rng }` — wspólny kontrakt komponentów ćwiczeń (spec 6.3). Wybór i „Zgadza się?” mają rundę 1 słówka i po trafieniu wołają `onRoundDone`.
  - `ModuleRunner({ chapter, kind, bundle, progress, onDone, onBack, rng = Math.random })` — tworzy `createModule`, przy starcie gra polecenie `KIND_INFO[kind].prompt`, rozmiar rundy: 1 dla `choice`/`yes-no`, 4 albo 3 (`max-width: 599px`) dla `match`; `onWrong` → `markWrong` + `sfx("oops")`; `onRoundDone` → `completeRound`; gdy `isDone` → `progress.markDone(chapter.id, kind)` i `onDone()`. Wyjście (`onBack`) nic nie zapisuje. `ProgressDots` = `passed.length / total`.
  - `ChoiceExercise` (`kind` z `KIND_INFO`): bodziec `snd` → duży `SpeakerButton` odtwarzany automatycznie po poleceniu i przy każdym nowym pytaniu; `img` → naklejka z obrazkiem w ramce `--c-img`; `txt` → naklejka z napisem w ramce `--c-txt`, **bez** odtwarzania po dotknięciu. Odpowiedzi `img`/`txt` → kafelki (2×2 albo 3); odpowiedź `snd` → 3 wiersze [głośnik | ✓]: głośnik odtwarza i podświetla ostatnio słuchany, ✓ wybiera.
  - Reakcje (z makiet): pomyłka — kafelek potrząsa się (klasa `.oops`, 400 ms), `sfx("oops")`, wywołanie `onWrong(target.id)`, dziecko próbuje dalej; trafienie — zielony znaczek, pozostałe kafelki blakną, `sfx("ok")`, po 700 ms następne pytanie. W tym czasie odpowiedzi są **zablokowane**.
  - `DoneScreen({ onAgain, onHome })` — gwiazda-naklejka z animacją „pop”, polecenie `bravo` + `sfx("fanfare")`, przyciski ↻ (to samo ćwiczenie od nowa) i ▦ (menu ćwiczeń).
  - Atrybuty dla E2E: bodziec i każda opcja mają `data-word-id`; kontener ćwiczenia `data-testid="exercise"`.

- [ ] **Step 1: Testy** (`test/choice.test.tsx`, fałszywe timery, atrapa playera, rozdział 2 słówek + inny rozdział 2 słówek, `rng = () => 0`):

```tsx
test("plays the prompt and then the word on start (snd-img)", ...);
test("a wrong tap shakes, keeps the question and flags the word", ...);
test("a word answered after a mistake comes back before the end", ...); // błąd na 1., trafienie, trafienie 2. ⇒ moduł trwa, wraca słówko 1.
test("finishing all words saves the star and calls onDone", ...);       // progress.isDone(ch, "snd-img") === true
test("leaving mid-module saves nothing", ...);
test("ignores taps while the answer animation runs", ...);             // dwa szybkie kliknięcia w poprawny ⇒ 1 completeRound, następne słówko nie dostaje błędu
test("txt-img prompt word is not read aloud when tapped", ...);
test("img-snd: speaker plays, check mark answers", ...);
test("uses three options on narrow screens", ...);                     // matchMedia(max-width: 599px) → true
```

- [ ] **Step 2:** → Expected: FAIL.
- [ ] **Step 3:** Implementacja.
- [ ] **Step 4:** `pnpm test && pnpm typecheck && pnpm lint` → Expected: PASS. Ręcznie w `docker compose up --build`: przejść `snd-img` i `img-snd` rozdziału 1, z jednym błędem; porównać z sekcją 2 i 4 makiet.
- [ ] **Step 5: Commit** `feat(web): silnik modułu w UI, sześć wariantów wyboru i ekran Brawo`

---

### Task 8: „Zgadza się?”

**Files:**
- Create: `apps/web/src/exercises/YesNoExercise.tsx`, `apps/web/test/yesno.test.tsx`
- Modify: `apps/web/src/exercises/ModuleRunner.tsx` (rejestr mechanik)

**Interfaces:**
- Consumes: `ExerciseProps` (Task 7), `buildYesNo` (Task 2).
- Produces: `YesNoExercise(props: ExerciseProps)` — naklejka z obrazkiem `target` (ramka `--c-img`, taśma) + `SpeakerButton` z wymową `shown` (odtwarzana automatycznie), przyciski ✓ (zielony) i ✗ (czerwony) ≥ 64 px. Odpowiedź poprawna, gdy wybór = `matches`. Pomyłka — potrząśnięcie przycisku, `onWrong(target.id)`, dziecko wybiera drugi; trafienie — jak w wyborze (700 ms, blokada).

- [ ] **Step 1: Testy:** `accepts check when the sound matches`, `accepts cross when the sound does not match`, `a wrong judgement flags the word and allows the other button`, `plays the shown word automatically`.
- [ ] **Step 2:** → FAIL. **Step 3:** Implementacja. **Step 4:** → PASS (+ typecheck, lint).
- [ ] **Step 5: Commit** `feat(web): ćwiczenie „Zgadza się?”`

---

### Task 9: Łączenie liniami (obrazek ↔ napis, obrazek ↔ głośnik)

**Files:**
- Create: `apps/web/src/exercises/MatchExercise.tsx`, `apps/web/src/exercises/hit.ts`, `apps/web/test/hit.test.ts`, `apps/web/test/match.test.tsx`
- Modify: `apps/web/src/exercises/ModuleRunner.tsx`

**Interfaces:**
- Consumes: `ExerciseProps` (Task 7), `buildMatchRound` (Task 2).
- Produces:
  - `type Box = { id: string; left: number; top: number; right: number; bottom: number }`
  - `hitTest(point: { x: number; y: number }, boxes: readonly Box[], slop = 12): string | null` — id pola zawierającego punkt, z marginesem `slop` px; przy nakładaniu — najbliższy środek.
  - `MatchExercise(props & { variant: "img-txt" | "img-snd" })` — dwie kolumny (lewa obrazki, prawa napisy albo głośniki), SVG nad planszą (`touch-action: none`). Przeciąganie przez Pointer Events z `setPointerCapture`, w obie strony (z lewej do prawej i odwrotnie); linia jak kreska długopisu (`--ink`, 4 px, zaokrąglone końce, lekko wygięta krzywa Béziera). Po zwolnieniu: `hitTest` w przeciwnej kolumnie; para poprawna → linia zostaje, oba pola obwiedzione `--ok`, `sfx("ok")`; para błędna → linia „zwija się” z animacją 300 ms, `sfx("oops")`, `onWrong(<id słówka, od którego zaczęto ciągnąć>)` (wypełniaczy nie flaguje). Dotknięcie obrazka bez przeciągania odtwarza jego słówko; głośnik w wariancie `img-snd` odtwarza po dotknięciu. Wszystkie pary połączone → po 700 ms `onRoundDone`.
  - Atrybuty dla E2E: każde pole `data-word-id` i `data-side="left" | "right"`.

- [ ] **Step 1: Testy** `hit.test.ts`: `finds the box under the point`, `accepts a point within the slop margin`, `returns null far from every box`, `prefers the nearest centre when boxes overlap`.
- [ ] **Step 2: Testy** `match.test.tsx` (zdarzenia `pointerdown/pointermove/pointerup` przez `fireEvent`, `getBoundingClientRect` podmienione na stałe prostokąty):

```tsx
test("a correct line stays and marks both items", ...);
test("a wrong line snaps back and flags the dragged word", ...);
test("dragging from right to left works too", ...);
test("the round ends after every pair is connected", ...);
test("fillers are never flagged", ...);
test("tapping a picture plays its word", ...);
```

- [ ] **Step 3:** → FAIL. **Step 4:** Implementacja. **Step 5:** → PASS (+ typecheck, lint). Ręcznie: przeciąganie myszą na 1280×900 i dotykiem w emulacji 375×812 (strona się nie przewija w trakcie).
- [ ] **Step 6: Commit** `feat(web): łączenie liniami — obrazek z napisem i z głośnikiem`

---

### Task 10: E2E na desktop, iPad i iPhone + CI

**Files:**
- Create: `apps/web/playwright.config.ts`, `apps/web/e2e/helpers.ts`, `apps/web/e2e/child-flow.spec.ts`, `apps/web/e2e/offline.spec.ts`
- Modify: `apps/web/package.json` (`@playwright/test`, `"e2e": "playwright test"`), `.github/workflows/ci.yml`, `README.md` (jak uruchomić E2E lokalnie), `.gitignore` (`apps/web/test-results/`, `apps/web/playwright-report/`), `docs/superpowers/plans/2026-12-04-roadmap.md` (M2 → link do tego planu; M4: przegenerować polecenia głosem OpenAI)

**Interfaces:**
- Consumes: atrybuty `data-word-id`, `data-side`, `data-testid="exercise"` (Task 7–9), `aria-label` przycisków (Task 6), seed M1 (rozdział 1: cat, dog, fish, bird; rozdział 2: apple, banana, orange).
- Produces:
  - `playwright.config.ts`: `baseURL = process.env.EK_E2E_URL ?? "http://localhost:3000"`; projekty `desktop` (Desktop Chrome), `ipad` (`devices["iPad (gen 7)"]`, webkit), `iphone` (`devices["iPhone 13"]`, webkit). Bez `webServer` — serwer uruchamia CI albo `docker compose up` lokalnie.
  - `helpers.ts`: `answerChoice(page)` — czyta `data-word-id` bodźca i klika opcję o tym samym id; `answerWrong(page)` — klika opcję o innym id; `connectAll(page)` — dla każdego pola lewej kolumny przeciąga myszą (`page.mouse.down/move/up` w kilku krokach) do pola prawej z tym samym `data-word-id`.

- [ ] **Step 1: Testy:**

```ts
// child-flow.spec.ts — wszystkie 3 projekty
test("child completes a choice module with one mistake and earns a star", ...);
//   Start → rozdział 1 → snd-img → answerWrong → potem answerChoice aż do ekranu Brawo
//   → ▦ → karta snd-img ma odznakę gwiazdki → wstecz → rozdział 1 ma 1 gwiazdkę
test("child completes the line matching module", ...);           // match-img-txt, connectAll w każdej rundzie
test("the yes-no warm-up can be finished", ...);
test("leaving mid-module gives no star", ...);
// offline.spec.ts — tylko projekt desktop (test.skip dla webkit: Playwright nie wspiera tam service workerów)
test("after the first visit the app works offline", ...);
//   wejście do rozdziału 1 i jednego ćwiczenia, czekanie na navigator.serviceWorker.ready,
//   context.setOffline(true), reload → Start → rozdział 1 → snd-img: obrazki załadowane (naturalWidth > 0), moduł do końca
```

- [ ] **Step 2:** Lokalnie: `docker compose up --build -d` i `pnpm --filter @ek/web exec playwright install chromium webkit`, potem `pnpm --filter @ek/web e2e` → Expected: wszystkie testy PASS (offline skip na webkit).
- [ ] **Step 3: CI** — nowy job `e2e` (równolegle z `test`; `image` zależy od `[test, e2e]`): serwis `postgres:16-alpine` jak w `test`, `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm --filter @ek/web exec playwright install --with-deps chromium webkit`, seed (`pnpm --filter @ek/server seed` z `EK_DATABASE_URL` na bazę serwisu i `EK_MEDIA_DIR=${{ runner.temp }}/media`), start serwera w tle `node apps/server/dist/main.js` z tymi samymi zmiennymi, czekanie na `curl --retry 30 --retry-connrefused http://localhost:3000/healthz`, `pnpm --filter @ek/web e2e`; przy błędzie upload `apps/web/playwright-report` jako artefakt.
- [ ] **Step 4:** `pnpm lint && pnpm typecheck && pnpm test` → Expected: PASS. Push gałęzi i otwarcie PR → Expected: joby `test`, `e2e`, `image` zielone.
- [ ] **Step 5: Commit** `test(web): E2E przepływu dziecka na desktop, iPad i iPhone; job e2e w CI`

---

## Kolejność i zależności

Task 1 → 2 → 3 są czystą logiką (bez UI). Task 4 i 5 niezależne od siebie, oba po 2. Task 6 po 3 i 4. Task 7 po 6; 8 i 9 po 7. Task 10 na końcu.
