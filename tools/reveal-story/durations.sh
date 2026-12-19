#!/bin/sh
# Writes src/client/film/reveal-durations.json: each reveal voice's length in seconds, from content/secret/media/end-*.mp3.
cd "$(dirname "$0")/../.." && { echo '{'; for f in content/secret/media/end-*.mp3; do id=$(basename "$f" .mp3); d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f"); printf ' "%s": %.2f,\n' "$id" "$d"; done | sed '$ s/,$//'; echo '}'; } > src/client/film/reveal-durations.json
