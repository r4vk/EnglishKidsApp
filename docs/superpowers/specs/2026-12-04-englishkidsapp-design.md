# EnglishKidsApp — dokument projektowy

Data: 2026-12-04 · Status: do akceptacji · Repozytorium: `github.com/r4vk/EnglishKidsApp` (publiczne, MIT)
Adres: `https://english.r4vk.org`

Oznaczenia: **[decyzja]** — ustalone z właścicielem; **[propozycja]** — decyzja projektanta, do korekty;
**[wykonawca]** — zostawione osobie budującej.

---

## 1. Po co to jest

Aplikacja przeglądarkowa do nauki angielskich słówek dla dzieci z **pierwszej klasy**. Dzieci jeszcze
nie czytają i dopiero uczą się obsługi komputera, więc cała obsługa opiera się na obrazkach, dźwięku
i dużych przyciskach. Nauka w szkole jest podzielona na rozdziały podręcznika — aplikacja odtwarza ten
podział, żeby dziecko ćwiczyło dokładnie to, co jest aktualnie w szkole.

To **demo bez zarabiania**: ma pomóc dziecku właściciela i innym dzieciom (link przekazywany rodzicom),
a przy okazji być porządnym, publicznym projektem. Koszty utrzymania mają być bliskie zeru.

Sukces = dziecko samo uruchamia rozdział na komputerze, tablecie albo telefonie, przechodzi ćwiczenia
bez pomocy dorosłego czytającego polecenia, a admin dodaje nowy rozdział w kilka minut.

## 2. Kto z tego korzysta

| Rola | Kto | Logowanie |
|---|---|---|
| Dziecko | pierwszoklasista, dowolne urządzenie z przeglądarką | **brak** [decyzja] |
| Administrator | właściciel, jedna osoba | tak, przez Cloudflare Access [decyzja] |

## 3. Cele, poza zakresem, anty-cele

**Cele**
1. Dziecko wybiera rozdział, potem rodzaj ćwiczenia, i kończy moduł dopiero przy 100% poprawności.
2. Dziecko uczy się wiązać trzy postacie słówka: **obrazek, napis i wymowę** — ćwiczenia łączą je
   w każdą stronę (szczegóły w 6.3). Bez pisania na klawiaturze. [decyzja]
3. Admin definiuje rozdziały i słówka; obrazek i wymowę dla słówka system zdobywa sam, **raz**, po zapisie.
4. Działa na komputerze (mysz), tablecie i telefonie (dotyk) w przeglądarce. [decyzja]
5. Nowe rodzaje ćwiczeń da się dokładać jako osobne moduły bez zmian w danych.

**Poza zakresem (na teraz)**
- konta dzieci, klasy, nauczyciele, raporty wyników; wielu adminów; wiele podręczników;
- tryb offline, aplikacje natywne, rozpoznawanie mowy dziecka;
- ćwiczenia wymagające pisania lub układania słowa z liter — później jako ćwiczenia „bonusowe” [decyzja];
- interfejs w innych językach niż polski (polecenia) i angielski (słówka).

**Anty-cele — porażka, nawet jeśli „działa”**
- dziecko musi coś **przeczytać**, żeby wiedzieć co zrobić;
- dziecko widzi niezatwierdzony lub nieodpowiedni obrazek;
- AI jest wywoływane w trakcie ćwiczeń (koszt, opóźnienie);
- aplikacja zbiera dane o dzieciach (konta, analityka, ciasteczka śledzące);
- środowisko dev albo błąd w pętli spala budżet API;
- reguła 100% frustruje (np. restart całego modułu po jednym błędzie).

## 4. Ograniczenia

- **Publiczne repozytorium (MIT):** żadnych sekretów, adresów IP ani szczegółów infrastruktury właściciela
  w repo. Pliki `deploy/` używają placeholderów i `*.example`.
- **Licencje obrazków:** tylko źródła z jawną licencją; przy każdym obrazku zapisujemy autora, licencję
  i źródło; publiczna podstrona „Autorzy ilustracji”. [decyzja]
- **Głos AI:** OpenAI wymaga informowania, że głos jest wygenerowany przez AI — informacja na tej samej podstronie.
- **Infrastruktura:** PROD na istniejącej VM w Oracle Cloud (Ubuntu 24.04, **arm64**), za Cloudflare Tunnel,
  wspólny kontener PostgreSQL 16 z osobną bazą per projekt; nocny backup ściągany przez NAS. [decyzja]
