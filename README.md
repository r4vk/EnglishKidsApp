# EnglishKidsApp

Aplikacja przeglądarkowa do nauki angielskich słówek dla dzieci z pierwszej klasy — takich, które
jeszcze nie czytają. Dziecko wybiera rozdział z podręcznika i ćwiczy łączenie obrazka, napisu
i wymowy, aż zrobi wszystko bezbłędnie. Działa na komputerze, tablecie i telefonie, bez logowania.

Administrator zakłada rozdziały i słówka; obrazki (wyszukane na wolnych licencjach albo wygenerowane
przez AI) i wymowę system przygotowuje raz, po zapisie słówka, a admin je zatwierdza.

**Status:** gotowa część dziecięca (M2), w przygotowaniu panel admina i pipeline AI. Dokument projektowy:
[docs/superpowers/specs/2026-12-04-englishkidsapp-design.md](docs/superpowers/specs/2026-12-04-englishkidsapp-design.md)

Stos: TypeScript (Hono + React + Vite), PostgreSQL 16, Docker.

## Uruchomienie lokalne

Wymagany Docker. Całość (baza, aplikacja, przykładowe rozdziały):

```bash
docker compose up --build
```

Strona: http://localhost:3000 · stan: http://localhost:3000/healthz

Dane i pliki mediów są w wolumenach Dockera i przetrwają `docker compose down`.
Wolumenów nie kasujemy — seed jest idempotentny i sam odtwarza brakujące pliki.

### Praca nad kodem

Wymagane Node 26 i pnpm 12 (`npm install -g pnpm@12`).

```bash
pnpm install
docker compose up -d postgres
pnpm --filter @ek/server seed
pnpm --filter @ek/server dev
```

```bash
pnpm --filter @ek/web dev
```

Front z hot reload: http://localhost:5173 (zapytania do API idą do serwera na porcie 3000).

Testy (wymagają działającego `postgres` z docker compose):

```bash
pnpm lint && pnpm typecheck && pnpm test
```

Testy przeglądarkowe (Playwright: komputer, iPad, iPhone) wymagają działającej aplikacji z `docker compose up --build`:

```bash
pnpm --filter @ek/web exec playwright install chromium webkit
```

```bash
pnpm --filter @ek/web e2e
```

Polskie polecenia głosowe są w `apps/web/src/assets/prompts/`; generuje je `apps/web/scripts/make-prompts.sh`
(wymaga Dockera).

Konfiguracja: wszystkie zmienne mają prefiks `EK_` — opis w [.env.example](.env.example).

## Licencja

Kod: [MIT](LICENSE). Ilustracje i nagrania wyświetlane w aplikacji mają własne licencje,
podane na podstronie „Autorzy ilustracji”.
