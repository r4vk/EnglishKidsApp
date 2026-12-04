# M1 Fundament — plan implementacji

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Działający szkielet: serwer z bazą, publicznym API dla części dziecięcej, mediami i seedem dwóch rozdziałów, uruchamiany `docker compose up`, z CI budującym obraz multi-arch.

**Architecture:** Monorepo pnpm z trzema pakietami: `packages/shared` (typy i schematy Zod wspólne dla serwera i przeglądarki), `apps/server` (Hono na Node, Drizzle + PostgreSQL, serwuje API, media i zbudowaną SPA), `apps/web` (React + Vite; w M1 tylko zaślepka listująca rozdziały). Jeden obraz Dockera; migracje uruchamiane przy starcie serwera.

**Tech Stack:** Node 26 LTS, pnpm 12, TypeScript 7, Hono 4, Drizzle ORM 0.45 + drizzle-kit, `postgres` (postgres.js), Zod 4, Vitest 5, Vite 8, React 19, Biome 2, PostgreSQL 16, Docker buildx, GitHub Actions.

**Spec:** [docs/superpowers/specs/2026-12-04-englishkidsapp-design.md](../specs/2026-12-04-englishkidsapp-design.md) · Etapy: [roadmap](2026-12-04-roadmap.md)

## Global Constraints

- Prefiks wszystkich zmiennych środowiskowych: `EK_`. `EK_APP_ENV ∈ {dev, prod}`, domyślnie `dev`; kod nigdy nie zgaduje środowiska po hostname ani po trybie debug.
- W `prod` aplikacja **odmawia startu** przy wartościach deweloperskich lub brakach konfiguracji (Task 2).
- `GET /healthz` zwraca `{"env","version","build_sha","db"}`.
- Obraz: `ghcr.io/r4vk/englishkidsapp`, platformy `linux/amd64,linux/arm64`. Push na `main` → `:edge`, `:sha-<sha>`; tag `vX.Y.Z` → `:vX.Y.Z`, `:sha-<sha>`, `:latest`.
- Bazowy obraz: `node:26-alpine`; `engines.node: ">=26"`.
- Repo publiczne: żadnych sekretów, IP ani nazw hostów infrastruktury poza `english.r4vk.org`. Tylko pliki `*.example`.
- Media: nazwa pliku = `sha256(treść)` (hex, 64 znaki) + rozszerzenie; `Cache-Control: public, max-age=31536000, immutable`.
- Publiczne API JSON: `Cache-Control: public, max-age=60`.
- Słówko widoczne publicznie ⇔ `status = 'approved'` **i** ma `image_asset_id` **i** `audio_asset_id`. Rozdział widoczny ⇔ `status = 'published'` **i** ≥ 2 widoczne słówka.
- Seed zawiera tylko media na wolnych licencjach z zapisanym autorem i licencją.
- Teksty w kodzie i komunikaty commitów po polsku lub angielsku — konsekwentnie angielski w kodzie, polski w dokumentacji.

## Review Focus

1. Rozdział `published` z jednym zatwierdzonym słówkiem → **nie** pojawia się w `GET /api/chapters` i zwraca 404 na `/words` (Task 5, test `hides chapter with fewer than 2 visible words`).
2. Słówko `approved` bez obrazka lub bez nagrania → pominięte w API i w liczniku (Task 5, test `skips approved word missing an asset`).
3. Ścieżka mediów z `..`, `/`, `%2e%2e` albo nieistniejący plik → 404, nigdy plik spoza `EK_MEDIA_DIR` (Task 5, test `rejects traversal`).
4. Baza niedostępna → `/healthz` zwraca 503 z `db: "error"`, serwer nie pada (Task 4, test `reports db error`).
5. Słówka ze spacją, apostrofem i myślnikiem (`ice cream`, `o'clock`, `T-shirt`) przechodzą bez zmian przez bazę i API (Task 5, test `preserves word text`).

---

## Struktura plików

