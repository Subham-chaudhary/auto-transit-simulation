// node test_taxi.js            checks (small world, 0.2 s steps)
// node test_taxi.js exp  <scale> <load> <seed> <arm>   one experiment run, prints one JSON line
// node test_taxi.js cost <on|off>                      step cost at 320,000 vehicles
const World2 = require('./world2.js'), Meso = require('./meso.js'), M = require('./micro2.js'), Taxi = require('./taxi.js');
function make(scale, load, seed) {
  const W = (World2.build || World2.World2.build)({ seed: 1, scale }), m = new Meso(W, { seed });
  W.cities.forEach((c, i) => m.setTarget(i, Math.round(c.target * load)));
  m.fill();
  return { W, m, H: new M.Hybrid(W, m, {}) };
}
const run = (H, s, dt = 0.2) => { for (let k = Math.round(s / dt); k > 0; k--) H.step(dt); };
const ARMS = { none: null, near: { network: false }, net: {}, nearShare: { network: false, shared: true }, netShare: { shared: true } };

const [mode, ...a] = process.argv.slice(2);
if (mode === 'exp') {
  const [scale, load, seed] = a.map(Number), arm = a[3], { m, H } = make(scale, load, seed);
  // "none": no fleet at all, for the effect on other traffic
  const rate = +process.env.RATE || undefined;
  const TX = ARMS[arm] && Taxi.attach(H, { seed, ...(rate && { ratePerVehicle: rate }), ...ARMS[arm] });
  const t0 = Date.now();
  run(H, 900, 1);
  if (TX) TX.resetStats();
  const km0 = m.stats.metres;
  run(H, 1800, 1);
  const s = TX ? TX.stats() : {};
  let r = 0, n = 0;
  for (let e = 0; e < H.W.E; e++) if (m.onEdge[e]) { r += m.edgeSpeedRatio(e) * m.onEdge[e]; n += m.onEdge[e]; }
  console.log(JSON.stringify({ arm, load, seed, rate, vehicles: m.count, onRoad: n, speedRatio: r / n,
    allKm: (m.stats.metres - km0) / 1000, ...s, secs: (Date.now() - t0) / 1000 }));
} else if (mode === 'cost') {
  const { m, H } = make(1, 320000 / 320000, 1);
  const TX = a[0] === 'on' && Taxi.attach(H, { seed: 1, shared: true });
  run(H, 300);
  let own = 0;
  if (TX) { const f = TX._second.bind(TX); TX._second = n => { const c = process.hrtime.bigint(); f(n); own += Number(process.hrtime.bigint() - c) / 1e6; }; }
  const t0 = process.cpuUsage();
  run(H, 300);
  const u = process.cpuUsage(t0);
  console.log(a[0], 'vehicles', m.count, 'cpu ms per simulated second', ((u.user + u.system) / 1000 / 300).toFixed(2), 'dispatch ms', (own / 300).toFixed(2), TX ? JSON.stringify(TX.stats()) : '');
} else {
  let fails = 0;
  const check = (ok, what) => { if (!ok) { fails++; console.log('FAIL', what); } else console.log('ok  ', what); };
  const conserve = (m, H, TX) => {
    let q = 0; for (let e = 0; e < H.W.E; e++) q += m.onEdge[e];
    const detailed = H.sim.cars.filter(c => c.m >= 0).length + H.pending.length;
    return q + m.inMicro + TX.offRoad === m.count && detailed === m.inMicro && m.stats.spawned - m.stats.arrived - m.stats.gaveUp === m.count &&
      TX.v.every(x => m.cState[x.car] !== 0) && TX.v.filter(x => x.parked).length === TX.offRoad;
  };
  {
    const { W, m, H } = make(0.1, 0.3, 2), before = m.count;
    const TX = Taxi.attach(H, { seed: 3, shared: true });
    const fleet = TX.v.map(x => x.car);
    check(TX.v.length > 0 && m.count === before, 'fleet of ' + TX.v.length + ' from existing vehicles, none added');
    check(fleet.every(c => H.classOf(c) === (m.vtype[c] ? 'auto' : 'taxi')), 'vehicle classes');
    // detailed zone over the busiest station, so vehicles drop off and pull out in both engines
    const hub = W.places.find(p => p.kind === 'station').node, Z = new Set();
    for (let e = 0; e < W.E; e++) if (Math.hypot(W.nx[W.ea[e]] - W.nx[hub], W.ny[W.ea[e]] - W.ny[hub]) < 400) Z.add(e);
    H.setZone(Z);
    let good = true, detailedSeen = 0, pulledOut = 0;
    const enter = H.enter.bind(H);
    H.enter = (car, k) => { const off = m.cState[car] === 2 && TX.isFleet(car) && TX.v[TX.index[car]].parked; const ok = enter(car, k); if (off && ok) pulledOut++; return ok; };
    for (let i = 0; i < 60; i++) {
      run(H, 30);
      detailedSeen = Math.max(detailedSeen, H.sim.cars.filter(c => c.m >= 0 && TX.isFleet(c.m)).length);
      if (!conserve(m, H, TX)) good = false;
    }
    check(good, 'vehicle conservation every 30 s for 30 min, with a detailed zone');
    check(detailedSeen > 0 && pulledOut > 0, 'fleet in detailed zone (peak ' + detailedSeen + ', pulled out ' + pulledOut + ' times)');
    const s = TX.stats();
    check(s.picked > 50 && s.served > 0.3 && s.shared > 0, 'rides: ' + JSON.stringify({ picked: s.picked, served: +s.served.toFixed(2), wait: Math.round(s.waitAvg), shared: s.shared }));
    H.setZone(new Set());
    run(H, 30);
    check(conserve(m, H, TX), 'conservation after leaving the zone');
    check(TX.v.length === fleet.length && fleet.every((c, i) => TX.v[i].car === c), 'same vehicles keep their identity, fleet size fixed');
    // the user's ride
    const c0 = TX.points[0].nodes;
    const q = TX.quote(c0[0], c0[5]);
    const ride = TX.requestRide(c0[0], c0[5]);
    check(q.price > 0 && q.waitS !== null && ride && TX.status(ride.id).ref, 'quote and request: ' + JSON.stringify(q));
    const seen = new Set();
    for (let i = 0; i < 900 && TX.status(ride.id).status !== 'done'; i++) { run(H, 2); seen.add(TX.status(ride.id).status); }
    check(seen.has('riding') && TX.status(ride.id).status === 'done', 'user ride goes ' + [...seen].join(', '));
    const r2 = TX.requestRide(c0[2], c0[9]), v = TX.status(r2.id).ref;
    run(H, 10);
    check(TX.cancel(r2.id) && TX.status(r2.id).status === 'cancelled' && (!v || TX.v[TX.index[v.m]].plan.every(p => p.ride.id !== r2.id)), 'cancel');
    check(TX.events.some(e => e.type === 'pickup' && e.t > 0 && e.ride === ride.id), 'events carry times');
    m.closeEdge(W.outList[W.outStart[hub]], true);
    run(H, 300);
    check(conserve(m, H, TX), 'conservation with a closed road');
  }
  {
    const trace = dt => {
      const { m, H } = make(0.05, 0.3, 5), TX = Taxi.attach(H, { seed: 9, shared: true });
      run(H, 600, dt);
      return JSON.stringify([TX.stats(), m.stats.moves]);
    };
    const x = trace(0.2);
    check(x === trace(0.2), 'same seed, same result');
    check(x === trace(0.1), 'same result at 0.1 s and 0.2 s steps');
  }
  console.log(fails ? fails + ' failed' : 'all passed');
  process.exitCode = fails ? 1 : 0;
}
