#!/usr/bin/env bash
# Record tutorial events from the dev server.
# Usage: npm run dev & ./scripts/record-tutorial.sh
set -euo pipefail

URL="${1:-http://localhost:5173/tutorial/record}"
OUT="src/lib/tutorial/tutorialEvents.json"

echo "Recording tutorial events from $URL..."
curl -sf "$URL" > "$OUT"
echo "Saved $(wc -c < "$OUT" | tr -d ' ') bytes to $OUT"
echo "Events: $(python3 -c "import json; print(len(json.load(open('$OUT'))))")"
