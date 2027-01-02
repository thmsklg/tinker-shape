#!/bin/sh
# Copies the licence of every package in the app into a folder, as whoever passes the app on has to: scripts/licences.sh <folder>
set -e
for name in $(node -p "Object.keys(require('./package.json').dependencies).join(' ')"); do
  mkdir -p "$1/$name"
  find "node_modules/$name" -maxdepth 1 -iname 'licen[sc]e*' -type f -exec cp {} "$1/$name/" \;
done
