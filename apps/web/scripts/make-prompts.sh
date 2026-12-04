#!/usr/bin/env bash
# Generuje polskie polecenia głosowe części dziecięcej głosem OpenAI (gpt-4o-mini-tts) do src/assets/prompts/.
# Uruchamia ręcznie właściciel, pliki są commitowane. Wymaga OPENAI_API_KEY w środowisku, curl i Dockera
# (ffmpeg w kontenerze wyrównuje głośność). Klucz idzie tylko w nagłówku żądania, nigdzie nie jest zapisywany.
#   OPENAI_API_KEY=… apps/web/scripts/make-prompts.sh
# Głos i model można zmienić: EK_PROMPTS_TTS_VOICE (domyślnie coral), EK_PROMPTS_TTS_MODEL.
set -euo pipefail
: "${OPENAI_API_KEY:?Ustaw OPENAI_API_KEY (klucz OpenAI) w środowisku}"
MODEL="${EK_PROMPTS_TTS_MODEL:-gpt-4o-mini-tts}"
VOICE="${EK_PROMPTS_TTS_VOICE:-coral}"
INSTRUCTIONS="Mów po polsku, ciepło, wyraźnie i spokojnie, jak nauczycielka do sześcioletniego dziecka."

cd "$(dirname "$0")/../src/assets/prompts"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

while IFS="	" read -r id text; do
  printf '{"model":"%s","voice":"%s","input":"%s","instructions":"%s","response_format":"wav"}' \
    "$MODEL" "$VOICE" "$text" "$INSTRUCTIONS" > "$work/body.json"
  # The key goes through stdin, so it does not show up in the process list.
  printf 'Authorization: Bearer %s\n' "$OPENAI_API_KEY" |
    curl --silent --show-error --fail -H @- -H "Content-Type: application/json" \
      --data-binary @"$work/body.json" -o "$work/$id.wav" https://api.openai.com/v1/audio/speech
  echo "$id"
done <<'TSV'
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

docker run --rm -v "$work:/in:ro" -v "$PWD:/out" alpine:3.22 sh -c '
  apk add --no-cache ffmpeg >/dev/null &&
  for f in /in/*.wav; do
    id=$(basename "$f" .wav)
    ffmpeg -nostdin -loglevel error -y -i "$f" -af loudnorm -ar 44100 -ac 1 -b:a 64k "/out/$id.mp3"
  done'
ls -la ./*.mp3
