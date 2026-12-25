#!/bin/sh
# full-map comparison, two at a time: cmp.sh <out folder>
run(){ for l in $1; do for a in '{}' '{"humans":1,"hear":0,"junction":"signals"}'; do echo "$l $a"; timeout 2400 node test_full.js $l '[[10,60],[150,200]]' "$a" 2>&1 | grep load | cut -c1-300; done; done; }
run ".4 .5" > $1/ga.txt & run ".3 .6" > $1/gb.txt & wait; cat $1/gb.txt $1/ga.txt
