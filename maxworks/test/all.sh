#!/bin/sh
# Alle Tests parallel: test/all.sh [ausgabe-ordner]
cd "$(dirname "$0")"; o=${1:-$(mktemp -d)}; mkdir -p "$o"
node kernel.test.mjs >"$o/k.txt" 2>&1 &
for p in a b c d e f; do timeout 170 node ui.test.mjs $p "$o" >"$o/$p.txt" 2>&1 & done; wait
grep -hE -A1 "FAIL|bestanden|rror" "$o"/[kabcdef].txt | grep -v '^ok'
