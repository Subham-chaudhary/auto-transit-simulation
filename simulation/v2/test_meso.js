// Tests and benchmark for meso.js.  node test_meso.js [--world2]
const Meso = require('./meso.js');

function rng(s) { return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Six grid cities (3 x 2) joined by 3-lane highways, in the shape of the contract's W object.
function gridWorld({ side = 76, gap = 80, seed = 3 } = {}) {
  const R = rng(seed), nx = [], ny = [], ncity = [], zoneOf = [], zoneNode = [], zoneCity = [];
  const ed = [], cities = [];
  const node = (x, y, c, z = -1) => { nx.push(x); ny.push(y); ncity.push(c); zoneOf.push(z); return nx.length - 1; };
  const link = (a, b, tier) => {
    const L = Math.hypot(nx[b] - nx[a], ny[b] - ny[a]), v = [25, 40, 50, 70, 80, 100, 40][tier] / 3.6, lanes = [1, 1, 2, 2, 2, 3, 1][tier];
    const k = ed.length, c = ncity[a] === ncity[b] ? ncity[a] : -1;
    ed.push({ a, b, L, v, lanes, tier, rev: k + 1, c }, { a: b, b: a, L, v, lanes, tier, rev: k, c });
  };
  const span = (side - 1) * gap, grids = [], Zs = Math.max(2, Math.round(side / 8.5));
  const targets = [80000, 60000, 70000, 50000, 40000, 20000];
  for (let c = 0; c < 6; c++) {
    const ox = (c % 3) * (span + 4000), oy = ((c / 3) | 0) * (span + 4000), g = [];
    cities.push({ id: c, name: 'C' + c, kind: 'planned', x: ox + span / 2, y: oy + span / 2, r: span / 2, target: targets[c] });
    const z0 = zoneCity.length;
    for (let z = 0; z < Zs * Zs; z++) { zoneCity.push(c); zoneNode.push(-1); }
    for (let i = 0; i < side; i++) for (let j = 0; j < side; j++) {
      const zi = Math.min(Zs - 1, (i * Zs / side) | 0), zj = Math.min(Zs - 1, (j * Zs / side) | 0), z = z0 + zi * Zs + zj;
      const n = node(ox + i * gap, oy + j * gap, c, z); g.push(n);
      if (i === (((zi + 0.5) * side / Zs) | 0) && j === (((zj + 0.5) * side / Zs) | 0)) zoneNode[z] = n;
    }
    const tier = k => k % 12 === 6 ? 2 : k % 4 === 2 ? 1 : 0;
    for (let i = 0; i < side; i++) for (let j = 0; j < side; j++) {
      if (i < side - 1 && !(tier(j) === 0 && i % 6 && R() < 0.085)) link(g[i * side + j], g[(i + 1) * side + j], tier(j));
      if (j < side - 1 && !(tier(i) === 0 && R() < 0.02)) link(g[i * side + j], g[i * side + j + 1], tier(i));
    }
    grids.push(g);
  }
  const road = (a, b) => {
    const k = Math.max(1, Math.round(Math.hypot(nx[b] - nx[a], ny[b] - ny[a]) / 400)); let p = a;
    for (let i = 1; i <= k; i++) { const n = i === k ? b : node(nx[a] + (nx[b] - nx[a]) * i / k, ny[a] + (ny[b] - ny[a]) * i / k, -1); link(p, n, 5); p = n; }
  };
  const lines = [6, 30, 54].filter(k => k < side); if (!lines.length) lines.push(side >> 1);
  const at = (c, i, j) => grids[c][i * side + j];
  for (const [p, q] of [[0, 1], [1, 2], [3, 4], [4, 5]]) for (const k of lines) road(at(p, side - 1, k), at(q, 0, k));
  for (const [p, q] of [[0, 3], [1, 4], [2, 5]]) for (const k of lines) road(at(p, k, side - 1), at(q, k, 0));

  const N = nx.length, E = ed.length;
  const col = (T, f) => T.from(ed, f);
  const csr = key => {
    const start = new Int32Array(N + 1), list = new Int32Array(E);
    for (const e of ed) start[e[key] + 1]++;
    for (let n = 0; n < N; n++) start[n + 1] += start[n];
    const at = start.slice(); ed.forEach((e, i) => list[at[e[key]]++] = i);
    return [start, list];
  };
  const [outStart, outList] = csr('a'), [inStart, inList] = csr('b');
  return { N, E, nx: Float32Array.from(nx), ny: Float32Array.from(ny), ncity: Int8Array.from(ncity),
    ea: col(Int32Array, e => e.a), eb: col(Int32Array, e => e.b), eL: col(Float32Array, e => e.L), ev: col(Float32Array, e => e.v),
    elanes: col(Uint8Array, e => e.lanes), etier: col(Uint8Array, e => e.tier), erev: col(Int32Array, e => e.rev), ecity: col(Int8Array, e => e.c),
    outStart, outList, inStart, inList, cities, zoneOf: Int16Array.from(zoneOf), zoneNode: Int32Array.from(zoneNode), zoneCity: Int8Array.from(zoneCity) };
}

let failures = 0;
const check = (ok, what) => { if (!ok) { failures++; console.log('  FAIL ' + what); } };
const now = () => performance.now();

// cars in = cars out + cars present, and every car is exactly where the books say
function conserve(m, held, label) {
  const s = m.stats, seen = new Uint8Array(m.cap);
  let queued = 0;
  for (let e = 0; e < m.W.E; e++) {
    let n = 0, last = -1, units = 0;
    for (let c = m.head[e]; c >= 0; c = m.cLink[c]) units += Meso.UNITS[m.vtype[c]];
    check(units === m.used[e], label + ': room in use ' + e);
    for (let c = m.head[e]; c >= 0; c = m.cLink[c]) { if (seen[c]) return check(false, label + ': car in two places'); seen[c] = 1; check(m.cState[c] === 1 && m.cEdge[c] === e, label + ': car state'); n++; last = c; }
    check(n === m.onEdge[e] && last === m.tail[e], label + ': edge list ' + e);
    queued += n;
  }
  check(s.spawned - s.arrived - s.gaveUp === m.count, label + `: in ${s.spawned} != out ${s.arrived + s.gaveUp} + present ${m.count}`);
  check(queued + m.inMicro === m.count, label + `: queued ${queued} + micro ${m.inMicro} != ${m.count}`);
  if (held) check(held.size === m.inMicro, label + ': micro list');
  check(m.live.reduce((a, b) => a + b, 0) === m.count && m.nFree + m.count === m.cap, label + ': free list');
}

function setTotal(m, total) {
  const sum = m.W.cities.reduce((s, c) => s + c.target, 0);
  m.W.cities.forEach((c, i) => m.setTarget(i, Math.round(total * c.target / sum)));
}

function bench(W, m, total, warm, secs) {
  setTotal(m, total); m.fill();
  for (let i = 0; i < warm; i++) m.step(1);
  const a = { ...m.stats }; let car = 0, worst = 0;
  const t0 = now();
  for (let i = 0; i < secs; i++) { const s = now(); m.step(1); worst = Math.max(worst, now() - s); car += m.count; }
  const wall = (now() - t0) / 1000, moves = m.stats.moves - a.moves;
  console.log(`  ${String(m.count).padStart(6)} cars (asked ${total}): ${(secs / wall).toFixed(1)}x real time, ` +
    `${((m.stats.metres - a.metres) / car * 3.6).toFixed(1)} km/h, ${(moves / secs / 1000).toFixed(1)}k events/sim s = ${(moves / wall / 1e6).toFixed(2)}M/wall s, ` +
    `worst step ${worst.toFixed(0)} ms, forced ${m.stats.forced - a.forced}, detours ${m.stats.detours - a.detours}, gave up ${m.stats.gaveUp - a.gaveUp}`);
}

function run(W, label) {
  console.log(`\n=== ${label}: ${W.N} nodes, ${W.E} edges, ${W.cities.length} cities, ${W.zoneNode.length} zones`);
  let t0 = now();
  const m = new Meso(W, { seed: 7, cap: 340000 });
  console.log(`  table build ${((now() - t0) / 1000).toFixed(2)} s total (${m.nTables} tables); tables ${(m.tableBytes() / 1e6).toFixed(1)} MB; engine typed arrays ${(m.memoryBytes() / 1e6).toFixed(1)} MB`);
  let store = 0; for (let e = 0; e < W.E; e++) store += m.store[e];
  console.log(`  storage for ${store} cars`);
  for (const n of [50000, 150000, 320000]) bench(W, m, n, n === 50000 ? 120 : 200, 120);
  console.log('  after 30 more simulated minutes:'); bench(W, m, 320000, 1800, 120);
  conserve(m, null, 'benchmark');

  // spillback: one busy road stops accepting cars (no reroute information), then opens again.
  // 25,000 vehicles: the lighter mix finishes trips sooner, so this keeps the chosen road below saturation.
  const b = new Meso(W, { seed: 9, cap: 100000, refreshPerTick: 0 });
  setTotal(b, 6000); b.fill(); for (let i = 0; i < 400; i++) b.step(1);
  // pick the arterial that most cars drive into
  let road = 0; const flow = new Float64Array(W.E), was = b.cEdge.slice();
  for (let i = 0; i < 100; i++) { b.step(1); for (let c = 0; c < b.cap; c++) { const e = b.cEdge[c]; if (e !== was[c]) { if (e >= 0) flow[e]++; was[c] = e; } } }
  // ... among roads that are flowing freely, as do the roads into them: a road already jammed cannot show a jam starting
  const free = e => { const n = W.ea[e]; if (b.edgeSpeedRatio(e) < 0.6) return false; for (let i = W.inStart[n]; i < W.inStart[n + 1]; i++) { const f = W.inList[i]; if (f !== W.erev[e] && b.edgeSpeedRatio(f) < 0.6) return false; } return true; };
  for (let e = 0; e < W.E; e++) if (W.etier[e] >= 2 && W.etier[e] <= 3 && flow[e] > flow[road] && free(e)) road = e;
  const rings = [[road]], seen = new Set([road]);
  for (let h = 1; h <= 4; h++) { const r = []; for (const e of rings[h - 1]) { const n = W.ea[e]; for (let i = W.inStart[n]; i < W.inStart[n + 1]; i++) { const f = W.inList[i]; if (!seen.has(f) && f !== W.erev[e]) { seen.add(f); r.push(f); } } } rings.push(r); }
  const queue = () => rings.slice(1).map(r => r.reduce((s, e) => s + b.onEdge[e], 0));
  console.log(`  spillback: road ${road}, (${(flow[road] / 100).toFixed(2)} cars/s enter it); cars 1..4 roads upstream`);
  const show = l => { const q = queue(); console.log(`    ${l.padEnd(14)} ${q.join(' / ')}  worst feeder speed ratio ${Math.min(...rings[1].map(e => b.edgeSpeedRatio(e))).toFixed(2)}`); return q; };
  const before = show('before');
  b.onHandover = () => false; b.setMicro(road, true);
  let during;
  for (let i = 1; i <= 180; i++) { b.step(1); if (i === 30 || i === 90 || i === 180) during = show('blocked ' + i + ' s'); }
  b.setMicro(road, false); b.onHandover = null;
  let after;
  for (let i = 1; i <= 1200; i++) { b.step(1); if (i === 60 || i === 600 || i === 1200) after = show('reopened ' + i + ' s'); }
  const sum = q => q.reduce((a, b) => a + b, 0);
  check(sum(during) > 2 * sum(before) && during[1] > before[1], 'queue should grow upstream');
  check(sum(after) < sum(before) + 0.4 * (sum(during) - sum(before)), 'queue should recover');
  conserve(b, null, 'spillback');

  // closure: cars must stop using the road, and the tables must stop pointing at it
  const uses = () => { let n = 0; const a = W.ea[road], k = b.outIdx[road]; for (let v = 0; v < 3; v++) for (let z = 0; z < b.Z; z++) { const l = b.dom[W.zoneCity[z]].loc[a]; if (l >= 0 && b.zt[v][b.zoff[z] + l] === k) n++; } return n; };
  const used = uses(); b.closeEdge(road, true);
  let secs = 0; while (b.uLen && secs < 600) { b.step(1); secs++; }
  for (let i = 0; i < 200; i++) b.step(1);
  console.log(`  closure: ${used} zone tables used the road, ${uses()} after ${secs} s of rebuilding; cars still on it after 200 s more: ${b.onEdge[road]}; diverted on the spot ${b.stats.closureDiversions}`);
  check(uses() === 0 && b.onEdge[road] === 0, 'closure');
  b.closeEdge(road, false); b.step(60); conserve(b, null, 'closure');

  // chaos: random detailed-engine zones, closures and re-openings
  const chaos = seed => {
    const R = rng(seed), x = new Meso(W, { seed, cap: 60000 }), held = new Map();
    let refused = 0;
    x.onHandover = (car, e) => { if (R() < 0.1) { refused++; return false; } held.set(car, { e, at: x.t + 1 + R() * 20 }); return true; };
    setTotal(x, 50000); x.fill();
    const micro = [], shut = [];
    for (let i = 1; i <= 600; i++) {
      if (i % 10 === 1) {
        const n = (R() * W.N) | 0;
        for (let k = W.outStart[n]; k < W.outStart[n + 1]; k++) { x.setMicro(W.outList[k], true); micro.push(W.outList[k]); }
        for (let k = 0; k < 60; k++) { const e = (R() * W.E) | 0; x.closeEdge(e, true); shut.push(e); }
        while (micro.length > 300) x.setMicro(micro.shift(), false);
        while (shut.length > 600) x.closeEdge(shut.shift(), false);
      }
      x.step(1);
      for (const [car, h] of held) {
        if (h.at > x.t) continue;
        const node = W.eb[h.e], f = x.nextEdge(car, node);
        if (f < 0) { check(x.finish(car), 'finish'); held.delete(car); }
        else if (x.inject(car, f)) held.delete(car);
      }
      if (i % 100 === 0) conserve(x, held, 'chaos ' + i);
    }
    let h = 0; for (let c = 0; c < x.cap; c++) h = (Math.imul(h, 31) + x.cEdge[c] + x.cDest[c]) | 0;
    return { sig: [h, x.count, ...Object.values(x.stats)].join(), x, refused };
  };
  const p = chaos(11), q = chaos(11), r = chaos(12), s = p.x.stats;
  console.log(`  chaos 600 s: in ${s.spawned}, out ${s.arrived} arrived + ${s.gaveUp} gave up, present ${p.x.count} (${p.x.inMicro} in micro); handovers ${s.handovers}, injected ${s.injected}, refused ${p.refused}, detours ${s.detours}, forced ${s.forced}`);
  check(p.sig === q.sig, 'determinism'); check(p.sig !== r.sig, 'different seeds differ');
  console.log(`  determinism: same seed ${p.sig === q.sig ? 'identical' : 'DIFFERENT'}, other seed ${p.sig !== r.sig ? 'differs' : 'identical'}`);
}

// A straight one-lane road of n edges of len metres; every car parks at the far end.
function lineWorld(n, len) {
  const N = n + 1, seq = (T, k, f) => T.from({ length: k }, (_, i) => f(i));
  return { N, E: n, nx: seq(Float32Array, N, i => i * len), ny: new Float32Array(N), ncity: new Int8Array(N),
    ea: seq(Int32Array, n, i => i), eb: seq(Int32Array, n, i => i + 1), eL: new Float32Array(n).fill(len), ev: new Float32Array(n).fill(50 / 3.6),
    elanes: new Uint8Array(n).fill(1), etier: new Uint8Array(n).fill(2), erev: new Int32Array(n).fill(-1),
    outStart: seq(Int32Array, N + 1, i => Math.min(i, n)), outList: seq(Int32Array, n, i => i),
    inStart: seq(Int32Array, N + 1, i => Math.max(0, i - 1)), inList: seq(Int32Array, n, i => i),
    cities: [{ id: 0, name: 'line', x: 0, y: 0, r: n * len * 2, target: 0 }],
    zoneOf: seq(Int16Array, N, i => i === n ? 0 : -1), zoneNode: Int32Array.of(n), zoneCity: Int8Array.of(0) };
}

// put vehicles on road e until there is no room, types drawn from the mix
function topUp(m, e) {
  while (!m.isFull(e) && m.nFree) {
    const car = m.freeCars[--m.nFree], u = m.rand();
    let t = 0; while (t < 4 && u >= m.mixCum[t]) t++;
    m.vtype[car] = t; m.cDest[car] = 0; m.cHome[car] = 0; m.cVar[car] = 0; m.cHops[car] = 0; m.live[0]++; m.count++; m.stats.spawned++;
    m._push(car, e, m.t);
  }
}

// Vehicles per hour through one saturated lane. Published Indian PCU (car = 1): two-wheeler 0.5-0.75, auto 1.2-2.0,
// bus and truck 2.2-3.7 in IRC:106-1990; measured two-wheeler 0.21-0.23, auto 0.85-1.03, bus 4.6-5.1, truck 3.7-5.2.
// Both from https://komunikacie.uniza.sk/pdfs/csl/2025/02/10.pdf
function capacity() {
  const W = lineWorld(3, 200);
  const flow = mix => {
    const m = new Meso(W, { seed: 1, cap: 2000, mix });
    let before = 0;
    for (let i = 0; i < 3900; i++) { topUp(m, 0); m.step(1); if (i === 299) before = m.stats.arrived; }
    conserve(m, null, 'capacity');
    return m.stats.arrived - before;
  };
  const names = ['car', 'auto', 'bus', 'truck', 'bike'], per = names.map((_, t) => flow(names.map((_, u) => +(t === u)))), mixed = flow(Meso.MIX);
  console.log('\n=== capacity of one lane, vehicles/hour: ' + names.map((n, t) => `${n} ${per[t]} (PCU ${(per[0] / per[t]).toFixed(2)})`).join(', ') + `, default mix ${mixed} (${(per[0] / mixed).toFixed(2)} per vehicle)`);
  check(per[0] > 1500 && per[0] < 2000, 'car capacity per lane');
  check(per[0] / per[4] > 0.21 && per[0] / per[4] < 0.5, 'bike PCU');
  check(per[0] / per[2] > 2.2 && per[0] / per[2] < 3.7 && per[0] / per[3] > 2.2 && per[0] / per[3] < 3.7, 'bus and truck PCU');
  check(mixed > 1.4 * per[0] && mixed < per[4], 'mixed capacity');
}

// A standing queue is let go: each road upstream must start moving L / wave later than the one ahead of it.
function backwardWave() {
  const n = 6, len = 100, W = lineWorld(n, len);
  const release = wave => {
    const m = new Meso(W, { seed: 1, cap: 2000, wave, mix: [1, 0, 0, 0, 0] });
    m.onHandover = () => false; m.setMicro(n - 1, true);
    for (let e = n - 2; e >= 0; e--) topUp(m, e);
    m.step(10);
    const first = Array.from(m.head.slice(0, n - 1)), moved = [];
    m.setMicro(n - 1, false); m.onHandover = null;
    for (let i = 1; i <= 100; i++) { m.step(1); for (let e = 0; e < n - 1; e++) if (moved[e] === undefined && m.head[e] !== first[e]) moved[e] = i; }
    conserve(m, null, 'wave');
    return { moved, kmh: (n - 2) * len / (moved[0] - moved[n - 2]) * 3.6, forced: m.stats.forced };
  };
  const on = release(5), off = release(0);
  console.log(`=== queue release, seconds until each 100 m road starts (upstream first): wave on ${on.moved.join(' ')} = ${on.kmh.toFixed(1)} km/h; wave off ${off.moved.join(' ')}`);
  check(on.kmh > 14 && on.kmh < 21 && !on.forced, 'backward wave speed');
  check(off.moved[0] - off.moved[n - 2] < 8, 'without the wave the queue starts at once');
}

function setMix() {
  const m = new Meso(lineWorld(3, 200), { cap: 100 });
  check(m.setMix([0, 0, 0, 0, 1]) && !m.setMix([0, 0, 0, 0, 0]), 'setMix');
  topUp(m, 0);
  check(m.onEdge[0] > 80 && m.vtype[m.head[0]] === 4, 'bikes only after setMix');
}

module.exports = { gridWorld, lineWorld };
if (require.main === module) {
  capacity(); backwardWave(); setMix();
  run(gridWorld(), 'test grid world');
  const fs = require('fs');
  if (process.argv.includes('--world2') && fs.existsSync(__dirname + '/world2.js')) {
    const G = require('./world2.js'); run((G.World2 || G).build({ seed: 1, scale: 1 }), 'world2.js');
  }
  console.log(failures ? `\n${failures} check(s) FAILED` : '\nall checks passed');
  process.exitCode = failures ? 1 : 0;
}
