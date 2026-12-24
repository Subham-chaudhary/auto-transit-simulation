// node test_parking.js                      checks (small world, 0.2 s steps)
// node test_parking.js exp LOAD SEED [out]  one experiment row per management mode, world scale 1
// node test_parking.js sum out              table from the rows
// node test_parking.js cost MODE|off [load] speed with and without the parking system
const World2 = require('./world2.js'), Meso = require('./meso.js'), M = require('./micro2.js'), Parking = require('./parking.js');
const fs = require('fs');
const MODES = Parking.MODES;

function make(scale, load, seed, mode, detailed, opts = {}) {
  const W = World2.build({ seed: 1, scale }), m = new Meso(W, { seed, cap: Math.round(W.cities.reduce((n, c) => n + c.target, 0) * (opts.room || 1.1)) + 1000 });
  W.cities.forEach((c, i) => m.setTarget(i, Math.round(c.target * load)));
  m.fill();
  const H = detailed ? new M.Hybrid(W, m, {}) : { meso: m };
  const PK = mode === 'off' ? null : Parking.attach(H, { seed, mode, ...opts });
  return { W, m, H, PK };
}
const run = (H, seconds) => { for (let k = Math.round(seconds * 5); k > 0; k--) H.step ? H.step(0.2) : H.meso.step(0.2); };

let failed = 0;
const ok = (cond, text) => { if (!cond) { failed++; console.log('FAIL', text); } else console.log('ok  ', text); };
function accounts(m, PK) {
  let q = 0; for (let e = 0; e < m.W.E; e++) q += m.onEdge[e];
  if (q + m.inMicro !== m.count) return 'road count ' + (q + m.inMicro) + ' != ' + m.count;
  if (m.cap - m.nFree !== m.count + PK.off) return 'ids ' + (m.cap - m.nFree) + ' != ' + m.count + ' + ' + PK.off;
  let off = 0; for (let i = 0; i < m.cap; i++) if (m.cState[i] === 3) off++;
  if (off !== PK.off) return 'off ' + off + ' != ' + PK.off;
  const park = new Map(), plugs = new Map();
  for (const b of PK._internal.bookings.values()) { const t = b.res ? plugs : park; t.set(b.fac, (t.get(b.fac) || 0) + 1); }
  for (const f of PK.facilities) {
    if (f.occupied < 0 || f.held < 0 || f.occupied + f.held > f.bays) return 'bays at ' + f.name + ' ' + f.occupied + '+' + f.held + '/' + f.bays;
    if (f.busyFast < 0 || f.busyNormal < 0 || f.busyFast > f.fast - f.brokenFast || f.busyNormal > f.normal - f.brokenNormal) return 'chargers at ' + f.name;
    if ((park.get(f.id) || 0) > f.held || (plugs.get(f.id) || 0) !== f.coming) return 'bookings at ' + f.name;
  }
  return '';
}

function checks() {
  for (const mode of MODES) {
    const { W, m, H, PK } = make(0.1, 0.3, 1, mode, true);
    // detailed engine on a patch of the first city, so both engines carry searching and charging vehicles
    const set = new Set(), c = W.cities[0];
    for (let e = 0; e < W.E; e++) if (Math.hypot(W.nx[W.ea[e]] - c.x, W.ny[W.ea[e]] - c.y) < 700) set.add(e);
    let bad = '';
    for (let i = 0; i < 12 && !bad; i++) { if (i === 2) H.setZone(set); if (i === 9) H.setZone(new Set()); run(H, 50); bad = accounts(m, PK); }
    ok(!bad, mode + ': vehicles, bays, chargers and bookings add up ' + bad);
    const s = PK.stats;
    ok(s.parked > 100 && s.chargeStarted > 10 && s.searchMetres > 0, mode + `: parked ${s.parked}, charging sessions ${s.chargeStarted}`);
    if (mode === 'booking') ok(s.booked > 100, 'bookings made ' + s.booked);
  }
  { // step length does not matter
    const r = [0.2, 0.1].map(dt => { const { m, PK } = make(0.1, 0.12, 2, 'booking', false); for (let k = Math.round(400 / dt); k > 0; k--) m.step(dt); return JSON.stringify([PK.stats, m.count, PK.off]); });
    ok(r[0] === r[1], 'same result at 0.1 s and 0.2 s steps');
  }
  { // one watched vehicle, and the controls
    const { m, H, PK } = make(0.1, 0.12, 3, 'booking', true);
    run(H, 60);
    let v = 0; while (!(m.cState[v] === 1 && m.vtype[v] === 0)) v++;
    PK.setBattery(v, 20);
    const list = PK.options(v, { n: 4 });
    ok(list.length === 4 && list[0].free > 0, 'options listed');
    const place = list[0].id;
    ok(PK.book(v, place) && PK.facilities[place].held >= 1, 'booked');
    ok(PK.cancel(v) && !PK.bookingOf(v), 'cancelled');
    ok(PK.driveTo(v, place, { minutes: 30 }), 'sent there');
    let t = 0; while (PK.status(v).state !== 'parked' && t < 900) { run(H, 5); t += 5; }
    ok(PK.status(v).state === 'parked' && m.cState[v] === 3, 'parked after ' + t + ' s');
    ok(PK.leave(v) && m.cState[v] !== 3, 'left and carried on'); ok(!accounts(m, PK), 'still adds up ' + accounts(m, PK));
    let u = v + 1; while (!(m.cState[u] === 1 && m.vtype[u] === 0)) u++;
    PK.setBattery(u, 8);
    const st = PK.options(u, { charge: true, n: 1 })[0];
    ok(PK.driveTo(u, st.id, { charge: true, level: 0.6 }), 'sent to charge');
    t = 0; while (PK.status(u).state !== 'charging' && t < 1500) { run(H, 5); t += 5; }
    ok(PK.status(u).state === 'charging', 'charging after ' + t + ' s');
    PK.breakCharger(st.id, 20);
    ok(PK.facilities[st.id].busyFast + PK.facilities[st.id].busyNormal === 0 && !accounts(m, PK), 'all chargers broken, vehicles moved on ' + accounts(m, PK));
    PK.repair(st.id); PK.setOpen(place, false); run(H, 100);
    ok(!PK.facilities[place].held && !accounts(m, PK), 'closed place takes no bookings ' + accounts(m, PK));
    PK.addBays(place, 10); PK.addChargers(place, 2, 2); PK.setPrice(place, { park: 5 }); PK.setPower(150, 40); PK.setElectricShare(0, 0.5); PK.setOpen(place, true);
    run(H, 100);
    ok(!accounts(m, PK) && PK.overview().busiest.length === 5, 'management controls ' + accounts(m, PK));
    // the user's own car
    const V = H.V, a = V.places[0], b = V.places[30], alt = M.alternatives(V, [a.node, b.node], 33);
    H.sim.startTrip('car', alt[0].r, [b.node]); H.follow();
    const me = { m: null, c: H.sim.me }, go = PK.options(me, { n: 1 })[0];
    ok(PK.driveTo(me, go.id, { minutes: 1 }), 'own car sent to ' + go.name);
    let seen = false;
    for (let k = 0; k < 2400 && H.sim.me; k++) { run(H, 1); if (k % 2 === 0) H.follow(); if (PK.status(me).state === 'parked') seen = true; else if (seen) break; }
    ok(seen && PK.status(me).state === 'driving', 'own car parked for a minute and left');
  }
  console.log(failed ? failed + ' FAILED' : 'all passed');
  process.exitCode = failed ? 1 : 0;
}