```
package.json                     workspace root: skrypty lint/typecheck/test/build
pnpm-workspace.yaml
tsconfig.base.json
biome.json
.env.example
Dockerfile
docker-compose.yml               dev: postgres + app (+ seed)
.github/workflows/ci.yml
packages/shared/
  package.json, tsconfig.json
  src/index.ts                   re-eksport
  src/public-api.ts              Zod: PublicChapter, PublicWord, ChapterWordsResponse, Credit, Health
  test/public-api.test.ts
apps/server/
  package.json, tsconfig.json, vitest.config.ts, drizzle.config.ts
  drizzle/                       migracje generowane przez drizzle-kit (commitowane)
  src/config.ts                  loadConfig(env) + fail-fast
  src/db/schema.ts               tabele i enumy
  src/db/client.ts               createDb(url)
  src/db/migrate.ts              runMigrations(db)
  src/visibility.ts              zapytania o widoczne rozdziały/słówka
  src/routes/health.ts
  src/routes/public.ts
  src/routes/media.ts
  src/routes/spa.ts              statyczne pliki SPA + fallback na index.html
  src/app.ts                     createApp(deps)
  src/main.ts                    start: config → db → migracje → serve
  src/seed/seed.ts               seed(db, mediaDir) — idempotentny
  src/seed/cli.ts                `pnpm --filter server seed`
  src/seed/assets/               pliki seed + manifest.json (licencje)
  scripts/make-seed-audio.sh     generuje MP3 seedu (espeak-ng + ffmpeg w kontenerze)
  test/helpers/db.ts             testowa baza: świeży schemat na plik testów
  test/*.test.ts
apps/web/
  package.json, tsconfig.json, vite.config.ts, index.html
  src/main.tsx, src/App.tsx      zaślepka: lista rozdziałów z /api/chapters
```

---

### Task 1: Monorepo i pakiet `shared`

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `biome.json`, `packages/shared/{package.json,tsconfig.json,src/index.ts,src/public-api.ts}`
- Test: `packages/shared/test/public-api.test.ts`

**Interfaces:**
- Produces (`@ek/shared`):
  ```ts
  export const PublicChapter: z.ZodObject  // { id: number; number: number; title: string; coverImageUrl: string | null; wordCount: number }
  export const PublicWord: z.ZodObject     // { id: number; text: string; imageUrl: string; audioUrl: string }
  export const ChapterWordsResponse        // { words: PublicWord[]; extras: PublicWord[] }
  export const Credit                      // { imageUrl: string; author: string | null; license: string; sourceUrl: string | null; attributionText: string | null }
  export const Health                      // { env: "dev" | "prod"; version: string; build_sha: string; db: "ok" | "error" }
  export type PublicChapter = z.infer<typeof PublicChapter>  // itd. dla każdego
  ```
- Root scripts: `lint` (`biome check .`), `typecheck` (`pnpm -r typecheck`), `test` (`pnpm -r test`), `build` (`pnpm -r build`).

- [ ] **Step 1: Szkielet workspace** — `pnpm-workspace.yaml` z `apps/*`, `packages/*`; `tsconfig.base.json` (`strict`, `module: nodenext`, `target: es2024`, `verbatimModuleSyntax`); Biome z domyślnymi regułami, wcięcia 2 spacje. `pnpm install` przechodzi.
- [ ] **Step 2: Test, który nie przechodzi**

```ts
import { describe, expect, it } from "vitest";
import { PublicWord, ChapterWordsResponse } from "../src/index.js";

describe("public api schemas", () => {
  it("accepts a valid word", () => {
    expect(PublicWord.parse({ id: 1, text: "ice cream", imageUrl: "/media/a.webp", audioUrl: "/media/b.mp3" }).text).toBe("ice cream");
  });
  it("rejects a word without audio", () => {
    expect(() => PublicWord.parse({ id: 1, text: "cat", imageUrl: "/media/a.webp" })).toThrow();
  });
  it("defaults extras to an empty list", () => {
    expect(ChapterWordsResponse.parse({ words: [] }).extras).toEqual([]);
  });
});
```

- [ ] **Step 3:** `pnpm --filter @ek/shared test` → FAIL (moduł nie istnieje).
- [ ] **Step 4:** Zaimplementuj schematy z bloku Interfaces w `src/public-api.ts`; `extras` z `.default([])`.
- [ ] **Step 5:** `pnpm --filter @ek/shared test` → PASS; `pnpm lint && pnpm typecheck` → bez błędów.
- [ ] **Step 6: Commit** — `git commit -m "chore: monorepo pnpm i wspólne schematy publicznego API"`

---