- **Konwencje środowisk huba r4vk.org** (stosujemy, prefiks zmiennych `EK_`):
  `EK_APP_ENV ∈ {dev, prod}`; fail-fast przy starcie w `prod` (sekret deweloperski, debug, brak konfiguracji
  Access/OpenAI); `/healthz` zwraca `{env, version, build_sha, db}`; obrazy multi-arch (amd64+arm64);
  PROD przypina tag `vX.Y.Z`; sekrety w `.env.prod` tylko na serwerze; dev domyślnie na atrapie AI.
- **Mobile Safari:** dźwięk może ruszyć dopiero po geście użytkownika → pierwszy ekran ma duży przycisk „Start”.

## 5. Rozważone podejścia

| | Podejście | Za | Przeciw |
|---|---|---|---|
| A | Python (FastAPI) + worker + React SPA, całość na OCI | ten sam wzorzec co `geo-monitor` | dwa języki; wspólne typy danych serwer↔przeglądarka trzeba dublować |
| **B** ✅ | **TypeScript full-stack: serwer Hono (Node) + worker + React SPA, całość na OCI** | jeden język i wspólne typy; większość pracy to interaktywny frontend; serwer jest cienki | nowy typ usługi na VM (bez znaczenia dla projektu hobbystycznego) |
| C | Część dziecięca statycznie na Cloudflare Pages, admin na OCI | odporność na awarię VM, szybkość | pipeline publikacji, opóźnienie pojawienia się słówka, 2× więcej części |

**Wybrane: B** [decyzja — właściciel: „projekt hobbystyczny, nie musi być tak samo jak inne usługi”].
Next.js odrzucony jako zbyt ciężki dla dwóch sekcji SPA i prostego API; Rust odrzucony — serwer to głównie
CRUD i wywołania API, a frontend i tak byłby w TypeScripcie. Hosting bez zmian (OCI, tunel, wspólny Postgres).
Media idą przez cache Cloudflare. Gdyby ruch urósł, część dziecięcą można później przenieść na Pages
(wariant C) — publiczne API czytające projektujemy jako osobne, cache'owalne endpointy.

## 6. Jak działa — część dziecięca

### 6.1 Przepływ

```
[ ▶ START ]  (odblokowuje dźwięk)
     ↓
Rozdziały:   [ 1 🐶 ★★☆ ]  [ 2 🍎 ★☆☆ ]  [ 3 🏠 ☆☆☆ ]      numer + obrazek-okładka + gwiazdki
     ↓
Ćwiczenia:   [ 🔗 ]  [ 👂→🖼 ]  [ 👂→abc ]                   ikony, gwiazdka przy ukończonych
     ↓
Moduł:       polecenie głosowe PL → pytania → nagroda → powrót do listy ćwiczeń
```

- Wszędzie duży przycisk „wstecz” (ikona) i 🔊 „powtórz polecenie”.
- Jedyny tekst, jaki widzi dziecko, to angielskie słówka w samych ćwiczeniach i numery rozdziałów.
- Polecenia głosowe po polsku (np. „Posłuchaj i kliknij obrazek”, „Połącz obrazek z napisem”, „Brawo!”)
  odtwarzane automatycznie na starcie modułu. Pliki generowane **raz** przez TTS skryptem deweloperskim
  i trzymane w repo jako zasoby statyczne. [propozycja]

### 6.2 Reguła 100% [decyzja, doprecyzowanie: propozycja]

- Moduł = wszystkie **zatwierdzone** słówka rozdziału w losowej kolejności.
- Słówko jest „zaliczone”, gdy dziecko trafi poprawną odpowiedź.
- Błąd: delikatny dźwięk + potrząśnięcie, dziecko próbuje dalej, aż trafi; poprawka zalicza słówko, nie
  wraca ono na koniec kolejki. Brak restartu modułu. (Zmiana v0.2.1 na prośbę właściciela; wcześniej
  słówko z błędem trzeba było jeszcze raz zaliczyć bez błędu.)
- Gwiazdka tylko za trafienie za pierwszym razem (v0.2.5, decyzja właściciela): jeden błąd w danym rodzaju
  ćwiczenia odbiera gwiazdkę temu rodzajowi (we wszystkich rozdziałach sesji); pozostałe rodzaje sesji ją dostają.
  W łączeniu w pary błąd liczy się słówku, od którego dziecko pociągnęło linię.
