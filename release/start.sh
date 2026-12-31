#!/bin/sh
# Starts TinkerShape. Designs are kept as files in DATA_DIR.
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo 'TinkerShape needs Node.js 22 or newer: https://nodejs.org'; exit 1; }
export PORT="${PORT:-8080}" DATA_DIR="${DATA_DIR:-$HOME/.local/share/tinker-shape}"
echo "Open http://localhost:$PORT"
exec node server.mjs
