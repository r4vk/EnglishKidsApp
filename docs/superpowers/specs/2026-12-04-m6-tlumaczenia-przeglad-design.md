# M6: słówka PL/EN, tabelka, prosty przegląd i nowe polecenia głosowe — projekt

Uzupełnia `2026-12-04-englishkidsapp-design.md`. Gdzie ten dokument mówi inaczej, obowiązuje ten.

## Po co

Pierwsze użycie na produkcji pokazało trzy kłopoty:

1. **Słówka.** Admin myśli po polsku. Wpisał „piórnik” jako słówko angielskie, więc dziecko dostało nagranie
   „piórnik” z angielskim akcentem. Dodawanie po jednym słówku jest do tego żmudne.
2. **Przegląd i publikacja.** Każde słówko trzeba zatwierdzać osobno. Przycisk „Opublikuj” był szary, a powód
   (min. 2 zatwierdzone słówka) pokazywał tylko dymek po najechaniu myszą, którego na iPadzie nie ma.
3. **Polecenia głosowe.** Polskie polecenia z espeak-ng brzmią jak robot.

## Cele

- Każde słówko ma wersję angielską (tej uczy się dziecko) i polską (tylko w panelu).
- Admin wpisuje słówka do tabelki z kolumnami polski i angielski. W każdym wierszu wypełnia jedną albo obie
  kolumny. Zapisuje całą listę naraz. Brakującą wersję uzupełnia AI w tle, potem robi obrazek i nagranie.
- Przegląd to siatka kart z przyciskiem „Zatwierdź wszystkie”. Poprawianie pojedynczej karty jest rzadkie
  i schowane pod „Popraw”.
- Powód, dla którego nie da się opublikować rozdziału, jest zawsze widoczny jako tekst, nie dymek.
- Panel jest zwarty także przy 30+ słówkach: jedna linijka na słówko, szczegóły zwinięte. Licencja i autor są
  zapisane, ale widać je dopiero po dotknięciu ⓘ.
- 11 polskich poleceń głosowych jest nagranych głosem OpenAI `coral`.

## Poza zakresem (non-goals)

- Polski nie trafia do części dziecięcej: ani do API publicznego, ani na ekran, ani do dźwięku.
- Krótkie dźwięki (dobrze / źle / fanfara) zostają syntezowane jak dziś.
- Bez automatycznego rozpoznawania języka: o języku decyduje kolumna tabelki.
- Bez automatycznej publikacji. Publikuje admin, jednym przyciskiem.

## Anty-cele

- Dziecko dostaje słówko, którego angielska wersja nie została zatwierdzona przez admina. Tłumaczenie AI to
  też treść do przeglądu: karta pokazuje angielskie słowo dużymi literami, więc admin widzi je przy zatwierdzaniu.
- Zapis listy nie może czekać na AI. Zapis kończy się od razu, a cała praca AI dzieje się w tle.

## Podejście

Rozważone:

- **A. Rozszerzyć obecny model słówka (wybrane).** Kolumna `text` zostaje angielską wersją (może być pusta,
  dopóki AI jej nie uzupełni) i dochodzi `text_pl`. Pojawia się nowe zadanie kolejki `translate`. Kolejka,
  worker, budżet, CAS i strażnicy z M4/M5 działają bez zmian. Dzieci dalej czytają tylko `text`.
- B. Osobna tabela tłumaczeń. Daje elastyczność na inne języki, których nie potrzebujemy, i dokłada joinów
  wszędzie. Odrzucone.
- C. Tłumaczenie w trakcie zapisu (synchroniczne wywołanie OpenAI w żądaniu). Zapis 30 słówek trwałby długo
  i padałby przy limicie czasu tunelu, wbrew anty-celowi. Odrzucone.

## Model danych

- `words.text` (angielski) przestaje być `NOT NULL`. Dochodzi `words.text_pl text NULL`.
  Ograniczenie `CHECK (text IS NOT NULL OR text_pl IS NOT NULL)`.
- `JobType` dostaje `"translate"`. Kierunek wynika ze stanu słówka: brak `text` oznacza PL→EN, a brak
  `text_pl` oznacza EN→PL.
- Migracja `0002`: zmiana kolumn i ograniczenie. Dla istniejących słówek bez `text_pl` zadania `translate`
  dodaje skrypt wdrożeniowy, nie migracja (migracja nie zna kolejki).

## Przepływ pracy AI

- **Wiersz z samym polskim:** `translate` (PL→EN). Po sukcesie handler wpisuje `text` warunkowo (CAS:
  `text IS NULL AND text_pl = <ten sam>`) i kolejkuje `find_images` + `generate_audio`.