### Task 2: Konfiguracja z fail-fast

**Files:**
- Create: `apps/server/{package.json,tsconfig.json,vitest.config.ts}`, `apps/server/src/config.ts`, `.env.example`
- Test: `apps/server/test/config.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type AppEnv = "dev" | "prod";
  export interface Config {
    appEnv: AppEnv; port: number; databaseUrl: string; mediaDir: string; webDir: string;
    version: string; buildSha: string;
    adminEmails: string[]; cfAccessTeamDomain: string | null; cfAccessAud: string | null;
    aiProvider: "mock" | "openai"; openaiApiKey: string | null; monthlyBudgetUsd: number;
  }
  export class ConfigError extends Error { problems: string[] }
  export function loadConfig(env: Record<string, string | undefined>): Config
  ```
- Zmienne i domyślne: `EK_APP_ENV=dev`, `EK_PORT=3000`, `EK_DATABASE_URL=postgres://ek:dev@localhost:5432/englishkids`, `EK_MEDIA_DIR=./media`, `EK_WEB_DIR=../web/dist`, `EK_VERSION` (domyślnie `version` z `apps/server/package.json`), `EK_BUILD_SHA=dev`, `EK_ADMIN_EMAILS` (lista po przecinku), `EK_CF_ACCESS_TEAM_DOMAIN`, `EK_CF_ACCESS_AUD`, `EK_AI_PROVIDER=mock`, `EK_OPENAI_API_KEY`, `EK_MONTHLY_BUDGET_USD=5`.

- [ ] **Step 1: Testy, które nie przechodzą**

```ts
const prodOk = {
  EK_APP_ENV: "prod", EK_DATABASE_URL: "postgres://englishkids:s3cret@db:5432/englishkids_prod",
  EK_ADMIN_EMAILS: "admin@example.com", EK_CF_ACCESS_TEAM_DOMAIN: "team.cloudflareaccess.com",
  EK_CF_ACCESS_AUD: "aud123", EK_AI_PROVIDER: "openai", EK_OPENAI_API_KEY: "sk-test", EK_BUILD_SHA: "abc1234",
};
it("uses dev defaults", () => {
  const c = loadConfig({});
  expect(c).toMatchObject({ appEnv: "dev", port: 3000, aiProvider: "mock", monthlyBudgetUsd: 5 });
});
it("accepts a complete prod config", () => {
  expect(loadConfig(prodOk).adminEmails).toEqual(["admin@example.com"]);
});
it.each([
  ["dev database password", { EK_DATABASE_URL: "postgres://ek:dev@db:5432/x" }, "EK_DATABASE_URL"],
  ["no admin emails", { EK_ADMIN_EMAILS: "" }, "EK_ADMIN_EMAILS"],
  ["no access aud", { EK_CF_ACCESS_AUD: undefined }, "EK_CF_ACCESS_AUD"],
  ["mock ai", { EK_AI_PROVIDER: "mock" }, "EK_AI_PROVIDER"],
  ["openai without key", { EK_OPENAI_API_KEY: undefined }, "EK_OPENAI_API_KEY"],
  ["dev build sha", { EK_BUILD_SHA: "dev" }, "EK_BUILD_SHA"],
])("refuses prod with %s", (_n, override, problem) => {
  expect(() => loadConfig({ ...prodOk, ...override })).toThrowError(expect.objectContaining({ problems: expect.arrayContaining([expect.stringContaining(problem)]) }));
});
it("rejects unknown app env", () => {
  expect(() => loadConfig({ EK_APP_ENV: "staging" })).toThrow(ConfigError);
});
```

- [ ] **Step 2:** `pnpm --filter server test config` → FAIL.
- [ ] **Step 3:** Zaimplementuj `loadConfig` (Zod do parsowania; reguły prod zbierają **wszystkie** problemy do `ConfigError.problems`, każdy zaczyna się nazwą zmiennej). Hasło deweloperskie = hasło `dev` w URL. `.env.example` z wszystkimi zmiennymi i komentarzem PL.
- [ ] **Step 4:** testy → PASS.
- [ ] **Step 5: Commit** — `feat(server): konfiguracja EK_* z fail-fast dla prod`

---

### Task 3: Schemat bazy, migracje, testowa baza

