# M6: słówka PL/EN, tabelka, prosty przegląd, zwarty panel, polecenia głosowe — plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:**
- Słówka mają wersję angielską i polską; polska jest tylko w panelu.
- Admin wpisuje je tabelką i zapisuje listę naraz. AI tłumaczy w tle, potem robi obrazek i nagranie.
- Przegląd to siatka z „Zatwierdź wszystkie”, a panel jest zwarty.
- Polecenia głosowe pochodzą z OpenAI (głos coral).

**Architecture:**
- `words.text` zostaje angielską wersją, ale może być NULL. Dochodzi `words.text_pl`.
- W istniejącej kolejce pojawia się zadanie `translate`. Po tłumaczeniu PL→EN handler kolejkuje
  `find_images` i `generate_audio`.
- Nowe endpointy `words/batch` i `chapters/:id/approve` zapisują w jednym zapytaniu z warunkami w `WHERE`.
- Panel dostaje komponenty `WordTable`, `ReviewGrid`, `InfoButton`, a `WordRow` jest przebudowany na zwartą
  linijkę z rozwijanymi szczegółami.

**Tech Stack:** jak w M5: Node 26, Hono, Drizzle, Postgres 16, Zod, React 19, Vitest, Playwright, Biome.

**Spec:** `docs/superpowers/specs/2026-12-04-m6-tlumaczenia-przeglad-design.md`, na bazie
`docs/superpowers/specs/2026-12-04-englishkidsapp-design.md`.

## Global Constraints

- Repo jest publiczne: bez sekretów, IP, e-maili i szczegółów infrastruktury.
- Klucz OpenAI istnieje tylko na VM. Skrypt poleceń uruchamia się w kontenerze workera i nie wypisuje klucza.
- Polski (`text_pl`) nie trafia do `/api/content` ani do części dziecięcej.
- Nigdy `docker compose down -v`, nigdy `-p`. Przed pushem `main`, tagiem, zmianami na VM i w Cloudflare:
  jedna linijka zapowiedzi.
