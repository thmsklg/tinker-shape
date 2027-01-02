#!/bin/sh
# Starts Knubbel. Designs are kept as files in DATA_DIR.
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo 'Knubbel needs Node.js 22 or newer: https://nodejs.org'; exit 1; }
share="$HOME/.local/share"
# The app was called TinkerShape before. Who already has designs there keeps that folder.
if [ -z "$DATA_DIR" ] && [ ! -d "$share/knubbel" ] && [ -d "$share/tinker-shape" ]; then DATA_DIR="$share/tinker-shape"; fi
export PORT="${PORT:-8080}" DATA_DIR="${DATA_DIR:-$share/knubbel}"
echo "Open http://localhost:$PORT"
exec node server.mjs