- „Głośniczek → obrazek”: po pierwszym błędzie w pytaniu pod głośniczkiem pojawia się przycisk „abc”, który
  pokazuje, jak słówko się pisze (v0.2.5). W innych rodzajach podpowiedzi nie ma.
- Moduł kończy się, gdy wszystkie słówka są zaliczone → ekran końcowy: licznik „ile słówek za pierwszym razem /
  ile słówek w sesji” i pod nim lista słówek z błędem (obrazek, napis, głośniczek). Bez błędu: fanfara, „Brawo!”
  i gwiazdka; z błędami: samo „Brawo!”, bez gwiazdki i fanfary (v0.2.5).
- Wyjście w połowie = brak gwiazdki, bez zapisu stanu częściowego. [propozycja]

### 6.3 Rodzaje ćwiczeń

Wspólny kontrakt: każde ćwiczenie dostaje listę słówek `{id, text, imageUrl, audioUrl}` i zgłasza
zdarzenia `correct(wordId)` / `wrong(wordId)`; kolejkę i regułę 100% obsługuje wspólny „silnik modułu”.
Nowy rodzaj ćwiczenia = nowy komponent + wpis w rejestrze. [propozycja]

Każde słówko ma trzy postacie: **🖼 obrazek, abc napis, 🔊 wymowa**. Ćwiczenia łączą je w każdą stronę. [decyzja]

**Wybór (jeden silnik, 6 wariantów)** — pokazujemy jedną postać, dziecko wybiera pasującą drugą:

| Bodziec → odpowiedź | Jak wygląda odpowiedź |
|---|---|
| 🔊 → 🖼 | kafelki z obrazkami [decyzja] |
| 🔊 → abc | kafelki z napisami [decyzja] |
| 🖼 → abc | kafelki z napisami [decyzja] |
| abc → 🖼 | kafelki z obrazkami (dotknięcie napisu-bodźca **nie** czyta go — inaczej ćwiczenie traci sens) |
| 🖼 → 🔊 | 3 przyciski-głośniki; dotknięcie odtwarza, osobny przycisk „✓” przy każdym wybiera — mechanikę dopracować na makiecie [decyzja; mechanika: propozycja] |
| abc → 🔊 | jak wyżej [decyzja] |

- 4 opcje (3 na małym ekranie i przy głośnikach); dystraktory z tego samego rozdziału, a gdy za mało — z innych opublikowanych. [propozycja]
- Bodziec 🔊 odtwarza się sam na starcie pytania, z przyciskiem „powtórz”.

**Pozostałe rodzaje na start** [propozycja]

| Rodzaj | Mechanika |
|---|---|
| **Dopasuj liniami** 🔗 | dwie kolumny, dziecko przeciąga linię w dowolną stronę. Warianty: 🖼 ↔ abc oraz 🖼 ↔ 🔊. Runda = do 4 par (telefon w pionie: do 3); trafiona para zostaje połączona; chybiona linia wraca z animacją; po rundzie następna, aż kolejka pusta |
| **Zgadza się?** 👍👎 | obrazek + odtworzona wymowa (lub napis); dziecko ocenia, czy pasują. Połowa par celowo błędna. Rozgrzewka, najłatwiejsze |

**Później:** memory (pary obrazek–napis), „łap balonik” (komputer mówi słowo, dziecko łapie właściwy
obrazek), oraz ćwiczenia bonusowe z pisaniem / układaniem słowa z liter.

**Menu ćwiczeń dla dziecka:** ikony par postaci (np. `🔊→🖼`), uszeregowane od najłatwiejszego
(„Zgadza się?”, 🔊→🖼, 🖼→abc …). Każda pozycja ma własną gwiazdkę. [propozycja]

Ćwiczenie jest dostępne dla rozdziału, gdy ma on co najmniej 2 zatwierdzone słówka (wybór z 4 opcjami
bierze brakujące dystraktory z innych rozdziałów). [propozycja]

### 6.4 Urządzenia [decyzja]

- Komputer (Chrome, Edge, Firefox, Safari — 2 ostatnie wersje), iPad/iPhone Safari (iOS 16+), Android Chrome.
- Pion i poziom; układ responsywny; cele dotyku ≥ 64 px; brak hover-only.
- Przeciąganie przez Pointer Events, `touch-action: none` na planszy (strona nie przewija się w trakcie).
- Linie rysowane w SVG nad planszą; trafienie liczone po zwolnieniu palca/przycisku nad celem.