- Commit kończy się `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Teksty w UI po polsku. Wszystko działa dotykiem (iPad): żadnej informacji tylko w `title`/hover.
- Testy serwera: `pnpm --filter @ek/server test`. Web: `pnpm --filter @ek/web test`. Do tego
  `pnpm -r typecheck`, `pnpm lint`, E2E `pnpm --filter @ek/web e2e`.

## Review Focus

1. Słówko z samym polskim nigdy nie dostaje zadań obrazka ani nagrania, zanim ma angielski. Dziecko nie
   zobaczy słówka bez angielskiego, nawet gdy admin wgra własne pliki i zatwierdzi.
2. Admin zmienia PL albo EN, gdy tłumaczenie trwa. Wynik starego tłumaczenia niczego nie nadpisuje.
3. Wklejenie z Excela lub Notatek: CRLF, puste linie, kolumny po tabulatorze, wiersz z samymi spacjami,
   więcej niż 100 wierszy.
4. „Zatwierdź wszystkie”, gdy między wyświetleniem a kliknięciem worker zmienił nagranie albo słówko straciło
   obrazek. Zatwierdzone są tylko słówka, które w chwili zapisu są kompletne i `needs_review`.
5. Polling rozdziału (co 3 s) w trakcie wpisywania do tabelki albo przy otwartym ⓘ/„Popraw”. Nic nie znika
   i nic się nie zwija.

---

### Task 1: Model danych i typy wspólne

**Files:**
- `apps/server/src/db/schema.ts`, nowa migracja `apps/server/drizzle/0002_*.sql` (przez `drizzle-kit generate`,
  plus ręcznie dopisany `CHECK`), `packages/shared/src/admin-api.ts`.
- `apps/server/src/admin/rules.ts`, `apps/server/src/visibility.ts`, `apps/server/src/admin/queries.ts`.
- Miejsca w `apps/web/src/admin/*`, których kompilacja pęknie na `text: string | null`; poprawka minimalna,
  `w.text ?? ""`.

**Interfaces:**
- Produces:
  - `words.text: string | null` i `words.textPl: string | null`; DB `CHECK (text IS NOT NULL OR text_pl IS NOT NULL)`.
  - `JobType = "find_images" | "generate_image" | "generate_audio" | "translate"`.
  - `AdminWord` dostaje `text: string | null` i `textPl: string | null`. `image` dostaje `source`.
  - `AdminCandidate` dostaje `source`, `license`, `author` i `sourceUrl`.
  - `WordRowInput = { pl?: string; en?: string }`, oba przycięte, 1–40 znaków, co najmniej jedno.
    `WordBatch = { rows: WordRowInput[] }`, 1–100 wierszy.
  - `WordCreate = { text?, textPl?, aiHint? }` (co najmniej jedno z `text`/`textPl`).
  - `WordUpdate` dostaje `textPl`.
  - `ChapterApprove = { wordIds: number[] }` (1–200). `ChapterApproveResult = { approved: number; chapter: AdminChapterDetail }`.
  - `isVisible` wymaga także `text !== null`. Publiczne zapytanie ma warunek `isNotNull(words.text)`.

- [ ] Testy (RED):
  - `schema.test.ts`: `insert word with neither text nor text_pl is rejected` oraz
    `insert word with only text_pl is accepted`.
  - `public-api.test.ts`: `an approved word without English text is never visible` (fixture z obrazkiem,
    nagraniem i `status: approved`, `text: null`), a także `content never contains text_pl`
    (słówko z `textPl: "kot"` → JSON bundla nie zawiera `"kot"`).
  - `admin-rules.test.ts`: `isVisible false without text`.
- [ ] Implementacja i migracja. `drizzle-kit generate`, a następnie dopisanie `CHECK` do wygenerowanego SQL.
  Fixture `makeChapter` przyjmuje `textPl` i `text: null`.
- [ ] Wszystkie suity, typecheck i lint zielone. Commit `feat: words get a Polish text; English may wait for translation`.

### Task 2: Zadanie `translate` w pipeline AI

**Files:**
- `apps/server/src/ai/provider.ts`, `openai-provider.ts`, `mock-provider.ts`, `handlers.ts`.
- Testy: `ai-handlers.test.ts`, `ai-openai.test.ts`, `ai-mock.test.ts`.

**Interfaces:**
- Consumes: Task 1 (`textPl`, `JobType.translate`).
- Produces:
  - `AiProvider.translate(input: { text: string; from: "pl" | "en" }, meter: Meter): Promise<string>`.
  - `export function meaningHint(w: { textPl: string | null; aiHint: string | null }): string | null` w `handlers.ts`.
    Przykłady: `"po polsku: nietoperz; zwierzę"`, `"po polsku: nietoperz"`, `"zwierzę"`, `null`. Używają go
    `findImages`, `generateImage` i `scoreImage`.
  - `export const TRANSLATION_MAX = 40`.

- [ ] Testy (RED) w `ai-handlers.test.ts`:
  - `translate PL→EN fills text and queues find_images and generate_audio`;
  - `translate EN→PL fills text_pl and queues nothing`;
  - `translate result is dropped when the admin changed text_pl meanwhile` (CAS: `text IS NULL AND text_pl = <stare>`);
  - `translate result is dropped when the admin typed English meanwhile`;
  - `translate rejects an empty, multi-line or over-40-character answer with AiError`;
  - `find_images, generate_image and generate_audio do nothing for a word without English text` (bez błędu);
  - `find_images passes the Polish word as meaning hint to scoreImage`.
- [ ] Testy (RED) w `ai-openai.test.ts`: `translate posts a chat completion with a JSON schema and charges tokens`.
  Sprawdza model `visionModel`, `response_format` json_schema `{translation: string}`, a w treści kierunek
  „Polish → British English” i zasadę „single word or short phrase, lowercase, no article”. Koszt jak w
  `chargeTokens`. Wynik jest przycięty, a `"The Cat"` daje `"the cat"` (lowercase, przedimek zostaje usunięty
  tylko w promptcie).
- [ ] Testy (RED) w `ai-mock.test.ts`: `mock translate is deterministic`.
  - Słownik `{kot:"cat", pies:"dog", jabłko:"apple", piórnik:"pencil case"}` w obie strony.
  - Poza słownikiem PL→EN daje `"<text>-en"`, a EN→PL `"<text>-pl"`.
- [ ] Implementacja. Kierunek w `runJob`: `text === null` znaczy PL→EN, `textPl === null` znaczy EN→PL.
  Gdy oba są ustawione, zadanie kończy się bez wywołania AI. Zapis warunkowy jednym `UPDATE … WHERE`.
  Po PL→EN `enqueue` `find_images` i `generate_audio` tylko wtedy, gdy UPDATE zmienił wiersz.
- [ ] Suita serwera, typecheck i lint. Commit `feat(ai): translate job (PL↔EN); pictures and audio wait for English`.

### Task 3: API panelu: lista naraz, PL w edycji, zatwierdzanie grupowe

**Files:** `apps/server/src/admin/words.ts`, `apps/server/src/admin/chapters.ts`, `apps/web/src/admin/api.ts`.
Testy: `admin-words.test.ts`, `admin-chapters.test.ts`, `apps/web/test/admin-api.test.ts`.

**Interfaces:**
- Consumes: Task 1 (schematy) i Task 2 (`translate`).
- Produces:
  - `POST /api/admin/chapters/:id/words/batch` (`WordBatch`) odpowiada 201 z `AdminChapterDetail`.
  - `POST /api/admin/chapters/:id/approve` (`ChapterApprove`) odpowiada 200 z `ChapterApproveResult`.
  - Funkcja `wordJobsFor(row: { text: string | null; textPl: string | null }): JobType[]` w `words.ts`
    jest wspólna dla create, batch i patch:
    - same PL → `["translate"]`;
    - same EN → `["find_images","generate_audio","translate"]`;
    - oba → `["find_images","generate_audio"]`.
  - Web: `api.addWords(chapterId, rows)` i `api.approveWords(chapterId, wordIds)`.

- [ ] Testy (RED) w `admin-words.test.ts`:
  - `batch adds rows in order at the end of the chapter, with jobs per row` (3 wiersze: PL, EN, oba;
    sprawdza `sortOrder`, `text`, `textPl` i typy zadań per wiersz);
  - `batch rejects an empty row, a 41-character word and 101 rows with 400 and adds nothing`;
  - `batch for a missing chapter is 404`;
  - `PATCH textPl alone keeps approval and queues nothing when English exists`;
  - `PATCH textPl on a word without English queues translate again`;
  - `PATCH text on a word that had only Polish queues find_images and generate_audio`;
  - `POST word with only textPl queues translate`.
- [ ] Testy (RED) w `admin-chapters.test.ts`:
  - `approve approves only complete needs_review words of this chapter and reports how many`. Zestaw:
    needs_review kompletne, pending, needs_review z innego rozdziału, needs_review z kolejkowanym
    `generate_audio`. Wynik: `approved: 1`.
  - `approve invalidates the content cache`.
- [ ] Implementacja:
  - batch: `db.transaction` (wstawienie wierszy i `enqueue` w tej samej transakcji), potem `refreshWordStatus`
    dla każdego słówka.
  - approve: jeden `UPDATE words SET status='approved' WHERE chapter_id = :id AND id IN (:ids)
    AND status='needs_review' AND text IS NOT NULL AND image_asset_id IS NOT NULL AND audio_asset_id IS NOT NULL
    AND NOT EXISTS (aktywny generate_audio)`, `RETURNING id`.
- [ ] Testy (RED → GREEN) w `apps/web/test/admin-api.test.ts`: `addWords and approveWords call the right endpoints`.
- [ ] Suity, typecheck i lint. Commit `feat(admin): add a list of words at once, Polish in edits, approve a group`.

### Task 4: Panel: widoczny powód publikacji i ikonka ⓘ

**Files:**
- `apps/web/src/admin/publish.ts` (nowy), `ChaptersPage.tsx`, `ChapterPage.tsx`.
- `apps/web/src/admin/InfoButton.tsx` (nowy), `admin.css`.
- Testy: `apps/web/test/admin-chapters.test.tsx`, nowy `apps/web/test/admin-info.test.tsx`.

**Interfaces:**
- Produces:
  - `publishBlocker(visibleCount: number): string | null`. Dla 0 → „Brakuje jeszcze 2 zatwierdzonych słówek
    (są 0 z 2).”, dla 1 → „Brakuje jeszcze 1 zatwierdzonego słówka (jest 1 z 2).”, dla ≥2 → `null`.
  - `<InfoButton label: string>{children}</InfoButton>` to przycisk ⓘ (`aria-label=label`,
    `aria-expanded`). Dotknięcie przełącza dymek (`role="dialog"`). Zamyka go dotknięcie poza dymkiem i Esc.
  - `<ImageInfo source license author sourceUrl score? reason? />` to treść dymka. Źródło nazwane po polsku
    (Openverse / Wikimedia / wygenerowany przez AI / wgrany / przykładowy), a link do źródła otwiera się
    w nowej karcie.

- [ ] Testy (RED):
  - `publishBlocker texts for 0, 1, 2`;
  - `the chapter list shows the publish blocker as text next to a disabled button`;
  - `InfoButton opens on click, closes on Escape and on an outside click`;
  - `ImageInfo names the source in Polish and links to it`.
- [ ] Implementacja. Usunąć `title=` z przycisków publikacji i zastąpić je tekstem `publishBlocker`.
- [ ] Web test, typecheck i lint. Commit `feat(admin): visible reason why a chapter cannot be published; ⓘ info bubble`.

### Task 5: Tabelka nowych słówek

**Files:** `apps/web/src/admin/word-table.ts` (czysta logika), `apps/web/src/admin/WordTable.tsx`,
`ChapterPage.tsx` (zamiast formularza „Nowe słówko”), `admin.css`. Testy: `apps/web/test/word-table.test.ts`,
`apps/web/test/admin-word-table.test.tsx`.

**Interfaces:**
- Consumes: `api.addWords` (Task 3).
- Produces:
  - `type TableRow = { pl: string; en: string }`.
  - `pasteRows(rows: TableRow[], at: number, column: "pl" | "en", text: string): TableRow[]`.
    Dzieli tekst na linie (`\r\n` i `\n`) i pomija końcową pustą linię. Linia z tabulatorem wypełnia obie
    kolumny od `column` w prawo, a linia bez tabulatora tylko `column`. Wypełnia wiersze od `at` i
    w razie potrzeby dodaje nowe.
  - `filledRows(rows): WordRowInput[]` przycina wartości, pomija wiersze puste po przycięciu i zamienia
    pustą kolumnę na brak pola.
  - `<WordTable api chapterId startOpen: boolean onSaved: () => void />`. Stan tabelki jest w komponencie,
    więc odświeżenie rozdziału go nie dotyka.

- [ ] Testy (RED) w `word-table.test.ts`:
  - `pasteRows splits lines, ignores a trailing newline and handles CRLF`;
  - `pasteRows with tabs fills both columns`;
  - `pasteRows into the second row keeps the first`;
  - `filledRows trims and drops blank rows`.
- [ ] Testy (RED) w `admin-word-table.test.tsx`:
  - `starts with 5 empty rows; Enter in the last row adds one and focuses it`;
  - `save sends only filled rows, clears the table and calls onSaved`;
  - `save button counts filled rows and is disabled at 0`;
  - `more than 100 rows shows a message and does not send`;
  - `a server error keeps the rows`;
  - `typed rows survive a chapter refresh` (rerender rodzica z nowym `chapter`);
  - `collapsed to "+ Dodaj słówka" when startOpen is false`.
- [ ] Implementacja. Usunąć stary formularz „Nowe słówko” z `ChapterPage`. W `ChapterPage`
  `startOpen = chapter.words.length === 0`.
- [ ] Web test, typecheck i lint. Commit `feat(admin): a table for new words (Polish or English), saved as one list`.

### Task 6: Zwarta lista słówek i szczegóły pod „Popraw”

**Files:** `apps/web/src/admin/WordRow.tsx` (zwarta linijka), `apps/web/src/admin/WordDetails.tsx` (nowy:
dotychczasowa zawartość `details` i edycji), `ChapterPage.tsx` (grupy), `admin.css`. Testy:
`apps/web/test/admin-chapter.test.tsx`, `apps/web/test/admin-ai.test.tsx` (dostosowanie).

**Interfaces:**
- Consumes: `InfoButton`/`ImageInfo` (Task 4), `AdminWord.textPl` (Task 1).
- Produces:
  - `<WordRow word expanded onToggle … />`: miniatura, `en · pl` (brak EN → „tłumaczę…” albo „bez
    angielskiego”), status, ▶, ⓘ i ⋯ (menu: okładka, wyżej, niżej, usuń). Linijka jest przyciskiem
    rozwijającym.
  - `<WordDetails word … />`:
    - edycja EN, PL i podpowiedzi;
    - kandydaci, każdy z ⓘ i oceną widoczną jako tekst;
    - szukaj, generuj, wymowa;
    - wgrywanie obrazka i nagrania; pola licencji są w `<details>` „Licencja (opcjonalnie)”.
  - `ChapterPage` trzyma `expandedId: number | null`, więc naraz rozwinięte jest jedno słówko.
  - Grupy: „W toku i błędy (n)” (`<details open>` gdy n>0) oraz „Zatwierdzone (n)” (`<details>`
    domyślnie zamknięte, stan w `useState`, nie w atrybucie z danych, żeby polling go nie zwijał).
    Słówka `needs_review` są w siatce z Task 7.

- [ ] Testy (RED):
  - `a word is one line; tapping it expands details; tapping another collapses the first`;
  - `approved words are collapsed in a group with a count`;
  - `licence fields are hidden until "Licencja (opcjonalnie)" is opened`;
  - `the ⋯ menu holds cover, move and delete; delete still asks for confirmation`;
  - `editing Polish only sends textPl and does not ask about losing approval`;
  - `a word without English shows "tłumaczę…" while translate runs`;
  - `expanded details and open groups survive a refresh`.
- [ ] Dostosować istniejące testy panelu do nowej struktury (te same zachowania, nowe selektory).
- [ ] Web test, typecheck i lint. Commit `feat(admin): compact word list; details, licence and tools fold away`.

### Task 7: Siatka „Do sprawdzenia” i zatwierdzanie wszystkich

**Files:** `apps/web/src/admin/ReviewGrid.tsx` (nowy), `ChapterPage.tsx`, `admin.css`. Test:
`apps/web/test/admin-review.test.tsx`.

**Interfaces:**
- Consumes: `api.approveWords` (Task 3), `WordDetails` (Task 6), `publishBlocker` (Task 4).
- Produces:
  - `<ReviewGrid words={needs_review} … />`. Karta: obrazek, EN duże, PL małe, ▶, ⓘ i „Popraw”, które
    rozwija `WordDetails` pod siatką.
  - „Zatwierdź wszystkie (n)” wysyła id kart. Po odpowiedzi pokazuje komunikat „Zatwierdzono n słówek”, a gdy
    `approved < n`, dodaje „k pominięto, bo się zmieniły”.
  - Gdy po zatwierdzeniu rozdział jest szkicem albo ukryty i `publishBlocker` zwraca `null`, przy siatce
    pojawia się „Opublikuj rozdział”.

- [ ] Testy (RED):
  - `review grid lists only needs_review words with English, Polish and a play button`;
  - `approve all sends the ids of the cards and shows how many were approved`;
  - `skipped words are reported`;
  - `Popraw opens the details of that word`;
  - `after approving, a draft chapter with 2 visible words offers Opublikuj rozdział`.
- [ ] Web test, typecheck i lint. Commit `feat(admin): review grid with approve all`.

### Task 7b: Ekran startowy: naklejki i stopka

**Files:** `apps/web/src/screens/StartScreen.tsx`, `apps/web/src/screens/start-stickers.ts` (nowy, czysta
logika), `apps/web/src/assets/stickers/*.svg` (kopie 6 plików OpenMoji z `apps/server/seed-assets`),
`apps/web/src/screens/CreditsScreen.tsx` (albo odpowiednik), `apps/web/src/ui/theme.css`. Testy:
`apps/web/test/screens.test.tsx`, nowy `apps/web/test/start-stickers.test.ts`.

**Interfaces:**
- Produces:
  - `startStickers(covers: string[], builtIn: string[], max = 6): string[]`. Najpierw okładki bez duplikatów,
    potem wbudowane, razem co najwyżej `max`.
  - `OPENMOJI_CREDIT` to stały wpis autorów (OpenMoji, CC BY-SA 4.0, link).

- [ ] Testy (RED):
  - `startStickers puts covers first, fills with built-in, caps at 6, no duplicates`;
  - `start screen shows 6 decorative stickers hidden from screen readers when there is no content`;
  - `start screen footer links to https://r4vk.org in a new tab`;
  - `credits always include OpenMoji`.
- [ ] Implementacja i CSS:
  - naklejki w dwóch kolumnach po bokach przycisku;
  - przy wąskim ekranie (`max-width: 600px`) zostają 2 naklejki;
  - jednorazowe „wskoczenie” przy wejściu, wyłączone przy `prefers-reduced-motion`;
  - stopka blada, mała, na dole, poza siatką przycisków w rogach.
- [ ] Zrzut ekranu przed i po (podgląd dev), web test, typecheck i lint. Commit
  `feat(web): livelier start screen with stickers; footer link to r4vk.org`.

### Task 8: E2E i porządki

**Files:** `apps/web/e2e/admin-flow.spec.ts`, `apps/web/e2e/admin-ai.spec.ts`, seed (tylko jeśli E2E go
potrzebuje), `README.md` (sekcja panelu, dwa zdania).

- [ ] Scenariusz E2E na mock-providerze:
  1. Nowy rozdział, a w tabelce `kot`, `pies` (PL) i `apple` (EN). Zapis.
  2. Czekanie na trzy karty w „Do sprawdzenia” z `cat · kot`, `dog · pies`, `apple · <apple-pl>`.
  3. „Zatwierdź wszystkie”, potem „Opublikuj rozdział”.
  4. Strona dziecka pokazuje rozdział. Polskie słowa nie występują w treści strony dziecka.
- [ ] Dostosować pozostałe scenariusze panelu do nowej struktury.
- [ ] `pnpm --filter @ek/web e2e`. Commit `test(e2e): admin adds words by table, approves all, publishes`.

### Task 9: Polecenia głosowe z OpenAI

**Files:** `apps/web/scripts/make-prompts.mjs` (nowy, zamiast `make-prompts.sh`),
`apps/web/src/assets/prompts/*.mp3`.

- [ ] Skrypt Node bez zależności:
  - czyta klucz z pliku `OPENAI_API_KEY_FILE` (domyślnie `/run/secrets/openai_api_key`);
  - pisze do katalogu z argumentu;
  - zawiera te same 11 tekstów co dotąd;
  - używa `gpt-4o-mini-tts`, głosu `coral` i instrukcji z próbki zaakceptowanej przez właściciela;
  - sprawdza, że odpowiedź to MP3 (nagłówek `ID3` albo ramka `0xFFE`);
  - nie wypisuje klucza.
- [ ] Zapowiedź, potem na VM: skrypt w kontenerze workera, `docker compose cp` na hosta i `scp` tutaj.
  Pliki trafiają do `src/assets/prompts/`, nazwy bez zmian.
- [ ] Odsłuch 2–3 plików i sprawdzenie, że wszystkie 11 są niepuste. `pnpm --filter @ek/web test` (testy
  `prompts`/`player` przechodzą bez zmian). Commit
  `feat(web): Polish voice prompts recorded with OpenAI (coral) instead of espeak`.

### Task 10: Wydanie v0.2.0 i wdrożenie

**Files:** `apps/*/package.json` i `packages/shared/package.json` (wersja 0.2.0), `deploy/docker-compose.prod.yml`
(pin `v0.2.0`), `deploy/RUNBOOK.md` (sekcja „Uzupełnienie tłumaczeń” z poleceniem SQL).

- [ ] Wszystkie suity, typecheck, lint i E2E zielone. Commit `chore: v0.2.0`.
- [ ] Przegląd końcowy (Task 11) i poprawki, zanim cokolwiek pójdzie na produkcję.
- [ ] Zapowiedź, potem merge do `main`, push, tag `v0.2.0` i czekanie na zielony job `image` w CI.
- [ ] Zapowiedź, potem na VM:
  - podmiana pinu i `docker compose up -d`;
  - `/healthz` pokazuje `version: 0.2.0`;
  - log workera bez błędów.
- [ ] Za zgodą właściciela: SQL kolejkujący `translate` dla słówek bez `text_pl`. Potem sprawdzenie, że
  „skateboard” ma polski.

### Task 11: Przegląd końcowy

Recenzent na najmocniejszym modelu dostaje pakiet przeglądu (`review-package`), ten plan, spec i Review Focus.
Potem jedna runda poprawek RED→GREEN.
