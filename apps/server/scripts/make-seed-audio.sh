#!/usr/bin/env bash
# Generuje nagrania wymowy dla seedu (głos en-gb, espeak-ng) — tylko do środowiska dev.
# Prawdziwą wymowę na PROD generuje pipeline AI (M4). Wymaga Dockera.
set -euo pipefail
cd "$(dirname "$0")/../seed-assets"
WORDS=(cat dog fish bird apple banana orange)
docker run --rm -v "$PWD:/out" -w /out alpine:3.22 sh -c "
  apk add --no-cache espeak-ng ffmpeg >/dev/null &&
  for w in ${WORDS[*]}; do
    espeak-ng -v en-gb -s 120 -w /tmp/\$w.wav \"\$w\" &&
    ffmpeg -loglevel error -y -i /tmp/\$w.wav -af loudnorm -ar 44100 -ac 1 -b:a 64k \$w.mp3
  done"
ls -la ./*.mp3