- **Wiersz z samym angielskim:** `find_images` + `generate_audio` + `translate` (EN→PL) od razu, równolegle.
- **Oba wpisane:** jak dziś, bez `translate`.
- Wyszukiwanie i ocena obrazków dostają polskie słowo jako podpowiedź znaczenia, razem z `ai_hint`.
  Przykład: „nietoperz” daje `bat` jako zwierzę.
- **Tłumaczenie:**
  - jedno wywołanie modelu tekstowego (ten sam co ocena obrazków, `gpt-5-mini`);
  - prośba o jedno słowo lub wyrażenie dla 7-latka, w brytyjskiej angielszczyźnie, małymi literami, bez
    przedimka;
  - wynik przycinany i sprawdzany: 1–40 znaków, bez nowych linii, inaczej `AiError`;
  - koszt liczy się do budżetu jak przy innych zadaniach;
  - mock w dev/CI daje deterministyczny wynik (np. słownik kilku słówek z seeda, a poza nim `"<pl>-en"`).
- **Status:** słówko bez `text` jest `pending` (albo `processing`, gdy zadanie trwa), jak dziś słówko bez obrazka.

## API (admin)

- `POST /chapters/:id/words/batch` z body `{ rows: { pl?: string; en?: string }[] }`:
  - 1–100 wierszy; każdy wiersz ma co najmniej jedną wersję; obie przycinane, 1–40 znaków;
  - puste wiersze tabelka odrzuca przed wysłaniem;
  - zapis w jednej transakcji, kolejność jak w tabelce, na końcu rozdziału;
  - zadania dodawane w tej samej transakcji;
  - odpowiedź: szczegóły rozdziału.
- `PATCH /words/:id` dostaje `textPl`.
  - Zmiana `text` działa jak dziś: nowe nagranie i wyszukiwanie, utrata zatwierdzenia.
  - Zmiana `textPl` niczego nie regeneruje i nie zdejmuje zatwierdzenia.
  - Zmiana `textPl` w słówku, które nie ma jeszcze angielskiego, ponownie kolejkuje `translate`. CAS na
    `text_pl` sprawia, że stare tłumaczenie nie nadpisze nowego.
  - Gdy tłumaczenie się nie uda, admin może po prostu wpisać angielski w „Popraw”. Albo „Ponów”: istniejące
    ponawianie obejmuje też `translate`.
- `POST /chapters/:id/approve` z body `{ wordIds: number[] }`:
  - zatwierdza słówka, które w chwili zapisu są `needs_review` i mają obrazek i nagranie (warunek w `WHERE`);
  - pomija słówka z trwającym zadaniem nagrania, tak jak dziś pojedyncze zatwierdzanie;
  - pozostałe pomija bez błędu;
  - odpowiedź: szczegóły rozdziału i liczba zatwierdzonych.
- Obecne `POST /chapters/:id/words` (jedno słówko) zostaje dla zgodności i dostaje `textPl?`.
- Publiczne `/api/content` bez zmian. Test pilnuje, że nie zawiera `text_pl` ani polskich słów.

## Panel

Strona rozdziału, od góry:

1. Nagłówek, status i **publikacja**.
   - Przycisk „Opublikuj rozdział”. Gdy nieaktywny, obok tekst, np. „Brakuje jeszcze 1 zatwierdzonego
     słówka (są 1 z 2)”.
   - Ten sam tekst na liście rozdziałów.
2. Pasek AI (istniejący `AiBanner`): „AI pracuje: 2 z 5 gotowe”.
3. **Do sprawdzenia (n)**: siatka kart słówek `needs_review`.
   - Karta: obrazek, angielskie słowo duże, polskie małe, ▶.
   - Przycisk „Zatwierdź wszystkie (n)” wysyła id widocznych kart.
   - „Popraw” na karcie rozwija obecny szczegółowy widok słówka (kandydaci, szukaj/generuj, nagranie,
     edycja PL/EN, plik). Dochodzi tam pole polskie.
4. **Nowe słówka**: tabelka.
   - Kolumny „polski” i „angielski”, na start 5 pustych wierszy.
   - Enter w ostatnim wierszu dodaje nowy.
   - Wklejenie tekstu z wieloma liniami rozkłada go na wiersze od bieżącego; tabulator dzieli na kolumny.
   - „Zapisz listę (n)” liczy niepuste wiersze. Po zapisie tabelka się czyści.
   - Niezapisana tabelka nie ginie przy odświeżeniu listy przez polling.
