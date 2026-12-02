#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js 18+ is required. Download from https://nodejs.org"
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "Installing dependencies for the first time..."
  npm install
fi

URL="http://localhost:3000"
echo "Starting Zoomix Studio at $URL ..."

(
  for i in $(seq 1 60); do
    if curl -s -o /dev/null "$URL" 2>/dev/null; then
      if command -v open >/dev/null 2>&1; then
        open "$URL"
      elif command -v xdg-open >/dev/null 2>&1; then
        xdg-open "$URL"
      fi
      break
    fi
    sleep 0.5
  done
) &

npm run dev