**Files:**
- Create: `apps/server/src/db/{schema.ts,client.ts,migrate.ts}`, `apps/server/drizzle.config.ts`, `apps/server/drizzle/*` (wygenerowane), `apps/server/test/helpers/db.ts`, `docker-compose.yml` (na razie tylko serwis `postgres`)
- Test: `apps/server/test/schema.test.ts`

**Interfaces:**
- Produces (`schema.ts`, nazwy tabel/kolumn w snake_case w bazie):
  ```
  enum chapter_status: draft | published | hidden
  enum word_status:    pending | processing | needs_review | approved | failed
  enum asset_kind:     image | audio
  enum asset_source:   openverse | wikimedia | generated | upload | tts | seed
  enum job_status:     queued | running | done | failed

  chapters   id serial pk, number int not null unique, title text not null, sort_order int not null default 0,
             status chapter_status not null default 'draft', cover_word_id int null, created_at, updated_at (timestamptz default now())
  assets     id serial pk, kind, source, file_name text not null unique, mime text not null, width int, height int,
             license text, author text, source_url text, attribution_text text, created_at
  words      id serial pk, chapter_id int not null → chapters on delete cascade, text text not null, ai_hint text,
             status word_status not null default 'pending', image_asset_id → assets, audio_asset_id → assets,
             sort_order int not null default 0, created_at, updated_at
  candidates id serial pk, word_id → words cascade, asset_id → assets, score real not null, reason text, rank int not null
  jobs       id serial pk, type text not null, word_id → words cascade null, status job_status default 'queued',
             attempts int default 0, run_after timestamptz default now(), error text, cost_usd numeric(10,4) default 0,
             created_at, updated_at
  ```
  Eksportowane tabele Drizzle: `chapters`, `words`, `assets`, `candidates`, `jobs`.
- `export type Db = PostgresJsDatabase<typeof schema>; export function createDb(url: string): { db: Db; close(): Promise<void> }`
- `export async function runMigrations(db: Db): Promise<void>` — `migrate()` z drizzle, folder `drizzle/` rozwiązywany względem pliku (działa z `src` i z `dist`).
- Test helper: `export async function useTestDb(): Promise<{ db: Db; close(): Promise<void> }>` — łączy się z `EK_TEST_DATABASE_URL` (domyślnie `postgres://ek:dev@localhost:5432/englishkids_test`), tworzy schemat `t_<losowy>`, ustawia `search_path`, uruchamia migracje; `close()` usuwa schemat.

- [ ] **Step 1:** `docker-compose.yml` z serwisem `postgres` (`postgres:16-alpine`, user `ek`, hasło `dev`, baza `englishkids`, skrypt init tworzący też `englishkids_test`, port `5432:5432`, healthcheck `pg_isready`). `docker compose up -d postgres` → healthy.
- [ ] **Step 2: Test, który nie przechodzi**

```ts
it("stores a chapter with words and defaults", async () => {
  const [ch] = await db.insert(chapters).values({ number: 1, title: "Animals" }).returning();
  expect(ch.status).toBe("draft");
  const [w] = await db.insert(words).values({ chapterId: ch.id, text: "o'clock" }).returning();
  expect(w).toMatchObject({ status: "pending", text: "o'clock", imageAssetId: null });
});
it("cascades word deletion with chapter", async () => { /* insert ch + word, delete ch, expect words count 0 */ });
it("enforces unique chapter number", async () => {
  await db.insert(chapters).values({ number: 2, title: "A" });
  await expect(db.insert(chapters).values({ number: 2, title: "B" })).rejects.toThrow();
});
```

- [ ] **Step 3:** testy → FAIL.
- [ ] **Step 4:** Zaimplementuj schemat; `pnpm --filter server drizzle-kit generate` → migracja `0000_*.sql` w `drizzle/`; helper i `runMigrations`.
- [ ] **Step 5:** testy → PASS.
- [ ] **Step 6: Commit** — `feat(server): schemat bazy i migracje`

---

### Task 4: Aplikacja Hono i `/healthz`

**Files:**
- Create: `apps/server/src/app.ts`, `apps/server/src/routes/health.ts`, `apps/server/src/main.ts`
- Test: `apps/server/test/health.test.ts`