### 6.5 Wydajność, cache i praca bez sieci [decyzja — właściciel: „kilkanaście dzieci jednocześnie,
zasoby w pamięci urządzenia, nie obciążać bazy ani usługi, ma działać szybko”]

Zasada: **serwer i baza pracują tylko przy pierwszym wejściu i po zmianie treści**; ćwiczenia działają
w całości z pamięci urządzenia.

| Warstwa | Mechanizm |
|---|---|
| Baza | treść czytana jednym zapytaniem do **migawki w pamięci serwera**; odświeżana najwyżej co 30 s i natychmiast po zmianie treści przez admina (M3 unieważnia migawkę). Liczba dzieci nie zmienia liczby zapytań do bazy |
| API treści | jedna paczka `GET /api/content` (wszystkie widoczne rozdziały ze słówkami, ~kilkadziesiąt KB) z `ETag` = hash treści i `Cache-Control: no-cache` → przeglądarka zawsze pyta „czy coś się zmieniło?”, a serwer odpowiada `304` bez ciała i bez dotykania bazy. Nowe słówko widzi więc następne dziecko, które otworzy aplikację |
| Media | nazwy = hash treści, `Cache-Control: immutable` na rok, `Range`/206 dla audio na iOS; trzymane przez Cloudflare na brzegu (SVG/WebP/MP3 są cache'owane domyślnie — sprawdzić regułą przy wdrożeniu) |
| Przeglądarka (M2) | **service worker**: zapisuje szkielet aplikacji (pliki Vite z hashami), paczkę treści (network-first z ETag, przy braku sieci ostatnia wersja z pamięci) i media (cache-first) w Cache Storage. Po wyborze rozdziału **wstępnie pobiera wszystkie jego obrazki i nagrania**, a nagrania dekoduje do pamięci (Web Audio), więc w trakcie ćwiczeń nie ma żadnych zapytań i dźwięk startuje natychmiast. Dystraktory z innych rozdziałów bierze z tej samej paczki |
| Skutek uboczny | po pierwszej wizycie aplikacja działa także offline (z ostatnią znaną treścią). Safari może wyczyścić pamięć po ~7 dniach nieużywania — wtedy aplikacja po prostu pobiera wszystko od nowa |

Rachunek dla 15 dzieci na tym samym rozdziale: do serwera trafia ~15 zapytań o paczkę (w większości 304),
media idą z Cloudflare, baza dostaje najwyżej 1 zapytanie na 30 s.

### 6.6 Postęp [decyzja]

Tylko w otwartej stronie: ukończone pary (rozdział, rodzaj ćwiczenia) → gwiazdki. Zamknięcie albo odświeżenie
strony zaczyna od zera (decyzja właściciela, v0.2.4: nie ma jeszcze kont ani uczniów, więc urządzenie niczego nie
pamięta; wersje do v0.2.3 trzymały gwiazdki w `localStorage`, v0.2.4 usuwa te zapisy przy starcie).
Żadnych danych o dziecku na serwerze, żadnych ciasteczek, żadnej analityki.

## 7. Jak działa — część administratora

### 7.1 Model danych [propozycja]

```
Chapter    id, number, title, sort_order, status{draft, published, hidden}, cover_word_id?
Word       id, chapter_id, text, ai_hint?, status{pending, processing, needs_review, approved, failed},
           image_asset_id?, audio_asset_id?, sort_order
Asset      id, kind{image, audio}, source{openverse, wikimedia, generated, upload, tts},
           file_path (nazwa = hash treści), mime, width?, height?,
           license?, author?, source_url?, attribution_text?, created_at
Candidate  id, word_id, asset_id, score, reason, rank          # propozycje obrazków do wyboru
Job        id, type, word_id, status{queued, running, done, failed}, attempts, run_after, error, cost_usd
```

### 7.2 Przepływ admina [decyzja]

1. Admin zakłada rozdział (numer, tytuł) i dopisuje słówka (tekst, opcjonalnie podpowiedź dla AI, np. „bat = zwierzę”).
2. Zapis słówka → w tle zadania `find_images` i `generate_audio` (status `processing`).
3. Admin widzi propozycje: wybiera obrazek, odsłuchuje wymowę, zatwierdza → słówko `approved`.
   Przy każdym: „szukaj ponownie”, „wygeneruj obrazek AI”, „wgraj własny”, „wygeneruj wymowę ponownie”.
4. Admin publikuje rozdział (przycisk aktywny, gdy ≥ 2 słówka zatwierdzone) → rozdział widoczny dla dzieci.
5. Nowe słówko dodane do opublikowanego rozdziału trafia do ćwiczeń **od razu po zatwierdzeniu** —
   następne uruchomienie modułu już je zawiera. [decyzja]
6. Zmiana tekstu słówka → słówko wraca do `needs_review`, nowa wymowa i nowe wyszukiwanie obrazków;
   do czasu zatwierdzenia znika z ćwiczeń. [propozycja]
7. „Ukryj rozdział” zdejmuje go ze strony bez kasowania. Usuwanie słówek i rozdziałów — z potwierdzeniem.
8. Okładka rozdziału = obrazek wybranego słówka (domyślnie pierwszego zatwierdzonego).

### 7.3 Pozyskiwanie obrazków [decyzja: najpierw szukanie, potem generowanie]

```
depict(word):                    [od v0.2.3]
  model tekstowy OpenAI: słowo + polski + ai_hint → scena (jedno zdanie) + zapytanie (2–4 słowa kluczowe)
  rzeczownik: sama rzecz; przymiotnik: rzecz z tą cechą, przesadzona, jako główna postać (+ ewentualnie mały,
  blady obiekt do porównania w tle); czasownik: dziecko albo zwierzę, które to robi
find_images(word):
  zapytanie = depict(word).zapytanie
  ├─ Openverse API          (licencje: CC0, PDM, CC BY, CC BY-SA)   [propozycja: bez NC/ND]
  └─ Wikimedia Commons API  (te same licencje, metadane autora z API)
  → do ~20 kandydatów, pobranie miniatur
  → ocena każdego przez model wizyjny OpenAI: 0–10 za „czytelnie pokazuje <słowo> w znaczeniu <podpowiedź>,
    jak <scena>, bez tekstu, odpowiednie dla 6-latka” + krótkie uzasadnienie
  → top 4 z oceną ≥ progu zapisane jako Candidate
  → jeśli żaden nie przekracza progu: automatycznie generate_image
generate_image(word):
  model obrazów OpenAI, stały prompt stylu („prosta, kolorowa ilustracja dla dzieci, główna postać duża
  i wyraźna z przodu, reszta mała i blada, białe tło, bez napisów”) + scena z depict → 2 warianty jako Candidate
```

- Obrazy skalowane do WebP (np. 512 px), nazwa pliku = hash treści.
- Google Images odrzucone: brak informacji o licencji, API zamknięte dla nowych klientów.
- **Admin zawsze zatwierdza** — automatyczna ocena tylko sortuje propozycje.

### 7.4 Wymowa [decyzja]

`generate_audio(word)`: TTS OpenAI, głos brzmiący po brytyjsku, plik MP3 z normalizacją głośności.
Wgranie własnego nagrania przez admina — [propozycja, opcjonalne w v1].

### 7.5 Koszty i bezpieczeństwo AI

- Klucz OpenAI tylko w `.env.prod` na serwerze; właściciel podaje go przy testach. [decyzja]
- Limit miesięczny po stronie OpenAI (twardy) + licznik w aplikacji `EK_MONTHLY_BUDGET_USD`
  (worker przestaje wołać API po przekroczeniu, admin widzi komunikat). [propozycja: 5 USD]
- Dev/CI: domyślnie **atrapa AI** (gotowe obrazki i dźwięk z repo); prawdziwe API włączane świadomie
  zmienną `EK_AI_PROVIDER=openai`.
- Zadania: maks. 3 próby z odstępem; błąd widoczny przy słówku (`failed` + treść błędu, przycisk „ponów”).

### 7.6 Logowanie admina [decyzja]

Cloudflare Access (logowanie kodem na e-mail) na ścieżkach `/admin*` i `/api/admin*`. Aplikacja
**dodatkowo weryfikuje** nagłówek `Cf-Access-Jwt-Assertion` (podpis, `aud`, e-mail z listy
`EK_ADMIN_EMAILS`). W `dev` weryfikacja wyłączona, z widocznym paskiem „DEV”. W `prod` brak konfiguracji
Access = aplikacja nie startuje.

## 8. Architektura techniczna (wariant B)

```
przeglądarka dziecka / admina
        │ https
Cloudflare (DNS, cache mediów, Access na /admin)
        │ tunel
VM OCI (arm64)
 ├─ ek-app     Hono (Node): API publiczne, API admina, pliki SPA, media  → 127.0.0.1:<port>
 ├─ ek-worker  ten sam obraz, inny punkt startu: zadania z kolejki w Postgresie
 ├─ r4vk-prod-postgres  (istniejący) → baza englishkids_prod, rola englishkids
 └─ wolumen /srv/englishkids/media   (obrazki, MP3)
```

| Warstwa | Wybór |
|---|---|
| Język | TypeScript wszędzie; monorepo pnpm: `apps/server`, `apps/web`, `packages/shared` (typy, walidacja Zod) [propozycja] |
| Backend | Node 26 LTS, Hono, Drizzle ORM + migracje drizzle-kit, Zod do walidacji wejścia i konfiguracji [propozycja] |
| Kolejka zadań | w Postgresie (tabela `Job` z `FOR UPDATE SKIP LOCKED` albo biblioteka pg-boss); bez Redisa [propozycja] |
| Obrazy | `sharp` (skalowanie, WebP; działa na arm64) [propozycja] |
| Frontend | React + Vite, jedna SPA z dwiema sekcjami (`/` dziecko, `/admin`) [propozycja] |
| Media | pliki na wolumenie, serwowane przez aplikację z `Cache-Control: immutable` (nazwy = hash) |
| Obraz | `ghcr.io/r4vk/englishkidsapp`, multi-arch, tagi wg konwencji huba |
| Backup | nocny `pg_dump englishkids_prod` **oraz** kopia katalogu media → NAS (rozszerzenie istniejącego skryptu backupu) |

**API publiczne** (bez logowania, cache'owalne, z migawki w pamięci — patrz 6.5):
`GET /api/content` — cała widoczna treść jedną paczką z `ETag`; `GET /api/credits` — autorzy ilustracji.
**API admina:** CRUD rozdziałów i słówek, kandydaci, wybór/upload, ponowienia zadań, publikacja.

### Środowiska [decyzja]

| | dev (lokalny Docker) | prod (OCI) |
|---|---|---|
| Start | `docker compose up` → app + worker + Postgres + dane przykładowe | `deploy/docker-compose.prod.yml` |
| AI | atrapa (domyślnie), opcjonalnie OpenAI | OpenAI |
| Dane | seed: 2 rozdziały przykładowe z mediami na wolnych licencjach | wpisywane przez admina **na PROD** [decyzja] |
| Logowanie admina | wyłączone | Cloudflare Access |

Skrypt kopiujący dane PROD → dev — później, gdy będzie potrzebny.

### Testy i CI

- Backend: Vitest na prawdziwym Postgresie (serwis w GitHub Actions).
- Frontend: Vitest — testy jednostkowe silnika modułu (reguła 100%, kolejka, dystraktory).
- E2E: Playwright — pełny przepływ dziecka na emulacji desktop, iPad i iPhone; przepływ admina z atrapą AI.
- CI buduje i publikuje obraz multi-arch.

## 9. Repozytorium i miejsce

- `github.com/r4vk/EnglishKidsApp`, publiczne, licencja MIT. [decyzja]
- Lokalnie: `…/ProjektyDev/r4vk.org/EnglishKidsApp/`. W hubie `r4vk-org`: wpis w `.gitignore`
  i wiersz w tabeli projektów w `CLAUDE.md` (osobna zmiana w repo huba).
- Wdrożenie wymaga zmian poza repo: wpis `english.r4vk.org` w tunelu, aplikacja Cloudflare Access,
  baza i rola w `r4vk-prod-postgres`, rozszerzenie backupu NAS. Opis w `deploy/INSTALL.md` z placeholderami.

## 10. Zostawione wykonawcy

- Konkretne modele OpenAI (wizja, obrazy, TTS) i głos — wybór po krótkim prototypie z prawdziwym kluczem.
- Próg oceny obrazków, liczba kandydatów, rozmiary plików.
- Wygląd części dziecięcej (kolory, kroje, animacje, efekty dźwiękowe z wolnych licencji) — **makiety
  do akceptacji właściciela przed implementacją UI dziecka**.
- Brzmienie polskich poleceń głosowych.
- Struktura katalogów, router, zarządzanie stanem w SPA, port na VM (wolny, wg mapy portów huba).
- Czy dołożyć manifest PWA („dodaj do ekranu głównego”) — mile widziane, bez trybu offline.
