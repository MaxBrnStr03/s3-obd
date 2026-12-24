#!/bin/sh
# Alle Tests, höchstens vier gleichzeitig: test/all.sh [ausgabe-ordner]
cd "$(dirname "$0")"; o=${1:-$(mktemp -d)}; mkdir -p "$o"; export o
{ echo "k kernel.test.mjs"; echo "x v3.test.mjs - ewinde"; echo "y v3.test.mjs ewinde"; for p in a b c d e f g h i; do echo "$p ui.test.mjs $p $o"; done; } | xargs -P 4 -L 1 sh -c 'n=$0; timeout 280 node "$@" >"$o/$n.txt" 2>&1 || echo "FAIL Teil $n"'
grep -hE -A1 "^FAIL|bestanden|rror" "$o"/?.txt | grep -v '^ok'
