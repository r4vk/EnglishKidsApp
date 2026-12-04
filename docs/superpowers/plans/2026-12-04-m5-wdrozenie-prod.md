# M5: usterki i wdrożenie produkcyjne — plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** usunąć wszystkie znane usterki z M1–M4. Potem uruchomić aplikację na produkcji (OCI + Cloudflare Tunnel + Access) z kluczem OpenAI podanym jako Docker secret.

**Architecture:** poprawki idą w istniejące moduły, każda z testem RED→GREEN. Wdrożenie ma te same konwencje co pozostałe usługi na VM:
- stos w `/srv/englishkids`, obraz przypięty do tagu `vX.Y.Z`, port `127.0.0.1:<port>`, sieć `r4vk-prod-net`;
- baza w współdzielonym kontenerze Postgresa serwera;
- wpis w tunelu serwera, aplikacja Access na `/admin` i `/api/admin`.

**Tech Stack:** jak w M4 (Node 26, Hono, Drizzle, React 19, Vitest, Playwright). Do tego Docker Compose `secrets:` i Cloudflare API (token wranglera).

**Spec:** `docs/superpowers/specs/2026-12-04-englishkidsapp-design.md`

## Global Constraints

- Repo jest publiczne. Nie trafiają do niego sekrety, adresy IP, e-maile ani szczegóły infrastruktury; w `deploy/` są tylko placeholdery.
- Klucz OpenAI istnieje tylko w pliku na VM (`/srv/englishkids/secrets/openai_api_key`, chmod 600). Tworzy go właściciel, nie agent.
- Nigdy `docker compose down -v`. Nigdy `-p` (nazwa projektu pochodzi z `name:`).
- Przed pushem `main` i tagu `v0.1.0`, przed zmianami na VM i przed zmianami w Cloudflare: jedna linijka zapowiedzi do użytkownika.
- Commit kończy się `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Worker i admin zapisują to samo słówko w tej samej chwili. Zatwierdzone słówko nie może stracić zatwierdzenia ani obrazka/nagrania przez zapis workera.
2. Zmiana wdrożona przy otwartej stronie dziecka. Strona nie zostaje biała; przeładowuje się co najwyżej raz.
3. Plik sekretu ma końcowy znak nowej linii (tak go zapisuje `read` + `printf`/`echo`). Klucz musi zostać przycięty.
4. Szybkie podwójne dotknięcie na każdym przejściu ekranów (rozdział → ćwiczenia → moduł → Brawo).
5. Przekierowanie miniatury na host spoza listy dozwolonych albo odpowiedź bez `content-length` większa niż limit.

---

### Task 1: Usterki części dziecięcej (M2)

**Files:** `apps/web/src/App.tsx`, `apps/web/src/nav.ts`, `apps/web/src/screens/DoneScreen.tsx`, `apps/web/src/sw/register.ts` (lub nowy `apps/web/src/stale-chunk.ts`), `apps/web/src/main.tsx`, `apps/web/src/ui/theme.css`. Testy obok plików (`*.test.ts(x)`).

**Interfaces:**
- Produces: `useNav()` keeps its signature. At most one history entry belongs to the app.
- Produces: `reloadOnStaleChunk(win: Window, storage: Storage, now?: () => number): void`.

- [ ] Test `App ignores a second tap right after a screen change`: a fast click on the chapter card, then at once on the first exercise tile, leaves the app on the exercises screen. After 400 ms the same click opens the module. Fix: a wrapper (`display: contents`) with `onClickCapture` that blocks clicks for `TAP_GUARD_MS = 350` after every screen change.
- [ ] Test `useNav keeps one history entry`: three `open` calls raise `history.length` by 1. Back inside the app and the browser's popstate step one screen up. Popstate re-adds the guard entry while the screen is not `start`.
- [ ] Test `DoneScreen plays the fanfare, then Brawo`. Also: a rejected `play()` raises no unhandled rejection. The order is `sfx("fanfare")`, then `play(PROMPTS.bravo)` after `FANFARE_MS`. Every `player.play` in the child app gets a `.catch(() => {})`.
- [ ] Test `reloadOnStaleChunk reloads once`: `vite:preloadError` → `preventDefault` + `location.reload()`. A second error within 10 s does not reload (timestamp in `sessionStorage`). Hook it up in `main.tsx`.
- [ ] Test (CSS contract) that `img` in `theme.css` has `-webkit-touch-callout: none`.
- [ ] `pnpm --filter @ek/web test`, typecheck, lint; commit `fix(web): ...`.

### Task 2: Usterki serwera i treści (M1, M3)

**Files:**
- `apps/server/src/content-cache.ts`, `admin/chapters.ts`, `admin/queries.ts`, `admin/uploads.ts`, `routes/spa.ts`, `seed/cli.ts`, `seed/seed.ts`.
- `packages/shared/package.json` + `src/public.ts`, imports in the child app.

- [ ] Test `invalidate during an in-flight load does not keep the old snapshot`. Fix: a generation counter. A load started before `invalidate()` does not store its result, and the next `get()` loads again.
- [ ] Test `new chapter gets sortOrder = number` (also after a number change in PATCH).
- [ ] Test `admin cover follows the children's rule`. The cover is `coverWordId` if that word is visible, otherwise the first visible word. Only a chapter with no visible word falls back to the first word with a picture.
- [ ] Test `upload to a missing word → 404 and nothing changes`, and `upload keeps approval until the file is stored`. Replace `setWordAssets(db,id,{})` with `wordRow(db,id)`.
- [ ] Test `SPA path with a dot that is not a file returns index.html for HTML requests`. Under `/assets/` and for non-HTML requests it stays 404.
- [ ] Test `seed refuses in prod without --allow-prod` (an exported `seedAllowed(env, argv)` function). Test `a failed chapter seed leaves no half chapter` (a transaction per chapter).
- [ ] `@ek/shared/public` (exports only `public-api`). The child app and the SW import from it. Test: no file outside `src/admin` imports the bare `@ek/shared`.
- [ ] Verify that 500s do not inherit a public `Cache-Control` (header after `await`). If it is already true, add a test only.
- [ ] Suites server/web/shared, typecheck, lint; commit.

