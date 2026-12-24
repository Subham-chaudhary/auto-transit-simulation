// node test_control.js [scale=.1] [load=1] [cycles=200]
const World2 = require('./world2.js'), Meso = require('./meso.js'), M = require('./micro2.js'), Control = require('./control.js');
const sc = +(process.argv[2] || .1), load = +(process.argv[3] || 1), cycles = +(process.argv[4] || 200), DT = .2;
let fails = 0; const check = (ok, what) => { if (!ok) { fails++; if (fails < 25) console.log('FAIL', what); } };
const W = (World2.build || World2.World2.build)({ seed: 1, scale: sc });
const make = attach => {
  const m = new Meso(W, { seed: 1 }); W.cities.forEach((c, i) => m.setTarget(i, Math.round(c.target * load)));
  const H = new M.Hybrid(W, m, {}), K = attach ? Control.attach(H) : null; m.fill(); m.step(200); return { m, H, K };
};
let seed = 7; const R = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n); };

if (process.argv[5]) { // one variant, timed alone
  const x = make(process.argv[5] === 'with'), l = [];
  for (let k = 0; k < 15; k++) { const t = process.cpuUsage(); for (let i = 0; i < 200; i++) x.H.step(DT); l.push(process.cpuUsage(t).user / 2e5); }
  console.log(l.sort((p, q) => p - q)[7]); process.exit(0);
}
{
  const one = v => +require('child_process').execFileSync(process.execPath, [__filename, sc, load, 0, v]).toString();
  const a = [], b = []; for (let k = 0; k < 3; k++) { a.push(one('plain')); b.push(one('with')); }
  const med = l => l.sort((x, y) => x - y)[1];
  console.log('step cpu ms plain', med(a).toFixed(3), 'with control', med(b).toFixed(3), 'added', ((med(b) / med(a) - 1) * 100).toFixed(1) + '%');
}

const { m, H, K } = make(true), S = H.sim, V = H.V;
const count = () => { let q = 0; for (let e = 0; e < W.E; e++) q += m.onEdge[e]; return q + m.inMicro; };
const conserve = where => {
  check(count() === m.count, where + ' count ' + count() + ' vs ' + m.count);
  const held = S.cars.filter(c => c.m >= 0).length + H.pending.length;
  check(held === m.inMicro, where + ' detailed ' + held + ' vs ' + m.inMicro);
};
const ids = () => { const l = []; for (let i = 0; i < m.cap; i++) if (m.cState[i]) l.push(i); return l; };
const unique = () => {
  const set = new Set(); let n = 0; for (const i of ids()) { set.add(K.plate(i)); n++; }
  for (const c of S.cars) if (!(c.m >= 0)) { set.add(K.plate({ m: -1, c })); n++; }
  check(set.size === n, 'duplicate numbers ' + (n - set.size)); return n;
};
const run = s => { for (let i = 0; i < s / DT; i++) H.step(DT); };
console.log('vehicles', m.count, 'unique', unique(), 'sample', K.plate(ids()[0]));

// ---- numbers and search ----
{
  const some = ids()[R(1000)], p = K.plate(some);
  check(/^(RK|CK|AG|MD|UJ|BL) \d\d [A-Z]{2} \d{4}$/.test(p), 'format ' + p);
  let t = Date.now(); const f = K.find(p.toLowerCase().replace(/ /g, '')); const t1 = Date.now() - t;
  check(f.length === 1 && f[0].ref.m === some, 'exact find');
  t = Date.now(); K.find('zzzz99'); const t2 = Date.now() - t;
  check(K.find(p.slice(-4)).length > 0, 'partial find'); check(K.find('').length === 0, 'empty find');
  console.log('find ms', t1, 'no match', t2);
}