const WARM = 900, MEASURE = 900;
function experiment(load, seed, out) {
  for (const mode of ['off', ...MODES]) {
    const t = Date.now(), { W, m, H, PK } = make(1, load, seed, mode, false);
    run(H, WARM);
    if (PK) PK.resetStats();
    const m0 = m.stats.metres;
    let vs = 0, peakOff = 0;
    for (let i = 0; i < MEASURE / 10; i++) { run(H, 10); vs += m.count * 10; if (PK) peakOff = Math.max(peakOff, PK.off); }
    const row = { load, seed, mode, kmh: (m.stats.metres - m0) / vs * 3.6, vehicles: Math.round(vs / MEASURE), wall: Math.round((Date.now() - t) / 1000) };
    if (PK) {
      const o = PK.overview(), s = PK.stats;
      Object.assign(row, { searchKm: o.searchVehicleKm, perSeeker: s.searchMetres / Math.max(1, s.seekers), searchS: o.averageSearchSeconds,
        chargeWaitS: o.averageChargeWaitSeconds, firstFull: s.firstFull / Math.max(1, s.seekers), chargeFirstFull: s.chargeFirstFull / Math.max(1, s.chargeSeekers),
        flat: s.ranFlat, seekers: s.seekers, noSpace: (s.noSpace + s.gaveUp) / Math.max(1, s.seekers), queuedEnd: o.queued, occupancy: o.occupied / o.bays, chargersBusy: o.charging / o.chargers, broken: accounts(m, PK) });
    }
    console.log(JSON.stringify(row));
    if (out) fs.appendFileSync(out, JSON.stringify(row) + '\n');
  }
}
function summary(file) {
  const rows = fs.readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse), by = new Map();
  for (const r of rows) { const k = r.load + ' ' + r.mode; if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
  const keys = ['searchKm', 'perSeeker', 'searchS', 'chargeWaitS', 'firstFull', 'chargeFirstFull', 'noSpace', 'flat', 'kmh', 'occupancy', 'chargersBusy'];
  console.log(['load mode', 'n', ...keys].join('\t'));
  for (const [k, l] of [...by].sort()) console.log([k, l.length, ...keys.map(x => l[0][x] === undefined ? '-' : +(l.reduce((s, r) => s + r[x], 0) / l.length).toFixed(3))].join('\t'));
  console.log('rows with accounting errors:', rows.filter(r => r.broken).length);
}
function cost(mode, load) {
  const { m, H, PK } = make(1, load, 1, mode, false, { room: 1.35 });
  run(H, 300);
  const t = process.cpuUsage().user, moves = m.stats.moves;
  run(H, 600);
  const s = (process.cpuUsage().user - t) / 1e6;
  console.log(mode, 'vehicles', m.count, 'off road', PK ? PK.off : 0, 'cpu s per 600 s', s.toFixed(1), 'road moves', m.stats.moves - moves, 'us per move', (s / (m.stats.moves - moves) * 1e6).toFixed(2));
}

const a = process.argv.slice(2);
if (a[0] === 'exp') experiment(+a[1], +a[2], a[3]);
else if (a[0] === 'sum') summary(a[1]);
else if (a[0] === 'cost') cost(a[1], +(a[2] || 1));
else checks();