**Interfaces:**
- Consumes: `Config`, `Db`.
- Produces:
  ```ts
  export interface AppDeps { config: Config; db: Db; pingDb?: () => Promise<void> }  // pingDb domyślnie: SELECT 1
  export function createApp(deps: AppDeps): Hono
  ```
  `main.ts`: `loadConfig(process.env)` (przy `ConfigError` wypisuje wszystkie problemy i kończy z kodem 1) → `createDb` → `runMigrations` → `serve` z `@hono/node-server` na `config.port`; obsługa SIGTERM (zamknięcie serwera i puli).
- Nieznane `/api/*` → 404 `{"error":"not_found"}`. Każda odpowiedź w `dev` ma nagłówek `X-App-Env: dev`.

- [ ] **Step 1: Testy, które nie przechodzą**

```ts
it("reports healthy", async () => {
  const res = await createApp({ config: loadConfig({ EK_BUILD_SHA: "abc" }), db }).request("/healthz");
  expect(res.status).toBe(200);
  expect(Health.parse(await res.json())).toMatchObject({ env: "dev", build_sha: "abc", db: "ok" });
  expect(res.headers.get("x-app-env")).toBe("dev");
});
it("reports db error", async () => {
  const app = createApp({ config: loadConfig({}), db, pingDb: async () => { throw new Error("down"); } });
  const res = await app.request("/healthz");
  expect(res.status).toBe(503);
  expect((await res.json()).db).toBe("error");
});
it("returns json 404 for unknown api route", async () => {
  const res = await createApp({ config: loadConfig({}), db }).request("/api/nope");
  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({ error: "not_found" });
});
```

- [ ] **Step 2:** → FAIL. **Step 3:** zaimplementuj. **Step 4:** → PASS.
- [ ] **Step 5:** `EK_BUILD_SHA=dev pnpm --filter server dev` (tsx watch) + `curl localhost:3000/healthz` → `{"env":"dev",...,"db":"ok"}`.
- [ ] **Step 6: Commit** — `feat(server): aplikacja Hono i /healthz`

---

### Task 5: Publiczne API i media

**Files:**
- Create: `apps/server/src/visibility.ts`, `apps/server/src/routes/public.ts`, `apps/server/src/routes/media.ts`
- Modify: `apps/server/src/app.ts` (podpięcie tras)
- Test: `apps/server/test/public-api.test.ts`, `apps/server/test/media.test.ts`, `apps/server/test/helpers/fixtures.ts`

**Interfaces:**
- Consumes: schematy z `@ek/shared`, tabele z Task 3.
- Produces:
  ```ts
  // visibility.ts
  export async function listVisibleChapters(db: Db): Promise<PublicChapter[]>       // sort: sort_order, number
  export async function getVisibleChapterWords(db: Db, chapterId: number): Promise<ChapterWordsResponse | null>  // null = 404
  export async function listCredits(db: Db): Promise<Credit[]>
  export const mediaUrl = (fileName: string) => `/media/${fileName}`
  // fixtures.ts (testy)
  export async function makeChapter(db, opts: { number: number; status?: ...; words?: Array<{ text: string; approved?: boolean; image?: boolean; audio?: boolean }> })
  ```
