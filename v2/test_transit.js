// Public transport tests and experiment. Run from v2/.
//   node test_transit.js                              checks (small world)
//   node test_transit.js run <scale> <load> <seed> <none|hold|prio|both>   one experiment run, prints a JSON line
//   node test_transit.js table <file with JSON lines>  summary table
'use strict';
const World2 = require('./world2.js'), Meso = require('./meso.js'), M = require('./micro2.js'), Transit = require('./transit.js');
const DT = 0.2;

function setup(scale, load, seed, opts, zoneR = 400) {
  const W = World2.build({ seed: 1, scale }), meso = new Meso(W, { seed });
  W.cities.forEach((c, i) => meso.setTarget(i, Math.round(c.target * load)));
  meso.fill(); meso.step(600);
  const H = new M.Hybrid(W, meso, {}), T = Transit.attach(H, { seed: 1, ...opts });
  // a detailed zone around the main bus station of the largest city
  const hub = W.places.find(p => p.city === 0 && p.kind === 'station'), Z = new Set();
  for (let e = 0; e < W.E; e++) if (Math.hypot(W.nx[W.ea[e]] - W.nx[hub.node], W.ny[W.ea[e]] - W.ny[hub.node]) < zoneR) Z.add(e);
  if (zoneR) H.setZone(Z);
  return { W, meso, H, T, Z };
}
function lost(s) { let q = 0; for (let e = 0; e < s.W.E; e++) q += s.meso.onEdge[e]; return q + s.meso.inMicro + s.T.held() - s.meso.count; }
function run(s, seconds, each) { for (let k = 0, n = Math.round(seconds / DT); k < n; k++) { s.H.step(DT); if (each && k % 5 === 0) each(); } }

function experiment(scale, load, seed, mode) {
  const s = setup(scale, load, seed, { holding: mode === 'hold' || mode === 'both', priority: mode === 'prio' || mode === 'both' });
  const { meso, T } = s, t0 = Date.now();
  run(s, 2400); T.resetStats();
  let carSec = 0; const m0 = meso.stats.metres, a0 = meso.stats.arrived;
  run(s, 3600, () => carSec += meso.count - meso.inMicro - T.held());
  const st = T.stats(), o = st.overall, bus = st.lines.filter(l => l.mode === 'bus'), ic = st.lines.filter(l => l.mode === 'intercity');
  const avg = (l, k) => l.reduce((a, x) => a + x[k], 0) / l.length;
  return { scale, load, seed, mode, cars: meso.count, onTime: o.onTime * 100, delay: o.delay, wait: o.wait, excessWait: o.excessWait,
    bunching: o.bunching * 100, carried: o.carried, leftBehind: o.leftBehind, busSpeed: o.busSpeed, carSpeed: (meso.stats.metres - m0) / carSec * 3.6,
    arrived: meso.stats.arrived - a0, missed: o.missed, late: o.lateDepartures, cancelled: o.cancelled, asks: o.priorityRequests,
    cityOnTime: avg(bus, 'onTime') * 100, interOnTime: avg(ic, 'onTime') * 100, lost: lost(s), crashes: s.H.sim.st.crash, secs: (Date.now() - t0) / 1000 };
}

function table(file) {
  const rows = require('fs').readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse), g = {};
  for (const r of rows) (g[r.load + ' ' + r.mode] ||= []).push(r);
  const f = (l, k, d = 1) => { const v = l.map(x => x[k]), m = v.reduce((a, b) => a + b, 0) / v.length; return m.toFixed(d) + ' ±' + ((Math.max(...v) - Math.min(...v)) / 2).toFixed(d); };
  console.log('load mode | n | on time % | delay s | wait s | bunching % | bus km/h | car km/h | left behind | missed');
  const order = ['none', 'hold', 'prio', 'both'];
  for (const k of Object.keys(g).sort((a, b) => parseFloat(a) - parseFloat(b) || order.indexOf(a.split(' ')[1]) - order.indexOf(b.split(' ')[1]))) {
    const l = g[k];
    console.log([k, l.length, f(l, 'onTime'), f(l, 'delay', 0), f(l, 'wait', 0), f(l, 'bunching'), f(l, 'busSpeed'), f(l, 'carSpeed', 2), f(l, 'leftBehind', 0), f(l, 'missed', 0)].join(' | '));
  }
  console.log('conservation errors', rows.reduce((a, r) => a + Math.abs(r.lost), 0));
}

