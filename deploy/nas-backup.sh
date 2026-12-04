#!/bin/sh
# shellcheck disable=SC2086 # SSH_OPTS is split into words on purpose
# Backup PROD -> NAS, model pull: NAS łączy się z serwerem, serwer nie zna NAS.
# Uruchamiany na NAS przez harmonogram zadań (np. codziennie 03:30).
#
# Raz, na NAS:
#   1. ssh-keygen -t ed25519 -f "$HOME/backups/.ssh/prod-backup" -N ""
#   2. klucz publiczny dopisany do ~/.ssh/authorized_keys użytkownika SSH_USER na serwerze
#   3. mkdir -p "$DEST_DIR/media"
#   4. uzupełnij PROD_HOST i PG_CONTAINER poniżej (albo podaj je w środowisku zadania)
#
# Baza: pg_dump (format custom, wejście dla pg_restore), retencja RETENTION_DAYS dni.
# Media: rsync bez --delete. Pliki mają nazwy z hashem treści i się nie zmieniają, więc kopia tylko rośnie.
set -eu

PROD_HOST="${PROD_HOST:-CHANGE_ME}"
SSH_USER="${SSH_USER:-ubuntu}"
SSH_KEY="${SSH_KEY:-$HOME/backups/.ssh/prod-backup}"
DEST_DIR="${DEST_DIR:-$HOME/backups/englishkids}"
PG_CONTAINER="${PG_CONTAINER:-CHANGE_ME}"
DB_NAME="${DB_NAME:-englishkids_prod}"
MEDIA_DIR="${MEDIA_DIR:-/srv/englishkids/media}"
RETENTION_DAYS="${RETENTION_DAYS:-7}"

for v in "$PROD_HOST" "$PG_CONTAINER"; do
  [ "$v" != "CHANGE_ME" ] || { echo "Ustaw PROD_HOST i PG_CONTAINER" >&2; exit 1; }
done

STAMP=$(date '+%Y-%m-%d_%H-%M-%S')
REMOTE_TMP="/tmp/$DB_NAME-$STAMP.dump"
DUMP="$DEST_DIR/$DB_NAME-$STAMP.dump"

# accept-new: zadanie z harmonogramu ma własne (puste) known_hosts — bez tego pierwszy przebieg utknie na pytaniu.
SSH_OPTS="-i $SSH_KEY -o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=accept-new"
SSH="ssh $SSH_OPTS $SSH_USER@$PROD_HOST"

# 1. dump w kontenerze Postgresa; na serwerze plik żyje tylko na czas transferu
$SSH "docker exec $PG_CONTAINER pg_dump -U postgres --format=custom $DB_NAME > $REMOTE_TMP"
scp $SSH_OPTS "$SSH_USER@$PROD_HOST:$REMOTE_TMP" "$DUMP"
$SSH "rm -f $REMOTE_TMP"
[ -s "$DUMP" ] || { echo "BACKUP FAILED: pusty dump" >&2; exit 1; }

# 2. media (obrazki webp, nagrania mp3)
mkdir -p "$DEST_DIR/media"
rsync -a -e "ssh $SSH_OPTS" "$SSH_USER@$PROD_HOST:$MEDIA_DIR/" "$DEST_DIR/media/"

# 3. retencja dumpów
find "$DEST_DIR" -maxdepth 1 -name "$DB_NAME-*.dump" -mtime +$((RETENTION_DAYS - 1)) -delete

echo "OK: $DUMP ($(du -h "$DUMP" | cut -f1)), media: $(find "$DEST_DIR/media" -type f | wc -l) plików"
