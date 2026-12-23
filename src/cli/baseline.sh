#!/bin/sh
# Strength check at every level, about two minutes: sh src/cli/baseline.sh <folder for results>
# Each match writes its own file: on Windows, processes appending to one file overwrite each other.
D="$1"; mkdir -p "$D"; rm -f "$D"/m*.txt
run() { npx tsx src/cli/botMatch.ts "$1" "$2" "$3" "$4" $5 > "$D/m$1-$2-$4$5.txt" 2>&1 & }
for p in "1000 800" "1200 1000" "1400 1200" "1600 1400" "1800 1600" "2000 1800" "2200 2000" "1600 1200"; do run $p 45 1; done; wait
for p in "2400 2200" "2600 2400" "2700 2500" "2200 1800"; do run $p 60 1; run $p 60 2; done; wait
cat "$D"/m*.txt | npx tsx src/cli/matchTable.ts
