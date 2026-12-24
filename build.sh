python3 - <<'P'
open('index.html','w').write(open('page.html').read().replace('/*SIM*/',open('sim.js').read()))
P
