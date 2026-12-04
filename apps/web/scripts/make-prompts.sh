#!/usr/bin/env bash
# Generuje polskie polecenia głosowe części dziecięcej (espeak-ng, głos pl) do src/assets/prompts/.
# Uruchamiane ręcznie, pliki są commitowane. W M4 można przełączyć na TTS OpenAI bez zmian w aplikacji.
# Wymaga Dockera.
set -euo pipefail
cd "$(dirname "$0")/../src/assets/prompts"
cat > prompts.tsv <<'TSV'
pick-chapter	Wybierz rozdział.
pick-exercise	Wybierz ćwiczenie.
yes-no	Posłuchaj. Czy to słowo pasuje do obrazka?
snd-img	Posłuchaj i dotknij obrazka.
snd-txt	Posłuchaj i dotknij napisu.
img-txt	Popatrz na obrazek i dotknij pasującego napisu.
txt-img	Popatrz na napis i dotknij pasującego obrazka.
pick-sound	Posłuchaj głośników i wybierz ten, który pasuje.
match-img-txt	Połącz obrazki z napisami.
match-img-snd	Posłuchaj głośników i połącz je z obrazkami.
bravo	Brawo!
TSV
docker run --rm -v "$PWD:/out" -w /out alpine:3.22 sh -c '
  apk add --no-cache espeak-ng ffmpeg >/dev/null &&
  while IFS="	" read -r id text; do
    espeak-ng -v pl -s 140 -w "/tmp/$id.wav" "$text" &&
    ffmpeg -nostdin -loglevel error -y -i "/tmp/$id.wav" -af loudnorm -ar 44100 -ac 1 -b:a 64k "$id.mp3"
  done < prompts.tsv'
rm prompts.tsv
ls -la ./*.mp3
