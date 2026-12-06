# EnglishKidsApp

Aplikacja przeglądarkowa do nauki angielskich słówek dla dzieci z pierwszej klasy — takich, które
jeszcze nie czytają. Dziecko wybiera rozdział z podręcznika i ćwiczy łączenie obrazka, napisu
i wymowy. Gwiazdkę dostaje za ćwiczenie zrobione bez błędu, a na koniec widzi, ile słówek trafiło za pierwszym
razem, i listę słówek do powtórki. Działa na komputerze, tablecie i telefonie, bez logowania.

Administrator zakłada rozdziały i słówka; obrazki (wyszukane na wolnych licencjach albo wygenerowane
przez AI) i wymowę system przygotowuje raz, po zapisie słówka, a admin je zatwierdza.

**Status:** gotowa część dziecięca (M2), panel admina (M3), pipeline AI (M4), wdrożenie (M5) i tłumaczenia z
przeglądem słówko po słówku (M6). Dokument projektowy:
[docs/superpowers/specs/2026-12-04-englishkidsapp-design.md](docs/superpowers/specs/2026-12-04-englishkidsapp-design.md)

Stos: TypeScript (Hono + React + Vite), PostgreSQL 16, Docker.

## Uruchomienie lokalne

Wymagany Docker. Całość (baza, aplikacja, worker AI z atrapą, przykładowe rozdziały):

```bash
docker compose up --build
```

Strona: http://localhost:3000 · panel admina: http://localhost:3000/admin · stan: http://localhost:3000/healthz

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
pnpm --filter @ek/server worker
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

Polskie polecenia głosowe są w `apps/web/src/assets/prompts/`, nagrane `apps/web/scripts/make-prompts.mjs`
(OpenAI `gpt-4o-mini-tts`, głos fable, ten sam co słówka, tempo 1,1). Wymowę słówek przykładowego rozdziału (`apps/server/seed-assets/`) nagrywa
`apps/server/scripts/make-seed-audio.mjs` tak samo jak worker. Oba skrypty czytają klucz z pliku
(`OPENAI_API_KEY_FILE`, domyślnie sekret Dockera), więc uruchamia się je w kontenerze workera.

### Panel admina

`/admin`: słówka wpisuje się w tabelce po polsku albo po angielsku i zapisuje całą listę naraz; AI tłumaczy brakującą
stronę i przygotowuje obrazki oraz wymowę w tle. Gotowe słówka admin przegląda pojedynczo (obrazek, nagranie,
„Zatwierdź”), a polskie tłumaczenie widzi tylko panel. Dalej: rozdziały, wgrywanie obrazka (zapisywany jako WebP 512 px) i nagrania MP3, zatwierdzanie,
publikacja i ukrywanie. Słówko dodane do złego rozdziału przenosi się z menu ⋯ („Przenieś do rozdziału…”) razem z
obrazkiem, nagraniem i zatwierdzeniem. Dziecko widzi zmianę przy następnym uruchomieniu modułu. W dev panel działa bez logowania
(żółty pasek „DEV”). W prod `/admin*` i `/api/admin*` chroni Cloudflare Access, a aplikacja dodatkowo sprawdza
podpisany token i listę adresów `EK_ADMIN_EMAILS`. Bez `EK_CF_ACCESS_TEAM_DOMAIN` i `EK_CF_ACCESS_AUD`
aplikacja w prod nie wystartuje.

### Pipeline AI

Po dodaniu słówka (i po zmianie jego tekstu) osobny proces `worker` przygotowuje je w tle; słówko ma wtedy status
„w toku…”, a panel sam się odświeża. Worker szuka obrazków w Openverse i Wikimedia Commons (tylko CC0, domena
publiczna, CC BY, CC BY-SA), ocenia je modelem wizyjnym i zostawia 4 najlepsze z oceną co najmniej 6/10 jako
propozycje; najlepszą od razu wstawia. Gdy nic nie przejdzie progu, generuje 2 obrazki AI. Wymowę generuje
syntezator mowy OpenAI. Słówko zawsze zatwierdza admin, a worker nie zmienia plików zatwierdzonego słówka.

Kolejka jest w tabeli `jobs`. Nieudane zadanie wraca po 30 s i po 2 min; po trzeciej porażce słówko ma status
„błąd” z treścią błędu i przyciskiem „Ponów”. W szczegółach słówka są też przyciski „Szukaj obrazków ponownie”,
„Wygeneruj obrazek AI” i „Wygeneruj wymowę ponownie”. Gdy koszty w danym miesiącu dojdą do `EK_MONTHLY_BUDGET_USD`,
worker czeka do następnego miesiąca, a panel pokazuje komunikat.

W dev i CI działa atrapa (`EK_AI_PROVIDER=mock`): obrazki i nagrania z `apps/server/seed-assets`, bez sieci.
Prawdziwe API sprawdza test dymny dla jednego słowa (bez bazy; pliki trafiają do katalogu tymczasowego):

```bash
EK_OPENAI_API_KEY=… pnpm --filter @ek/server ai-smoke apple
```

Konfiguracja: wszystkie zmienne mają prefiks `EK_` — opis w [.env.example](.env.example).

## Produkcja

Obraz `ghcr.io/r4vk/englishkidsapp:vX.Y.Z` (amd64 + arm64) buduje CI z tagu `v*`. Aplikacja działa za Cloudflare
Tunnel; panel chroni Cloudflare Access. Klucz OpenAI trafia do kontenerów jako Docker secret
(`EK_OPENAI_API_KEY_FILE`), nie jako zmienna środowiskowa. Instalacja: [deploy/INSTALL.md](deploy/INSTALL.md).
Wydania, rollback, wymiana klucza i odtwarzanie z backupu: [deploy/RUNBOOK.md](deploy/RUNBOOK.md).

## Licencja

Kod: [MIT](LICENSE). Ilustracje i nagrania wyświetlane w aplikacji mają własne licencje,
podane na podstronie „Autorzy ilustracji”.