// ---- random spectate / switch / release ----
const events = {}; K.onEvent = (t) => { events[t] = (events[t] || 0) + 1; };
const hitBy = { commanded: 0, others: 0 };
{ const cr = S.crash; S.crash = function (a, b, w) { hitBy[a.ctl || b.ctl ? 'commanded' : 'others']++; return cr.call(this, a, b, w); }; }
let joined = 0, asked = 0, refused = {}, errors = 0;
const places = W.places;
const tally = r => { if (r && !r.ok) refused[r.reason] = (refused[r.reason] || 0) + 1; return r; };
const commands = [
  () => K.addStop(places[R(places.length)].node, 0), () => K.addStop(places[R(places.length)].name),
  () => K.removeStop(0), () => K.moveStop(0, 1), () => K.setDestination(places[R(places.length)].node),
  () => K.setStops([places[R(places.length)].node, places[R(places.length)].node]), () => K.skipStop(), () => K.setStay(0, 3),
  () => { const r = K.routes(3); if (r.ok) return K.setRoute(R(r.routes.length)); return r; },
  () => { const e = K.info(); return K.routeVia(e ? e.route[Math.min(3, e.route.length - 1)] : 0); },
  () => K.setPreferredSpeed(10 + R(150)), () => K.setPreferredSpeed(null), () => K.setHurry(!R(2)), () => K.pullOver(), () => K.resume(),
  () => K.turnAround(), () => K.setLane(R(2)), () => K.setLane(null), () => K.setBattery(.5 + R(50) / 100),
  () => K.findFood(), () => K.findCharger(), () => K.findParking(), () => K.takeOver(), () => K.handBack(), () => K.acceptNextTrip()];
let own = 0, maxEdges = 0, maxCars = 0;
for (let i = 0; i < cycles; i++) {
  try {
    if (i % 40 === 0) { const a = places[R(places.length)].node, b = places[R(places.length)].node, al = M.alternatives(V, [a, b], 33); if (al.length) { S.startTrip('car', al[0].r, [b]); H.follow(); own++; } }
    const l = ids(), id = l[R(l.length)], plate = K.plate(id), r = K.spectate(i % 7 === 3 ? plate : id);
    check(r.ok, 'spectate ' + r.reason); asked++;
    run(1 + R(4));
    const info = K.info();
    if (K.spectated && K.spectated.c) joined++;
    if (info && K.spectated) check(info.number === plate && isFinite(info.distanceLeft) && isFinite(info.timeLeft), 'info ' + info.number + ' ' + plate);
    for (let k = 0; k < 4; k++) { tally(commands[R(commands.length)]()); run(DT * (1 + R(15))); K.info(); }
    if (i % 5 === 0) { tally(K.mine.addStop(places[R(places.length)].node, 0)); tally(K.mine.setPreferredSpeed(30)); }
    if (i % 3 === 0) K.release();
    maxEdges = Math.max(maxEdges, S.active.size); maxCars = Math.max(maxCars, S.cars.length);
    if (i % 10 === 0) { conserve('cycle ' + i); }
    if (i % 50 === 0) unique();
  } catch (x) { errors++; if (errors < 5) console.log(x.stack); }
}
K.release(); S.endTrip(); H.follow(); run(120); H.follow(); conserve('end'); unique();
console.log('cycles', asked, 'detailed object found', joined, 'errors', errors, 'own trips', own, 'max detailed roads', maxEdges, 'cars', maxCars, 'left active', S.active.size, 'events', events, 'crashes', S.st.crash);
console.log('refusals', refused);
console.log('crashes involving a commanded vehicle', hitBy.commanded, 'others', hitBy.others);
check(errors === 0, 'exceptions');