### Task 3: Usterki pipeline'u AI (M4)

**Files:** `apps/server/src/word-assets.ts`, `ai/handlers.ts`, `ai/queue.ts`, `ai/web-source.ts`, `apps/web/src/admin/AiBanner.tsx`, `apps/web/src/admin/ChapterPage.tsx`.

**Interfaces:**
- Produces: `setWordAssets(db, wordId, patch, opts?: { onlyIfNotApproved?: boolean }): Promise<AdminWord | null>`.
  - One `UPDATE` sets only the columns in `patch`. The status is computed in SQL from the values after the change.
  - With `onlyIfNotApproved` the condition is `status <> 'approved'`, and the call returns `null` when nothing changed.
- Produces: `ALLOWED_IMAGE_HOSTS = ["api.openverse.org", "upload.wikimedia.org"]`.

- [ ] Test `worker picture write does not overwrite a recording the admin set meanwhile`. Test `worker write to an approved word changes nothing`. Both use the conditional `UPDATE`.
- [ ] Test `requeueStale failing a job refreshes the word status` (`refreshWordStatus` for the failed jobs' `word_id`).
- [ ] Test `re-search keeps generated candidates`. Delete only candidates whose asset has `source <> 'generated'`. New ranks start after the maximum.
- [ ] Tests for `download`:
  - https only, and only an allowed host;
  - a redirect (`redirect: "manual"`, at most 3) only to an allowed host;
  - a body without `content-length` above 5 MB is cut off while streaming.
- [ ] Test `AiBanner reloads after an AI action` (a `refreshKey` prop from ChapterPage). Test `a poll reply older than the last action is ignored` (a request counter).
- [ ] Suites, typecheck, lint; commit.

### Task 4: Klucz OpenAI jako Docker secret + porządki obrazu

**Files:** `apps/server/src/config.ts`, `Dockerfile`, `docker-compose.yml`, `.github/workflows/ci.yml`, `.env.example`, `README.md`.

- [ ] Test `EK_OPENAI_API_KEY_FILE reads and trims the key`.
  - Setting both `X` and `X_FILE` is an error.
  - A missing file is an error naming the variable, not the content.
  - The same for `EK_DATABASE_URL_FILE`.
  - `loadConfig` stays synchronous (`readFileSync`); the reader is injected for tests.
- [ ] Dockerfile:
  - build stages `FROM --platform=$BUILDPLATFORM`; `prod-deps` and `runtime` stay on the target platform because sharp is native;
  - HEALTHCHECK uses `${EK_PORT}`.
- [ ] Dev compose: Postgres and app on `127.0.0.1:`; worker `stop_grace_period: 30s`.
- [ ] CI: `latest` only for `v*` tags without `-`.
- [ ] Commit.

### Task 5: Pliki wdrożenia

**Files:** `deploy/docker-compose.prod.yml`, `deploy/.env.prod.example`, `deploy/INSTALL.md`, `deploy/RUNBOOK.md`, `deploy/nas-backup.sh`, README link, roadmap.

- `docker-compose.prod.yml`:
  - `name: englishkids`; services `app` and `worker`;
  - `image: ghcr.io/r4vk/englishkidsapp:${EK_IMAGE_TAG:?}`;
  - `env_file: .env.prod`; `secrets: [openai_api_key]` → `EK_OPENAI_API_KEY_FILE=/run/secrets/openai_api_key`;
  - `ports: "127.0.0.1:<port>:3000"` (app only);
  - volume `/srv/englishkids/media:/data/media`; external network `r4vk-prod-net`;
  - worker `stop_grace_period: 30s`; `restart: unless-stopped`; log rotation.
- `INSTALL.md` covers the database role, `.env.prod`, the secret file (`read -rs` + `printf '%s'` + chmod 600), the media owner uid 1000, the tunnel, Access, the first start and smoke tests. Placeholders only.
- `nas-backup.sh`:
  - `pg_dump --format=custom englishkids_prod` and `tar` of the media;
  - `BatchMode`, a non-empty check, 7-day retention;
  - the host and user as variables at the top.
- [ ] `bash -n deploy/nas-backup.sh`, `docker compose -f deploy/docker-compose.prod.yml config` with sample variables; commit.

### Task 6: Wdrożenie (operacje, bez TDD)

1. Zapowiedź → `git push origin main`, tag `v0.1.0` → CI buduje obraz; sprawdzić, że job `image` przeszedł i obraz arm64 istnieje.
2. Zapowiedź → VM:
   - rola i baza w kontenerze Postgresa serwera (hasło generowane na VM, tylko w `.env.prod`);
   - `/srv/englishkids/{media,secrets}`, compose i `.env.prod`.
3. Zapowiedź → Cloudflare API:
   - ingress `english.r4vk.org → http://localhost:<port>` przed catch-all;
   - CNAME `english` → `<tunnel>.cfargotunnel.com` (proxied);
   - aplikacja Access (ścieżki `/admin`, `/api/admin`), polityka e-mail;
   - odczyt AUD i domeny zespołu.
4. Właściciel zapisuje plik klucza; `docker compose up -d`; `/healthz` → `env: prod, db: ok`.
5. Sprawdzić `https://english.r4vk.org/` (dziecko) i `/admin`, które ma przekierować do logowania Access.

### Task 7: Przegląd końcowy

Recenzent na najmocniejszym modelu dostaje pakiet przeglądu, ten plan i Review Focus. Potem jedna runda poprawek RED→GREEN.
