#!/usr/bin/env bash
# The whole library in three parts side by side:  bash tools/scenarios/all.sh 3000 [start]
n=$(( ${1:-3000} / 3 )); s=${2:-0}; t=$(mktemp -d); node -e "import('./tools/scenarios/catalogue.mjs').then((m)=>m.catalogue())"
node tools/scenarios/run.mjs $n --from $s > $t/1 & node tools/scenarios/run.mjs $n --from $((s+n)) --generated > $t/2 & node tools/scenarios/run.mjs $n --from $((s+2*n)) --generated > $t/3 & wait; cat $t/1 $t/2 $t/3; rm -rf $t
