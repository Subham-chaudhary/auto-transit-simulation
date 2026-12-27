go(){ for l in $2; do echo "hold $1 load $l"; timeout 2400 node test_full.js $l '[[10,60],[150,200]]' "{\"hold\":$1}" 2>&1 | grep load | cut -c1-280; done; }
go 0.2 ".3 .4 .6" > $1/h2.txt & go 0.4 ".3 .4 .6" > $1/h4.txt & wait; cat $1/h2.txt $1/h4.txt
