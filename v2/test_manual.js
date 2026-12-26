// node test_manual.js [scale=.05]
const World2 = require('./world2.js'), Meso = require('./meso.js'), M = require('./micro2.js');
const sc = +(process.argv[2] || .05);
// the same hash micro2.js uses to pick who is human
const hash = (a, b) => { let h = Math.imul(a + 1, 73856093) ^ Math.imul(b + 1, 19349663); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
let fails = 0; const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const W = (World2.build || World2.World2.build)({ seed: 1, scale: sc });

// the same busy patch of road for each setting
const make = cfg => {
  const m = new Meso(W, { seed: 1 }); W.cities.forEach((c, i) => m.setTarget(i, Math.round(c.target * .6))); m.fill(); m.step(200);
  const H = new M.Hybrid(W, m, cfg), V = H.V, a = V.places[0], b = V.places[40];
  H.sim.startTrip('bike', M.alternatives(V, [a.node, b.node], 33)[0].r, [b.node]); H.follow();
  for (let k = 0; k < 600; k++) { H.step(.1); if (k % 5 === 0) H.follow(); }
  return H.sim;
};
const state = S => JSON.stringify([S.st, S.cars.map(c => [c.id, c.kind, c.e, c.s, c.v, !!c.human, !!c.prio])]);
const share = l => l.filter(c => c.human).length / l.length;
const others = S => S.cars.filter(c => !c.mine), bikes = S => others(S).filter(c => c.kind === 'bike'), rest = S => others(S).filter(c => c.kind !== 'bike');

for (const humans of [0, .5]) {
  const plain = make({ humans }), off = make({ humans, manual: [] });
  check(state(plain) === state(off), 'off is the same as not set, humans ' + humans);
  // the rule as it was before the switch
  check(others(off).every(c => !!c.human === hash(c.id, 77) < humans), 'off keeps the old rule, humans ' + humans);
}
const none = make({ manual: ['bike'] });
check(bikes(none).length > 20 && rest(none).length > 20, 'enough vehicles: ' + bikes(none).length + ' two-wheelers, ' + rest(none).length + ' others');
check(bikes(none).every(c => c.human), 'on: every two-wheeler is ridden by a person');
check(!rest(none).some(c => c.human), 'on, humans 0: nobody else drives');
check(!none.me.human && !none.isHuman(none.me), "on: the user's own two-wheeler is not human-driven");
const half = make({ manual: ['bike'], humans: .5 }), s = share(rest(half));
check(bikes(half).every(c => c.human) && s > .35 && s < .65, 'on, humans 50%: ' + Math.round(s * 100) + '% of the others');
check(!half.me.human, 'on, humans 50%: own vehicle not human');
for (const k of ['car', 'auto', 'bus', 'truck']) {
  const S = make({ manual: [k] }), own = others(S).filter(c => c.kind === k);
  check(own.length && own.every(c => c.human) && !others(S).some(c => c.kind !== k && c.human), 'only ' + k + ': ' + own.length + ' driven by people, nobody else');
}
const all = make({ manual: ['car', 'auto', 'bus', 'truck', 'bike'] });
check(others(all).every(c => c.human) && !all.me.human, 'every kind ticked: everyone but the user\'s own vehicle');
console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