- Trasy: `GET /api/chapters` → `PublicChapter[]`; `GET /api/chapters/:id/words` → `ChapterWordsResponse` lub 404; `GET /api/credits` → `Credit[]`; `GET /media/:file` → plik z `config.mediaDir`.
- Reguły (ze spec): widoczność jak w Global Constraints. `coverImageUrl` = obrazek `cover_word_id`, jeśli to słówko widoczne, inaczej pierwszego widocznego słówka wg `sort_order, id`. `words` w kolejności `sort_order, id` (tasowanie robi przeglądarka). `extras` = do 6 widocznych słówek z **innych** widocznych rozdziałów, wg `id` rosnąco (deterministycznie, żeby odpowiedź dało się cache'ować). `credits` = obrazki z licencją (`license is not null`) używane przez widoczne słówka, bez duplikatów.
- Media: nazwa musi pasować do `^[a-f0-9]{64}\.(webp|png|svg|jpg|mp3|ogg)$`, inaczej 404; `Content-Type` z rozszerzenia; SVG z nagłówkiem `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'`.

- [ ] **Step 1: Testy, które nie przechodzą** (każdy na świeżej bazie z `useTestDb`)

```ts
it("lists only published chapters with at least 2 visible words", async () => {
  await makeChapter(db, { number: 1, status: "published", words: [{ text: "cat" }, { text: "dog" }] });
  await makeChapter(db, { number: 2, status: "draft", words: [{ text: "a" }, { text: "b" }] });
  await makeChapter(db, { number: 3, status: "hidden", words: [{ text: "c" }, { text: "d" }] });
  const body = await (await app.request("/api/chapters")).json();
  expect(body.map((c: PublicChapter) => c.number)).toEqual([1]);
  expect(body[0]).toMatchObject({ title: expect.any(String), wordCount: 2, coverImageUrl: expect.stringMatching(/^\/media\//) });
});
it("hides chapter with fewer than 2 visible words", async () => {
  const ch = await makeChapter(db, { number: 1, status: "published", words: [{ text: "cat" }, { text: "dog", approved: false }] });
  expect(await (await app.request("/api/chapters")).json()).toEqual([]);
  expect((await app.request(`/api/chapters/${ch.id}/words`)).status).toBe(404);
});
it("skips approved word missing an asset", async () => {
  const ch = await makeChapter(db, { number: 1, status: "published", words: [{ text: "cat" }, { text: "dog" }, { text: "fox", audio: false }] });
  const body = await (await app.request(`/api/chapters/${ch.id}/words`)).json();
  expect(body.words.map((w: PublicWord) => w.text)).toEqual(["cat", "dog"]);
});
it("returns 404 for draft chapter words", async () => { /* status draft → 404 */ });
it("returns extras from other visible chapters only", async () => {
  const a = await makeChapter(db, { number: 1, status: "published", words: [{ text: "cat" }, { text: "dog" }] });
  await makeChapter(db, { number: 2, status: "published", words: [{ text: "apple" }, { text: "pear" }] });
  await makeChapter(db, { number: 3, status: "draft", words: [{ text: "x" }, { text: "y" }] });
  const body = await (await app.request(`/api/chapters/${a.id}/words`)).json();
  expect(body.extras.map((w: PublicWord) => w.text).sort()).toEqual(["apple", "pear"]);
});
it("preserves word text", async () => { /* "ice cream", "o'clock", "T-shirt" round-trip przez /words */ });
it("sets public cache header", async () => {
  expect((await app.request("/api/chapters")).headers.get("cache-control")).toBe("public, max-age=60");
});
it("lists credits without duplicates", async () => { /* dwa słówka z tym samym assetem → 1 wpis */ });
```

```ts
// media.test.ts — mediaDir = katalog tymczasowy z plikiem <64 hex>.mp3
it("serves a media file with immutable cache", async () => {
  const res = await app.request(`/media/${name}`);
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toBe("audio/mpeg");
  expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
});
it.each(["../package.json", "..%2Fpackage.json", "%2e%2e%2fpackage.json", "abc.mp3", `${"a".repeat(64)}.exe`, `${"a".repeat(64)}.mp3`])(
  "rejects traversal or unknown file %s", async (p) => {
  expect((await app.request(`/media/${p}`)).status).toBe(404);
});
```

- [ ] **Step 2:** → FAIL. **Step 3:** zaimplementuj `visibility.ts` i trasy. **Step 4:** → PASS.
- [ ] **Step 5: Commit** — `feat(server): publiczne API rozdziałów, słówek, autorów i serwowanie mediów`

---

### Task 6: Seed — dwa rozdziały na wolnych licencjach

**Files:**
- Create: `apps/server/src/seed/{seed.ts,cli.ts}`, `apps/server/src/seed/assets/manifest.json` + pliki, `apps/server/scripts/make-seed-audio.sh`
- Test: `apps/server/test/seed.test.ts`

**Interfaces:**
- Produces: `export async function seed(db: Db, mediaDir: string): Promise<{ chapters: number; words: number }>`; skrypt `pnpm --filter server seed`.
- Treść seedu: rozdział 1 „Animals”: `cat` (OpenMoji 1F408), `dog` (1F415), `fish` (1F41F), `bird` (1F426); rozdział 2 „Fruit”: `apple` (1F34E), `banana` (1F34C), `orange` (1F34A). Oba `published`, słówka `approved`.
- Obrazki: SVG z repozytorium OpenMoji (`color/svg/<KOD>.svg`), licencja `CC BY-SA 4.0`, autor `OpenMoji`, `source_url` = adres pliku w repo OpenMoji, `attribution_text` = `OpenMoji – the open-source emoji and icon project. License: CC BY-SA 4.0`.
- Wymowa: `make-seed-audio.sh` uruchamia `docker run --rm` z `alpine` + `espeak-ng` + `ffmpeg` i generuje `<słowo>.mp3` (głos `en-gb`); źródło `seed`, licencja `null` (nagrania nie trafiają do „Autorów ilustracji”). Pliki MP3 commitowane.
- `manifest.json`: lista `{ chapter, title, words: [{ text, image: { file, license, author, sourceUrl, attribution }, audio: { file } }] }`.
- Idempotencja: seed pomija rozdział, jeśli istnieje rozdział o tym `number`; kopiuje pliki do `mediaDir` pod nazwą `sha256 + rozszerzenie`; istniejący asset o tym `file_name` używany ponownie.

- [ ] **Step 1:** Pobierz 7 SVG z OpenMoji, wygeneruj 7 MP3 skryptem, napisz `manifest.json`.
- [ ] **Step 2: Testy, które nie przechodzą**

```ts
it("seeds two visible chapters", async () => {
  expect(await seed(db, tmpMedia)).toEqual({ chapters: 2, words: 7 });
  const list = await (await app.request("/api/chapters")).json();
  expect(list.map((c: PublicChapter) => c.title)).toEqual(["Animals", "Fruit"]);
});
it("is idempotent", async () => {
  await seed(db, tmpMedia); await seed(db, tmpMedia);
  expect((await db.select().from(words)).length).toBe(7);
  expect((await db.select().from(assets)).length).toBe(14);
});
it("copies media under content hash names", async () => {
  await seed(db, tmpMedia);
  for (const f of await readdir(tmpMedia)) expect(f).toMatch(/^[a-f0-9]{64}\.(svg|mp3)$/);
});
it("credits OpenMoji", async () => {
  await seed(db, tmpMedia);
  const credits = await (await app.request("/api/credits")).json();
  expect(credits).toHaveLength(7);
  expect(credits[0]).toMatchObject({ license: "CC BY-SA 4.0", author: "OpenMoji" });
});
```

- [ ] **Step 3:** → FAIL. **Step 4:** zaimplementuj. **Step 5:** → PASS.
- [ ] **Step 6: Commit** — `feat(server): seed dwóch rozdziałów (OpenMoji + espeak-ng)`

---

### Task 7: Zaślepka SPA i serwowanie jej przez serwer

**Files:**
- Create: `apps/web/{package.json,tsconfig.json,vite.config.ts,index.html,src/main.tsx,src/App.tsx}`, `apps/server/src/routes/spa.ts`
- Modify: `apps/server/src/app.ts`
- Test: `apps/server/test/spa.test.ts`

**Interfaces:**
- Consumes: `PublicChapter` z `@ek/shared`.
- `App.tsx`: pobiera `/api/chapters`, waliduje `PublicChapter.array()`, pokazuje kafelki „numer + obrazek-okładka”. To zaślepka — zastępuje ją M2. Vite w trybie dev proxy `/api`, `/media`, `/healthz` → `http://localhost:3000`. `<html lang="pl">`, viewport meta.
- `spa.ts`: statyczne pliki z `config.webDir`; ścieżki bez rozszerzenia spoza `/api`, `/media`, `/healthz` → `index.html` z `Cache-Control: no-cache`; pliki z `assets/` (hashowane przez Vite) → cache immutable.

- [ ] **Step 1: Testy, które nie przechodzą** (`webDir` = katalog tymczasowy z `index.html` i `assets/app-abc123.js`)

```ts
it("serves index for root and client routes", async () => {
  for (const p of ["/", "/chapter/1", "/admin/words"]) {
    const res = await app.request(p);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
  }
});
it("serves hashed assets as immutable", async () => {
  expect((await app.request("/assets/app-abc123.js")).headers.get("cache-control")).toContain("immutable");
});
it("does not shadow api 404", async () => {
  expect((await app.request("/api/nope")).status).toBe(404);
});
```

- [ ] **Step 2:** → FAIL. **Step 3:** zaimplementuj `spa.ts` i zaślepkę web. **Step 4:** → PASS.
- [ ] **Step 5:** `pnpm --filter web build && pnpm --filter server dev`, otwórz `http://localhost:3000` → dwa kafelki z obrazkami kota i jabłka.
- [ ] **Step 6: Commit** — `feat(web): zaślepka listy rozdziałów serwowana przez serwer`

---

### Task 8: Obraz Dockera i `docker compose up`

**Files:**
- Create: `Dockerfile`, `.dockerignore`
- Modify: `docker-compose.yml` (serwis `app`), `README.md` (sekcja „Uruchomienie lokalne”)

**Interfaces:**
- `Dockerfile` wieloetapowy na `node:26-alpine`: etap build (`corepack enable`, `pnpm install --frozen-lockfile`, `pnpm build`), etap runtime (tylko produkcyjne zależności serwera, `apps/server/dist`, `apps/server/drizzle`, `apps/web/dist`, `apps/server/src/seed/assets`); `USER node`; `ARG BUILD_SHA` → `ENV EK_BUILD_SHA`; `EXPOSE 3000`; `HEALTHCHECK` wołający `/healthz`; `CMD ["node","apps/server/dist/main.js"]`.
- `docker-compose.yml`: `app` budowany z `Dockerfile`, `depends_on: postgres (healthy)`, `EK_DATABASE_URL=postgres://ek:dev@postgres:5432/englishkids`, wolumen `media`, port `3000:3000`; jednorazowy serwis `seed` (ten sam obraz, `command: node apps/server/dist/seed/cli.js`, `depends_on: app (healthy)`).

- [ ] **Step 1:** `docker compose up --build -d` → `app` i `postgres` healthy, `seed` kończy się kodem 0.
- [ ] **Step 2:** `curl -s localhost:3000/healthz` → `"db":"ok"`; `curl -s localhost:3000/api/chapters` → 2 rozdziały; przeglądarka `http://localhost:3000` → kafelki z obrazkami.
- [ ] **Step 3:** `docker compose down && docker compose up -d` → dane i media przetrwały (wolumeny), seed nie dubluje słówek (`/api/chapters` → `wordCount` 4 i 3).
- [ ] **Step 4:** README: wymagania (Docker; do pracy nad kodem: Node 26 + pnpm), `docker compose up`, `pnpm dev`, testy. **Bez** `docker compose down -v` w instrukcjach.
- [ ] **Step 5: Commit** — `build: obraz Dockera i lokalne środowisko docker compose`

---

### Task 9: CI — testy i obraz multi-arch

**Files:**
- Create: `.github/workflows/ci.yml`

**Interfaces:**
- Job `test` (ubuntu-latest): serwis `postgres:16-alpine` (user `ek`, hasło `dev`, baza `englishkids_test`), `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test` z `EK_TEST_DATABASE_URL`.
- Job `image` (`needs: test`, tylko push na `main` i tagi `v*`): `docker/setup-qemu-action`, `docker/setup-buildx-action`, login do `ghcr.io` przez `GITHUB_TOKEN` (`permissions: packages: write`), `docker/metadata-action` z tagami z Global Constraints, `docker/build-push-action` z `platforms: linux/amd64,linux/arm64` i `build-args: BUILD_SHA=${{ github.sha }}`, cache `type=gha`.
- Pull requesty: tylko `test` (+ build obrazu bez push).

- [ ] **Step 1:** Napisz workflow; `push` gałęzi i otwarcie PR.
- [ ] **Step 2:** Actions: `test` zielony na PR.
- [ ] **Step 3:** Po merge do `main`: `image` zielony, w `ghcr.io/r4vk/englishkidsapp` są tagi `edge` i `sha-<sha>` dla obu architektur (`docker buildx imagetools inspect ghcr.io/r4vk/englishkidsapp:edge` pokazuje `linux/amd64` i `linux/arm64`).
- [ ] **Step 4: Commit** — `ci: testy i obraz multi-arch w GHCR`

---

## Definicja ukończenia M1

`docker compose up` na czystym Macu daje działającą stronę z dwoma rozdziałami seedu; `/healthz` mówi `dev` i `db: ok`; CI zielone; obraz multi-arch w GHCR. Następny krok: makiety części dziecięcej do akceptacji → plan M2.
