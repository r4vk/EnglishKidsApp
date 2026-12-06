# Instalacja produkcji

Aplikacja działa na serwerze, na którym są już Docker, współdzielony kontener Postgresa w sieci `r4vk-prod-net`
i `cloudflared` jako usługa systemowa. Ruch z internetu wchodzi tylko przez Cloudflare Tunnel; port aplikacji
słucha na `127.0.0.1`. W tym pliku są wyłącznie placeholdery: `PROD_HOST`, `POSTGRES_CONTAINER`, `ADMIN_EMAIL`,
`TEAM`, `HOSTNAME`.

Kolejność: obraz → baza → katalog stosu → sekret → tunel i Access → start → sprawdzenie → backup.

## 1. Obraz

Obraz buduje CI z tagu `v*` (`ghcr.io/r4vk/englishkidsapp:vX.Y.Z`, amd64 + arm64). Wydanie:

```bash
git tag -a v0.1.0 -m "v0.1.0" && git push origin v0.1.0
```

Poczekaj, aż job `image` w GitHub Actions się zakończy. Pakiet w GHCR jest publiczny razem z repo; jeśli
nie jest, zaloguj serwer: `docker login ghcr.io` (token z uprawnieniem `read:packages`).

## 2. Baza i rola

Hasło generuj na serwerze i wpisz tylko do `.env.prod` (krok 3), nigdzie indziej:

```bash
PW=$(openssl rand -hex 24)
docker exec -i POSTGRES_CONTAINER psql -U postgres -v ON_ERROR_STOP=1 \
  -c "CREATE ROLE englishkids LOGIN PASSWORD '$PW';" \
  -c "CREATE DATABASE englishkids_prod OWNER englishkids;"
```

Rola jest właścicielem bazy, bo aplikacja przy starcie sama uruchamia migracje.

## 3. Katalog stosu

```bash
sudo mkdir -p /srv/englishkids/media /srv/englishkids/secrets
sudo chown "$USER": /srv/englishkids /srv/englishkids/secrets   # stos, .env.prod i katalog sekretów: administrator
sudo chown 1000:1000 /srv/englishkids/media                     # uid użytkownika `node` w obrazie
chmod 700 /srv/englishkids/secrets
cd /srv/englishkids
# z repo: deploy/docker-compose.prod.yml → docker-compose.yml, deploy/.env.prod.example → .env.prod
chmod 600 .env.prod
```

W `.env.prod` ustaw `EK_DATABASE_URL` (hasło `$PW` z kroku 2, host `POSTGRES_CONTAINER`) i `EK_ADMIN_EMAILS`.
`EK_CF_ACCESS_*` uzupełnisz w kroku 5.

## 4. Klucz OpenAI (Docker secret)

Klucz wpisuje właściciel, ręcznie. `read -rs` nie pokazuje go na ekranie ani w historii powłoki:

```bash
cd /srv/englishkids
read -rs KEY && printf '%s' "$KEY" | sudo tee secrets/openai_api_key >/dev/null && unset KEY
sudo chown 1000:1000 secrets/openai_api_key && sudo chmod 600 secrets/openai_api_key
```

Klucz jest potrzebny tylko workerowi. Bez niego da się uruchomić samą aplikację (`docker compose up -d app`):
dzieci i panel działają, a zadania AI czekają w kolejce, aż worker wystartuje z kluczem.

Worker widzi go jako plik `/run/secrets/openai_api_key` (`EK_OPENAI_API_KEY_FILE`). Nie ma go w
`docker inspect` ani w zmiennych środowiskowych. Wymiana klucza: RUNBOOK.md.

## 5. Tunel i Cloudflare Access

1. Tunel (Zero Trust → Networks → Tunnels → tunel serwera → Public hostnames): `HOSTNAME` → `http://localhost:8003`.
   Wpis musi stać przed regułą catch-all. Rekord DNS `HOSTNAME` (CNAME na `<tunnel-id>.cfargotunnel.com`,
   proxied) Cloudflare dodaje przy zapisie.
2. Access (Zero Trust → Access → Applications → Self-hosted): domena `HOSTNAME`, ścieżki `admin` i `api/admin`.
   Polityka Allow z regułą Emails: `ADMIN_EMAIL` (ta sama lista co `EK_ADMIN_EMAILS`).
3. Z ustawień aplikacji Access skopiuj **Application Audience (AUD) Tag** do `EK_CF_ACCESS_AUD`, a domenę zespołu
   (`TEAM.cloudflareaccess.com`, bez `https://`) do `EK_CF_ACCESS_TEAM_DOMAIN`. Domenę widać też w przekierowaniu:
   `curl -sI https://HOSTNAME/admin | grep -i location`.
4. Zero Trust → Settings → Authentication: musi być włączona choć jedna metoda logowania (np. One-time PIN).

Bez `EK_CF_ACCESS_*` aplikacja też wystartuje, ale panel admina jest zamknięty (`/api/admin` → 503
`admin_not_configured`), a część dziecięca działa. Po uzupełnieniu wartości: `docker compose up -d`.

Aplikacja sama sprawdza podpis tokenu Access (`Cf-Access-Jwt-Assertion`). Bez ważnego tokenu z właściwym AUD
`/api/admin` odpowiada 401, nawet z pominięciem Cloudflare.

## 6. Start

```bash
cd /srv/englishkids
docker compose pull
docker compose up -d
docker compose ps          # app: healthy, worker: running
docker compose logs worker # "englishkids worker 0.2.5 started (openai, budget $5/month)"
```

Produkcja startuje pusta: treści dodaje się w panelu. Przykładowe rozdziały z repo to treść demonstracyjna;
`seed` odmawia na prod bez `--allow-prod`.

## 7. Sprawdzenie

```bash
curl -s http://127.0.0.1:8003/healthz   # {"env":"prod","db":"ok",...}
curl -sI https://HOSTNAME/              # 200
curl -sI https://HOSTNAME/admin         # 302 do logowania Access
curl -s -o /dev/null -w '%{http_code}\n' https://HOSTNAME/api/admin/chapters   # 302/401, nigdy 200
```

Potem zaloguj się do `/admin`, dodaj rozdział i słówko. Po chwili worker powinien pokazać kandydatów obrazków
i nagranie.

## 8. Backup

`deploy/nas-backup.sh` uruchamiaj na NAS z harmonogramu, codziennie. Instrukcja jest w nagłówku skryptu. Skrypt
robi dump bazy `englishkids_prod` (7 dni retencji) i przyrostową kopię `/srv/englishkids/media`. Odtwarzanie
opisuje RUNBOOK.md.