// ---- each control does what it says ----
const fresh = () => {
  for (let tries = 0; tries < 1500; tries++) {
    K.release(); const l = ids(), id = l[R(l.length)];
    if (m.vtype[id] !== 0) continue;
    K.spectate(id); run(3);
    const i = K.info();
    if (K.spectated && K.spectated.c && i.distanceLeft > 3000 && !K.spectated.c.hit && K.takeOver().ok) return K.spectated.c;
  }
  throw new Error('no vehicle to test');
};
const until = (f, s) => { for (let i = 0; i < s / DT; i++) { if (f()) return true; H.step(DT); } return f(); };
const got = {};
const t = (name, fn) => { try { got[name] = fn() ? 'ok' : 'FAIL'; } catch (x) { got[name] = 'THROW ' + x.message; } if (got[name] !== 'ok') fails++; };
S.startTrip('car', M.alternatives(V, [places[0].node, places[40].node], 33)[0].r, [places[40].node]); H.follow();
t('pull over', () => { const c = fresh(); K.pullOver(); const a = until(() => c.parked && c.ctl.pulled, 240); run(20); const still = c.parked && K.info().state === 'stopped at the side'; K.resume(); return a && still && until(() => !c.parked, 240) && (run(5), c.v > 0 || c.halt); });
t('preferred speed', () => { const c = fresh(); K.setPreferredSpeed(15); let v = 99; until(() => (v = Math.min(v, c.v), c.v * 3.6 <= 15.5 && c.v > 1), 90); run(10); return c.v * 3.6 <= 17; });
t('speed cap', () => { const c = fresh(); K.setPreferredSpeed(500); let bad = 0; for (let i = 0; i < 300; i++) { H.step(DT); if (c.v > V.edges[c.e].v * 1.25 + 4) bad++; } return bad < 30; });
t('add stop and arrive there', () => { const c = fresh(); const n = V.edges[c.r[Math.min(c.i + 4, c.r.length - 1)]].b; const r = K.addStop(n, 0); K.setStay(0, 2); return r.ok && c.stops[0] === n && until(() => c.gone || c.stops[0] !== n, 900) && !c.gone; });
t('reorder and remove', () => { const c = fresh(); const near = c.r.slice(c.i + 3, c.i + 12).map(k => V.edges[k].b); K.addStop(near[1], 0); K.addStop(near[3], 1); const a = K.info().stops.map(s => s.node); if (!K.moveStop(0, 1).ok) return false; const b = K.info().stops.map(s => s.node); K.removeStop(0); return b[0] === a[1] && K.info().stops.length === 2; });
t('route choice', () => { fresh(); const r = K.routes(3); if (!r.ok) return false; const want = r.routes[r.routes.length - 1].edges; return K.setRoute(r.routes.length - 1).ok && K.info().route[1] === want[1]; });
t('route through a road', () => { for (let i = 0; i < 10; i++) { fresh(); const k = K.routes(3); if (!k.ok) continue; const last = k.routes[k.routes.length - 1].edges, via = last[last.length >> 1]; const r = K.routeVia(via); if (r.ok) return K.info().route.includes(via); } return false; });
t('turn around', () => { for (let i = 0; i < 15; i++) { const c = fresh(), e = c.e; if (!K.turnAround().ok) continue; const rev = V.edges[e].rev; if (until(() => c.e === rev, 150)) return true; } return false; });
t('lane preference', () => { for (let i = 0; i < 15; i++) { const c = fresh(); if (V.edges[c.e].lanes < 2) continue; K.setLane(1); if (until(() => c.lane === 1, 40)) return true; } return false; });
t('charger and food and parking', () => { fresh(); const a = K.findCharger(); fresh(); const b = K.findFood(); fresh(); const d = K.findParking(); return a.ok && b.ok && d.ok; });
t('hand back keeps driving', () => { const c = fresh(); const r = K.handBack(); run(10); return r.ok && !c.ctl && (c.v >= 0) && m.cState[c.m >= 0 ? c.m : 0] !== undefined; });
t('arrival and next trip', () => { const c = fresh(), n = V.edges[c.r[Math.min(c.i + 3, c.r.length - 1)]].b, p = K.info().number; let done; K.onEvent = (ty, x, d) => { if (ty === 'arrived' && d.plate === p) done = true; else if (ty === 'removed') console.log(x); }; const rs = K.setStops([n]); if (!until(() => done, 900)) { console.log('dbg', rs, K.info(), c.s, c.v, c.e, c.i, c.r.length, c.stops, n, c.gone); return false; } if (!K.nextTrip() || !K.acceptNextTrip().ok) return false; run(30); return K.info().number === p; });
t('own car controls', () => { S.startTrip('car', M.alternatives(V, [places[5].node, places[60].node], 33)[0].r, [places[60].node]); H.follow(); K.release(); const no1 = K.plate(K.own()); run(20); const c = S.me; K.setPreferredSpeed(20); K.pullOver(); if (!until(() => c.parked, 240)) return false; K.resume(); if (!until(() => !c.parked, 240)) return false; S.startTrip('car', c.r.slice(c.i), c.stops); return K.plate(K.own()) === no1; });
t('refuses without throwing', () => [K.addStop(-5), K.addStop('nowhere at all'), K.removeStop(99), K.setPreferredSpeed(-1), K.setLane(9), K.setBattery(7), K.resume(), K.spectate('QQQQ'), K.routeVia('no such road')].every(r => r.ok === false && r.reason));
conserve('controls'); unique();
{ fresh(); run(30); const i = K.info(); console.log('sample info', JSON.stringify({ ...i, route: i.route.length, hears: i.hears.slice(0, 3) })); }
console.log(got);
console.log(fails ? 'FAILURES ' + fails : 'all checks passed', '| scale', sc, 'vehicles', m.count);
