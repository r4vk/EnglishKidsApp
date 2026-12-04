# Runbook produkcji

Wszystko w `/srv/englishkids` na serwerze. Nazwa projektu Compose pochodzi z `name:` w pliku, więc nie podawaj `-p`.
**Nigdy `docker compose down -v`.** Dane są w bazie i w `./media`, nie w wolumenach, ale ta zasada obowiązuje bez
wyjątków.

## Wydanie nowej wersji

1. `git tag -a vX.Y.Z -m vX.Y.Z && git push origin vX.Y.Z`, poczekaj na job `image` w CI.
2. Na serwerze: w `docker-compose.yml` podmień tag w linii `x-image` (jedno miejsce).
3. `docker compose pull && docker compose up -d`, potem `curl -s http://127.0.0.1:8003/healthz`
   (`version` i `build_sha` muszą być nowe).

Otwarte strony dzieci same przejdą na nową wersję. Service worker pobiera nową powłokę, a brakujący stary
fragment kodu przeładowuje stronę raz.

## Rollback

Przywróć poprzedni tag w `x-image` i wykonaj `docker compose up -d`. Migracje są tylko dodające; jeśli wydanie
miało migrację niezgodną wstecz, napisze o tym jego opis i trzeba odtworzyć bazę z backupu.

## Logi i stan

```bash
docker compose ps
docker compose logs --tail=200 app
docker compose logs --tail=200 worker
```

Kolejka i wydatki AI: baner w panelu (`/admin`) albo `GET /api/admin/ai`. Worker zatrzymuje nowe zadania, gdy
wydatki w miesiącu (UTC) dojdą do `EK_MONTHLY_BUDGET_USD`. Podniesienie limitu: edycja `.env.prod`, potem
`docker compose up -d`.

## Wymiana klucza OpenAI

```bash
cd /srv/englishkids
read -rs KEY && printf '%s' "$KEY" | sudo tee secrets/openai_api_key >/dev/null && unset KEY
sudo chown 1000:1000 secrets/openai_api_key && sudo chmod 600 secrets/openai_api_key
docker compose up -d --force-recreate app worker
```

Stary klucz unieważnij w panelu OpenAI dopiero po restarcie.

## Odtworzenie z backupu

1. `docker compose stop app worker`
2. Skopiuj dump z NAS na serwer, potem:
   `docker exec -i POSTGRES_CONTAINER pg_restore -U postgres --clean --if-exists -d englishkids_prod < englishkids_prod-<stamp>.dump`
3. Media: `sudo rsync -a <nas>/englishkids/media/ /srv/englishkids/media/` i `sudo chown -R 1000:1000 /srv/englishkids/media`.
4. `docker compose start app worker`, sprawdź `/healthz` i stronę główną.

## Awaria workera

Zadanie przerwane restartem po 10 minutach wraca do kolejki. Po trzech próbach słówko dostaje status „błąd”,
a w panelu jest przycisk „Ponów”. Częste błędy OpenAI (`OpenAI 401`) oznaczają zły albo unieważniony klucz:
zobacz „Wymiana klucza OpenAI”.