5. **Wszystkie słówka**: zwarta lista, jedna linijka na słówko.
   ```
   [miniatura] pencil case · piórnik   ✓ zatwierdzone   ▶  ⓘ  ⋯
   [   …    ] (tłumaczę…) · linijka    w toku
   ```
   - Dotknięcie linijki rozwija szczegóły słówka: kandydaci, szukaj/generuj, nagranie, edycja PL/EN, wgranie
     pliku. Naraz rozwinięte jest jedno słówko.
   - Rzadkie akcje (okładka, ↑/↓, usuń) są w menu „⋯”. Usuwanie dalej wymaga potwierdzenia.
   - Lista jest podzielona na zwijane grupy: „W toku i błędy” (rozwinięte, gdy niepuste) i „Zatwierdzone (n)”
     (domyślnie zwinięte). Słówka do sprawdzenia są tylko w siatce z punktu 3.
   - Tabelka z punktu 4 jest otwarta w pustym rozdziale. W rozdziale ze słówkami zwija się do przycisku
     „+ Dodaj słówka”.

### Informacje o obrazku: ikonka ⓘ

- Licencja, autor, link do źródła, skąd jest obrazek (Openverse / Wikimedia / AI / własny) oraz ocena AI
  z uzasadnieniem dalej są zapisywane, ale nie są widoczne na stałe.
- Pokazuje je dymek po ikonce ⓘ przy słówku i przy każdym kandydacie. Dymek otwiera się dotknięciem
  (iPad), nie najechaniem, a zamyka dotknięciem obok albo Esc.
- Wgrywanie własnego obrazka to jeden przycisk. Pola licencji, autora i źródła są schowane pod „Licencja
  (opcjonalnie)”. Bez nich obrazek działa, tylko nie trafia do „Autorów ilustracji”, jak dziś.
- Wszystkie podpowiedzi, które dziś wiszą w atrybucie `title` (powód szarego przycisku, uzasadnienie
  kandydata), są widoczne bez myszy: jako tekst albo w dymku ⓘ.

## Polecenia głosowe

- `apps/web/scripts/make-prompts.sh` zastępuje skrypt Node `make-prompts.mjs`. Używa
  `gpt-4o-mini-tts`, głosu `coral` i polskiej instrukcji: ciepła, pogodna lektorka dla siedmiolatka,
  „Brawo!” z entuzjazmem.
- Teksty bez zmian (11 poleceń). Wynik: `src/assets/prompts/*.mp3`, commitowane. Aplikacja się nie zmienia.
- Klucz pochodzi z pliku podanego w `OPENAI_API_KEY_FILE`. Skrypt uruchamia się w kontenerze workera na VM,
  bo tylko tam jest klucz. Pliki wracają przez `docker compose cp` i `scp`.

## Ekran startowy

Dziś ekran jest pusty: makieta przewidywała naklejki z okładkami rozdziałów po bokach przycisku, ale na
produkcji nie ma jeszcze opublikowanych rozdziałów, więc zostaje sam ▶.

```
   [kot]          [jabłko]
        [pies]  ( ▶ )  [ryba]
   [ptak]   English   [banan]

     English dla pierwszaków · r4vk.org
```

- Wokół przycisku jest do 6 naklejek w stylu z makiety (biała ramka, lekkie przechylenie).
- Pierwszeństwo mają okładki opublikowanych rozdziałów. Resztę uzupełniają wbudowane ilustracje OpenMoji
  (kot, pies, jabłko, ryba, ptak, banan), te same co w przykładowych danych.
- Naklejki są ozdobą: nie da się ich kliknąć, a czytnik ekranu je pomija.
- Ruch jest jeden i delikatny: naklejki raz „wskakują” przy wejściu. Przy `prefers-reduced-motion` go nie ma.
- Na wąskim ekranie (telefon pionowo) zostają 2 naklejki, tak jak w makiecie.
- OpenMoji ma licencję CC BY-SA 4.0. Ekran „Autorzy ilustracji” dostaje stały wpis o OpenMoji, niezależny od
  treści.
- Na dole ekranu jest jedna blada linijka „English dla pierwszaków · r4vk.org”. Link prowadzi do
  `https://r4vk.org`, otwiera się w nowej karcie i ma mały cel dotyku, żeby dziecko nie trafiło przypadkiem.
  Linijka jest tylko na ekranie startowym.

## Wdrożenie

- Wersja v0.2.0 i obraz jak w M5. Migracja uruchamia się przy starcie aplikacji.
- Po wdrożeniu jednorazowo dla słówek bez `text_pl` kolejkujemy `translate`. To jedno polecenie SQL w
  RUNBOOK, wykonane przez agenta za zgodą właściciela.
- „piórnik” poprawia właściciel w panelu przez „Popraw”: polski „piórnik”, angielski „pencil case”.

## Co zostaje wykonawcy

- Dokładny wygląd kart i tabelki. Mają pasować do obecnego `admin.css` i działać dotykiem na iPadzie.
- Dokładne brzmienie promptu tłumaczenia, w ramach reguł z sekcji Przepływ.
- Gdzie dokładnie w kolejności zadań kolejkuje się `find_images`/`generate_audio` po `translate`. Warunek:
  słówko z pustym `text` nie dostaje zadań obrazka ani nagrania.
