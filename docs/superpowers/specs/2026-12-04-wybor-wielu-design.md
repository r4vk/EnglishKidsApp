# Wybór kilku rozdziałów i typów ćwiczeń (część dziecięca)

Data: 2026-12-04. Część wydania v0.2.0 (razem z M6). Zgoda właściciela: punkty 1–4 poniżej
zaproponowane w rozmowie, odpowiedź „Najpierw nowa funkcja”.

## Po co

Dziecko (albo rodzic obok) chce ćwiczyć słówka z kilku rozdziałów naraz i mieszać rodzaje ćwiczeń, zamiast
przechodzić jeden rozdział i jeden typ na raz. Sesja jest generowana ze słówek zaznaczonych rozdziałów.

## Zachowanie

1. **Rozdziały:** dotknięcie naklejki zaznacza ją albo odznacza (ptaszek, naklejka lekko uniesiona). Najwyżej
   3 rozdziały. Próba zaznaczenia czwartego: naklejka się potrząsa, nic się nie zmienia, bez tekstu do czytania.
   Gdy coś jest zaznaczone, pojawia się duży przycisk ▶ („Dalej”), który otwiera wybór ćwiczeń.
2. **Typy ćwiczeń:** to samo, bez limitu (1–9). ▶ („Zaczynamy”) uruchamia sesję.
3. **Sesja:** każde słówko wszystkich zaznaczonych rozdziałów pada co najmniej raz (spec 6.2; od v0.2.1
   poprawka po błędzie zalicza słówko). Każdy zaznaczony typ dostaje swój blok: gdy słówek jest za mało
   (małe rozdziały), idą jeszcze raz, tylko dla brakujących typów. Te same słówka (ten sam tekst) z dwóch
   rozdziałów liczą się raz. Typy zmieniają się blokami po ok. 4 słówka (jedna runda łączenia albo 4 pytania),
   po kolei według menu; przed każdym nowym typem gra jego polecenie. Jeden typ = dotychczasowe zachowanie.
4. **Gwiazdki:** ukończona sesja oznacza jako zrobione każdą parę (rozdział, typ), która w niej była, poza typami,
   w których padł choć jeden błąd (od v0.2.5, spec 6.2). Na
   ekranie ćwiczeń gwiazdka przy typie świeci, gdy ten typ jest zrobiony we wszystkich zaznaczonych rozdziałach.
5. **Pamięć wyboru:** zaznaczone rozdziały i typy trzyma tylko otwarta strona; nowe wejście zaczyna bez
   zaznaczeń (od v0.2.4, decyzja właściciela; wcześniej zapisywały się w `localStorage`, `ek.selection.v1`).
6. **Polecenia głosowe:** „Wybierz jeden rozdział albo kilka. Potem dotknij strzałki.” oraz „Wybierz
   ćwiczenia. Potem dotknij strzałki.”, nagrane jak pozostałe (OpenAI, od v0.2.1 głos fable jak słówka, tempo 1,1).

## Poza zakresem

Panel admina bez zmian. Brak limitu długości sesji poza liczbą słówek (3 rozdziały ≈ 30 słówek).

## Decyzje wykonawcy

- Dystraktory: najpierw słówka z zaznaczonych rozdziałów, potem rezerwa z pozostałych (jak dotąd).
- „Jeszcze raz” po nagrodzie powtarza ten sam wybór; „Ćwiczenia” wraca do wyboru typów tych rozdziałów.