function checks() {
  let bad = 0;
  const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) bad++; };
  const s = setup(0.1, 0.3, 1, { holding: true, priority: true }, 700), { W, meso, T } = s;
  const buses = T.lines.filter(l => l.mode === 'bus');
  ok(buses.length >= 12 && T.lines.some(l => l.mode === 'intercity') && T.lines.some(l => l.mode === 'metro'), 'network: ' + buses.length + ' city, ' + T.lines.filter(l => l.mode === 'intercity').length + ' intercity, ' + T.lines.filter(l => l.mode === 'metro').length + ' metro');
  ok(T.lines.every(l => l.mode === 'metro' || l.dirs.every(d => d.stops.length >= 2 && d.route.every((e, i) => !i || W.eb[d.route[i - 1]] === W.ea[e]))), 'routes are connected in both directions');
  const gaps = []; for (const l of buses) for (const d of l.dirs) for (let i = 1; i < d.stops.length; i++) { let m = 0; for (let k = d.stops[i - 1].ri + 1; k <= d.stops[i].ri; k++) m += W.eL[d.route[k]]; gaps.push(m); }
  gaps.sort((a, b) => a - b); ok(gaps[gaps.length >> 1] > 350 && gaps[gaps.length >> 1] < 750, 'median stop spacing ' + Math.round(gaps[gaps.length >> 1]) + ' m');

  let worst = 0, stopped = 0, served = 0, detailed = 0; const seen = new Set(), plates = new Map(); let renamed = 0;
  const watch = () => {
    for (const c of s.H.sim.cars) { const b = T.busOf({ m: c.m, c }); if (!b) continue; seen.add(b.id); if (b.stopping) { stopped++; if (!c.parked) served = -1e9; } }
    for (const b of T.buses) if (b.m >= 0) { const p = T.plate({ m: b.m, c: null }); if (p !== b.plate) renamed++; }
  };
  for (let i = 0; i < 40; i++) { run(s, 60, watch); worst = Math.max(worst, Math.abs(lost(s))); }
  detailed = seen.size;
  ok(worst === 0, 'no vehicle lost or duplicated');
  ok(detailed > 0 && stopped > 0 && served >= 0, 'detailed engine: ' + detailed + ' buses passed through, standing in a bay for ' + stopped + ' s in total');
  ok(renamed === 0, 'vehicle numbers stay with the bus');
  T.resetStats(); run(s, 1800);
  const o = T.stats().overall;
  ok(o.carried > 500 && o.trips > 30, 'carried ' + o.carried + ', trips ' + o.trips + ', on time ' + (o.onTime * 100).toFixed(0) + '%');

  // a journey between two stops of different lines in the largest city
  const own = buses.filter(l => l.city === 0), a = own[0].dirs[0].stops[0], b = own[own.length - 1].dirs[0].stops.at(-1);
  const choices = T.plan(a.node, b.node);
  ok(choices.length >= 1 && choices.length <= 3, 'plan: ' + choices.map(c => c.legs.map(l => l.mode === 'walk' ? 'walk' : l.number).join('>') + ' ' + Math.round(c.eta / 60) + ' min (' + c.range.map(x => Math.round(x / 60)).join('-') + '), driving ' + Math.round(c.drive / 60)).join('; '));
  const ride = choices.find(c => c.ride > 0);
  const j = T.startJourney(ride); let spectate = false;
  for (let i = 0; i < 180 && j.state !== 'arrived' && j.state !== 'stranded'; i++) run(s, 60, () => { if (j.ref()) spectate = true; });
  ok(j.state === 'arrived' && spectate, 'journey ' + j.state + ' after ' + Math.round((j.events.at(-1).t - j.events[0].t) / 60) + ' min, vehicle could be followed');
  for (const e of j.events) console.log('       ' + Math.round((e.t - j.events[0].t) / 60) + ' min  ' + e.text);
  const far = T.plan(a.node, T.lines.find(l => l.mode === 'intercity').dirs[0].stops.at(-1).node);
  ok(far.some(c => c.legs.some(l => l.mode === 'intercity')), 'journey to another city uses an intercity bus');
  ok(lost(s) === 0, 'still conserved after journeys');

  // queue engine only: the same answer whatever the step
  const res = [0.2, 1].map(dt => { const q = setup(0.04, 0.3, 2, { holding: true, priority: true }, 0); for (let k = 0; k < Math.round(2400 / dt); k++) q.H.step(dt); return JSON.stringify(q.T.stats().overall); });
  ok(res[0] === res[1], 'queue-engine results do not depend on the step');

  // added cost at 320,000 vehicles
  {
    const WW = World2.build({ seed: 1, scale: 1 });
    const make = withT => { const m = new Meso(WW, { seed: 1 }); m.fill(); const H = new M.Hybrid(WW, m, {}); const t = withT ? Transit.attach(H, { seed: 1, holding: true, priority: true }) : null; return { m, H, t }; };
    const A = make(false), B = make(true); A.m.step(120); B.m.step(120);
    // processor time, taking turns, so that other work on the machine matters less
    const cpu = m => { const c = process.cpuUsage(); m.step(30); const u = process.cpuUsage(c); return u.user + u.system; };
    const ra = [];
    for (let i = 0; i < 12; i++) { const x = i % 2 ? cpu(B.m) : cpu(A.m), y = i % 2 ? cpu(A.m) : cpu(B.m); ra.push(i % 2 ? x / y : y / x); }
    ra.sort((a, b) => a - b);
    const med = (ra[5] + ra[6]) / 2;
    ok(med < 1.1, 'at ' + B.m.count + ' vehicles public transport adds ' + ((med - 1) * 100).toFixed(1) + '% processor time (middle of 12 paired measurements)');
  }
  console.log(bad ? bad + ' failures' : 'all passed');
  process.exit(bad ? 1 : 0);
}

const [cmd, ...a] = process.argv.slice(2);
if (cmd === 'run') console.log(JSON.stringify(experiment(+a[0], +a[1], +a[2], a[3])));
else if (cmd === 'table') table(a[0]);
else checks();
