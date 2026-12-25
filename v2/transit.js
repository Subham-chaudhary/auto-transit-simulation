// Public transport: city buses, intercity buses, a metro, timetables and journeys. See CONTRACT2.md.
//   const T = Transit.attach(H, {seed, holding, priority, blockOneLane, demand})
// Buses are ordinary cars in both engines (vtype 2) that follow a fixed route. Nothing in the engines is edited.
// Instance methods wrapped: meso._tick, _process, _push, _release, nextEdge, _alternative, finish, onHandover;
// sim.extend, sim.want, sim.step; meso.headway and meso.nextFree are changed for bus priority.
// A bus standing at a stop or a terminal in the queue engine is off the road (cState 3), so
// cars on edges + cars in the detailed engine + T.held() = meso.count.
const Transit = (() => {
  'use strict';
  const CAP = 60, WALK = 1.3, BUSV = 22.2, HELD = 3, QUEUED = 1, MICRO = 2;
  const EARLY = -60, LATE = 300;                       // on time: from 1 minute early to 5 minutes late
  const CODES = ['RK', 'CK', 'AG', 'MD', 'UJ', 'BL'];
  const COLORS = ['#d9480f', '#1971c2', '#2f9e44', '#9c36b5', '#e8590c', '#0c8599', '#c2255c', '#5f3dc4', '#66a80f', '#f08c00', '#1098ad', '#a61e4d'];
  const PULL = { station: 10, market: 6, mall: 5, college: 5, hospital: 4, office: 4, food: 1, parking: 1, home: 2, charge: 0 };

  function rnd(a, b, c) {
    let h = Math.imul(a + 11, 73856093) ^ Math.imul(b + 7, 19349663) ^ Math.imul(c + 3, 83492791);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = Math.imul(h ^ (h >>> 16), 2246822519);
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
  }
  function poisson(mean, u, u2) {
    if (mean <= 0) return 0;
    if (mean > 30) return Math.max(0, Math.round(mean + Math.sqrt(-2 * Math.log(u + 1e-12)) * Math.cos(6.283185 * u2) * Math.sqrt(mean)));
    let p = Math.exp(-mean), s = p, k = 0;
    while (u > s && k < 200) { p *= mean / ++k; s += p; }
    return k;
  }

  function attach(H, opts = {}) {
    const meso = H.meso, W = H.W, sim = H.sim, seed = (opts.seed || 1) | 0;
    const E = W.E, N = W.N, NX = W.nx, NY = W.ny;
    const ctl = { holding: !!opts.holding, priority: !!opts.priority };
    const demandK = opts.demand ?? 1;
    const t0 = meso.tick;
    const dist = (a, b, c, d) => Math.hypot(a - c, b - d);

    // ---------------- shortest paths ----------------
    const D = new Float64Array(N), F = new Int32Array(N), stamp = new Int32Array(N);
    let run = 0;
    function path(a, b, cost, ban) { // b: a node, or a Set of nodes (the nearest one is taken)
      const many = b instanceof Set, start = a;
      run++; const heap = [[0, a]]; D[a] = 0; stamp[a] = run; F[a] = -1;
      while (heap.length) {
        const top = heap[0], last = heap.pop();
        if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; i = c; } heap[i] = last; }
        const d = top[0], u = top[1];
        if (d > D[u]) continue;
        if (many ? b.has(u) : u === b) { const r = []; for (let n = u; n !== start; n = W.ea[F[n]]) r.push(F[n]); return r.reverse(); }
        for (let k = W.outStart[u]; k < W.outStart[u + 1]; k++) {
          const e = W.outList[k]; if (u === a && e === ban) continue;
          const v = W.eb[e], nd = d + cost(e);
          if (stamp[v] !== run || nd < D[v]) {
            stamp[v] = run; D[v] = nd; F[v] = e;
            let i = heap.length; heap.push(0); while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= nd) break; heap[i] = heap[p]; i = p; } heap[i] = [nd, v];
          }
        }
      }
      return null;
    }
    const used = new Uint8Array(E);
    const PREF = [3, 1.25, .85, 1, 1.1, 1.1, 1.2];
    const busCost = e => W.eL[e] / Math.min(W.ev[e], BUSV) * PREF[W.etier[e]] * (1 + .25 * Math.min(3, used[e])) + 2;
    function chain(pts) {
      let r = [];
      for (let i = 1; i < pts.length; i++) {
        if (pts[i] === pts[i - 1]) continue;
        const p = path(pts[i - 1], pts[i], busCost, r.length ? W.erev[r[r.length - 1]] : -1);
        if (!p) return null;
        r = r.concat(p);
      }
      return r.length ? r : null;
    }

    // ---------------- places and names ----------------
    const PG = new Map(), pk = (x, y) => Math.floor(x / 400) * 100000 + Math.floor(y / 400);
    for (const p of W.places) { const k = pk(NX[p.node], NY[p.node]); if (!PG.has(k)) PG.set(k, []); PG.get(k).push(p); }
    function near(x, y, R) {
      const out = [], m = Math.ceil(R / 400);
      for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++)
        for (const p of PG.get(pk(x + i * 400, y + j * 400)) || []) { const d = dist(x, y, NX[p.node], NY[p.node]); if (d < R) out.push([d, p]); }
      return out.sort((a, b) => a[0] - b[0]);
    }
    function stopName(e, x, y, taken) {
      const l = near(x, y, 260);
      let nm = null;
      for (const [, p] of l) if (p.kind !== 'parking' && p.kind !== 'charge' && !taken.has(p.short)) { nm = p.short; break; }
      if (!nm && W.ename[e] >= 0) nm = W.names[W.ename[e]];
      if (!nm) { const q = near(x, y, 1500)[0]; nm = q ? 'Near ' + q[1].short : 'Highway halt'; }
      const base = nm; for (let k = 2; taken.has(nm); k++) nm = base + ' ' + k;
      taken.add(nm); return nm;
    }
    const usable = e => W.etier[e] !== 6 && W.ez0[e] === 0 && W.ez1[e] === 0 && W.eL[e] >= 28;

    // ---------------- lines ----------------
    const lines = [], stops = [];
    function makeStop(line, dir, ri, taken, name) {
      const e = dir.route[ri], L = W.eL[e], a = W.ea[e], b = W.eb[e];
      const s = L > 48 ? Math.max(14, Math.min(L * .6, L - 32)) : L * .6, u = s / L;
      const x = NX[a] + (NX[b] - NX[a]) * u, y = NY[a] + (NY[b] - NY[a]) * u, dx = (NX[b] - NX[a]) / L, dy = (NY[b] - NY[a]) / L;
      let w = 1; for (const [, p] of near(x, y, 400)) w += PULL[p.kind] || 0;
      const off = W.erev[e] < 0 && W.eoff0 ? W.eoff0[e] + (W.eoff1[e] - W.eoff0[e]) * u + W.elanes[e] * 1.75 + 2 : W.elanes[e] * 3.5 + 2;
      const st = { id: stops.length, line: line.id, dir: dir.id, seq: dir.stops.length, edge: e, s, ri, node: b, x: x + dy * off, y: y - dx * off,
        name: name || stopName(e, x, y, taken), weight: w, rate: 0, wait: 0, last: t0, visits: 0, lastBus: -1, timepoint: false, waitInt: 0 };
      stops.push(st); dir.stops.push(st); return st;
    }
    function placeStops(line, dir, spacing) {
      const r = dir.route, taken = new Set();
      makeStop(line, dir, 0, taken);
      let cum = 0, best = -1, bw = -1, last = 0;
      const total = r.reduce((s, e) => s + W.eL[e], 0);
      for (let i = 1; i < r.length; i++) {
        cum += W.eL[r[i]];
        if (cum >= spacing[0] && usable(r[i])) {
          const b = W.eb[r[i]], n = near(NX[b], NY[b], 250), w = (n.length ? 3 : 1) - Math.abs(cum - spacing[1]) / 1000;
          if (w > bw) { bw = w; best = i; }
        }
        if (cum >= spacing[2] && best >= 0) {
          let c = 0; for (let j = last + 1; j <= best; j++) c += W.eL[r[j]];
          makeStop(line, dir, best, taken); last = best; cum -= c; best = -1; bw = -1;
        }
      }
      if (last !== r.length - 1) {
        if (dir.stops.length > 1 && cum < 250) { dir.stops.pop(); stops.pop(); }
        makeStop(line, dir, r.length - 1, taken);
      }
      dir.length = total;
    }
    function addLine(mode, city, number, routes, ends, headway, spacing) {
      const line = { id: lines.length, mode, city, number, color: COLORS[lines.length % COLORS.length], headway, name: number + ' ' + ends[0] + ' to ' + ends[1], dirs: [] };
      routes.forEach((route, d) => {
        const dir = { id: d, route, stops: [], sched: [], next: 0, from: ends[d], to: ends[1 - d], length: 0 };
        line.dirs.push(dir);
        if (spacing) placeStops(line, dir, spacing);
        for (const e of route) used[e]++;
      });
      lines.push(line); return line;
    }

    // a real city's own bus lines: the streets between known points of each route, real departure times, stops where the city has mapped them
    const real = W.realBus || null, clock0 = (opts.clock ?? 510) * 60; // 08:30
    let clockAt = clock0 - t0;
    const DAY = 86400, tod = T => (((T + clockAt) % DAY) + DAY) % DAY;
    // first departure at or after tick T
    function depAfter(d, T) {
      if (!d.deps.length) return Infinity;
      const day = Math.floor((T + clockAt) / DAY) * DAY, now = T + clockAt - day;
      for (const s of d.deps) if (s >= now) return day + s - clockAt;
      return day + DAY + d.deps[0] - clockAt;
    }
    const bump = (l, d) => { d.next = l.real ? depAfter(d, d.next + 1) : d.next + l.headway; };
    if (real) {
      const cell = 150, G = new Map(), key = (x, y) => Math.floor(x / cell) * 100000 + Math.floor(y / cell);
      const best = new Uint8Array(N); for (let e = 0; e < E; e++) { const t = W.etier[e] === 6 ? 0 : W.etier[e]; best[W.ea[e]] = Math.max(best[W.ea[e]], t); best[W.eb[e]] = Math.max(best[W.eb[e]], t); }
      for (let n = 0; n < N; n++) if (best[n] && W.nz[n] === 0) { const k = key(NX[n], NY[n]); if (!G.has(k)) G.set(k, []); G.get(k).push(n); }
      const around = (v, R) => { // points of the same place: both sides of a divided road, a few steps up or down it
        const out = new Set([v]); if (W.ncity[v] !== 0) return out;
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const n of G.get(key(NX[v] + i * cell, NY[v] + j * cell)) || []) if (best[n] >= Math.min(2, best[v]) && dist(NX[n], NY[n], NX[v], NY[v]) < R) out.add(n);
        return out;
      };
      const cost = e => W.eL[e] / Math.min(W.ev[e], BUSV) * [4, 1.35, .9, 1, 1, .95, 1.15][W.etier[e]] + 2;
      const way = pts => {
        let r = null;
        for (const a of around(pts[0], 90)) {
          let q = [], at = a, ok = true;
          for (let i = 1; i < pts.length && ok; i++) {
            const to = around(pts[i], i === pts.length - 1 ? 90 : 130); if (to.has(at)) continue;
            const p = path(at, to, cost, q.length ? W.erev[q[q.length - 1]] : -1);
            if (!p) ok = false; else if (p.length) { q = q.concat(p); at = W.eb[p[p.length - 1]]; }
          }
          if (ok && q.length) { const c = q.reduce((s, e) => s + cost(e), 0); if (!r || c < r.c) r = { c, q }; }
          if (r && r.tries++ > 4) break; if (r) r.tries ??= 0;
        }
        return r && r.q;
      };
      const SG0 = new Map(); for (const s of W.realStops) { const k = key(s[1], s[2]); if (!SG0.has(k)) SG0.set(k, []); SG0.get(k).push(s); }
      for (const q of real.lines) {
        const out = way(q.way), back = way(q.way.slice().reverse());
        if (!out || !back) continue;
        const span = l => l.length > 1 ? (l[l.length - 1][0] - l[0][0]) * 60 / (l.length - 1) : 3600;
        const line = addLine('bus', 0, q.n, [out, back], q.ends, Math.max(240, Math.min(5400, Math.round(Math.min(span(q.out), span(q.back))))), null);
        line.real = true;
        line.dirs.forEach((dir, k) => {
          dir.deps = [...new Set((k ? q.back : q.out).map(x => x[0] * 60))].sort((a, b) => a - b); dir.ac = new Set((k ? q.back : q.out).filter(x => x[1]).map(x => x[0] * 60));
          const r = dir.route, seen = new Map(); let cum = 0;
          for (let i = 0; i < r.length; i++) {
            const e = r[i], a = W.ea[e], L = W.eL[e], dx = (NX[W.eb[e]] - NX[a]) / L, dy = (NY[W.eb[e]] - NY[a]) / L;
            if (usable(e)) for (let x = Math.floor((Math.min(NX[a], NX[W.eb[e]]) - 60) / cell); x <= Math.floor((Math.max(NX[a], NX[W.eb[e]]) + 60) / cell); x++)
              for (let y = Math.floor((Math.min(NY[a], NY[W.eb[e]]) - 60) / cell); y <= Math.floor((Math.max(NY[a], NY[W.eb[e]]) + 60) / cell); y++)
                for (const s of SG0.get(x * 100000 + y) || []) {
                  const u = (s[1] - NX[a]) * dx + (s[2] - NY[a]) * dy, w = Math.abs((s[1] - NX[a]) * dy - (s[2] - NY[a]) * dx);
                  if (u < -5 || u > L + 5 || w > 60) continue;
                  const o = seen.get(s[0]); if (!o || w < o.w - 5 && cum + u - o.at < 400) seen.set(s[0], { w, at: cum + u, ri: i, name: s[0] });
                }
            cum += L;
          }
          dir.length = cum;
          const outEnd = n => W.ncity[n] !== 0, taken = new Set(), first = dir.from, last = dir.to;
          makeStop(line, dir, 0, taken, first); let at = 0, ri = 0;
          for (const s of [...seen.values()].sort((a, b) => a.at - b.at)) if (s.ri > ri && s.ri < r.length - 1 && s.at - at > 200 && cum - s.at > 200) { makeStop(line, dir, s.ri, taken, s.name); at = s.at; ri = s.ri; }
          makeStop(line, dir, r.length - 1, taken, last); dir.leaves = outEnd(W.eb[r[r.length - 1]]);
        });
      }
    }

    // city buses
    if (!real) W.cities.forEach((c, ci) => {
      const full = c.target / (W.scale || 1);
      const want = Math.max(2, Math.round(full / 5000 * Math.sqrt(Math.min(1, W.scale || 1))));
      const A = W.places.filter(p => p.city === ci && PULL[p.kind] >= 4 && W.zoneOf[p.node] >= 0);
      if (A.length < 3) return;
      const served = new Float64Array(A.length), pairs = new Set();
      let made = 0;
      for (let tries = 0; made < want && tries < want * 12; tries++) {
        const score = (i, k) => (PULL[A[i].kind] + 2) / (1 + 2 * served[i]) * (.5 + rnd(seed + tries, ci * 997 + i, k));
        let a = 0, bs = -1; for (let i = 0; i < A.length; i++) { const s = score(i, 1); if (s > bs) { bs = s; a = i; } }
        const d = (i, j) => dist(NX[A[i].node], NY[A[i].node], NX[A[j].node], NY[A[j].node]);
        let b = -1; bs = -1; for (let i = 0; i < A.length; i++) { const s = score(i, 2) * Math.min(1, d(a, i) / (1.3 * c.r)) ** 2; if (i !== a && s > bs) { bs = s; b = i; } }
        if (b < 0 || pairs.has(a + ':' + b) || d(a, b) < c.r * .5) { served[a] += .5; continue; }
        let m = -1; bs = -1;
        for (let i = 0; i < A.length; i++) if (i !== a && i !== b && d(a, i) + d(i, b) < d(a, b) * 1.3) { const s = score(i, 3); if (s > bs) { bs = s; m = i; } }
        const via = m >= 0 ? [A[m].node] : [];
        const out = chain([A[a].node, ...via, A[b].node]), back = out && chain([A[b].node, ...via, A[a].node]);
        if (!back || out.length < 6) continue;
        pairs.add(a + ':' + b).add(b + ':' + a);
        served[a]++; served[b]++; if (m >= 0) served[m]++;
        const main = made < want / 3;
        addLine('bus', ci, CODES[ci] + ' ' + (made + 1), [out, back], [A[a].short, A[b].short], main ? 360 : made < want * 2 / 3 ? 600 : 900, [400, 550, 700]);
        made++;
      }
    });

    // intercity buses between the main stations, over the highways
    const hub = W.cities.map((c, i) => W.places.find(p => p.city === i && p.kind === 'station' && p.short === 'Junction station') || W.places.find(p => p.city === i && p.kind === 'station'));
    const links = new Set();
    if (!real) for (let e = 0; e < E; e++) {
      const nm = W.ename[e] >= 0 ? W.names[W.ename[e]] : '';
      if (!/^(NH|SH) /.test(nm) || W.ncity[W.ea[e]] < 0 || W.ncity[W.eb[e]] >= 0) continue;
      let cur = e; // follow the highway to the city at the other end
      for (let k = 0; k < 2000 && W.ncity[W.eb[cur]] < 0; k++) {
        const n = W.eb[cur]; let nx = -1;
        for (let i = W.outStart[n]; i < W.outStart[n + 1]; i++) { const f = W.outList[i]; if (f !== W.erev[cur] && W.etier[f] >= 4) nx = f; }
        if (nx < 0) break; cur = nx;
      }
      const a = W.ncity[W.ea[e]], b = W.ncity[W.eb[cur]];
      if (b >= 0 && a !== b) links.add(Math.min(a, b) + ':' + Math.max(a, b));
    }
    let ic = 0;
    for (const key of [...links].sort()) {
      const [a, b] = key.split(':').map(Number);
      if (!hub[a] || !hub[b]) continue;
      const fast = e => W.eL[e] / Math.min(W.ev[e], BUSV) * PREF[W.etier[e]] + 2;
      const out = path(hub[a].node, hub[b].node, fast, -1), back = path(hub[b].node, hub[a].node, fast, -1);
      if (!out || !back) continue;
      const line = addLine('intercity', a, 'IC ' + (++ic), [out, back], [W.cities[a].name, W.cities[b].name], 900, null);
      line.dirs.forEach((dir, d) => {
        const r = dir.route, ends = d ? [b, a] : [a, b], taken = new Set();
        let exit = -1, entry = -1, cum = 0;
        for (let i = 0; i < r.length; i++) { cum += W.eL[r[i]]; if (cum > 900 && usable(r[i]) && W.ecity[r[i]] === ends[0]) exit = i; }
        cum = 0; for (let i = r.length - 1; i >= 0; i--) { cum += W.eL[r[i]]; if (cum > 900 && usable(r[i]) && W.ecity[r[i]] === ends[1]) { entry = i; break; } }
        makeStop(line, dir, 0, taken, W.cities[ends[0]].name + ' Junction station');
        if (exit > 0 && exit < r.length / 2) makeStop(line, dir, exit, taken);
        if (entry > r.length / 2 && entry < r.length - 1) makeStop(line, dir, entry, taken);
        makeStop(line, dir, r.length - 1, taken, W.cities[ends[1]].name + ' Junction station');
        dir.length = r.reduce((s, e) => s + W.eL[e], 0);
      });
    }

    // metro: own track, straight runs through the centre of the two largest cities
    const metro = [];
    const big = W.cities.map((c, i) => i).sort((a, b) => W.cities[b].target - W.cities[a].target).slice(0, 2);
    if (!real) big.forEach((ci, k) => {
      const c = W.cities[ci], n = k === 0 ? 3 : 2, a0 = rnd(seed, ci, 5) * 3.14;
      for (let l = 0; l < n; l++) {
        const an = a0 + l * Math.PI / n, R = c.r * .82, len = 2 * R, ns = Math.max(3, Math.round(len / 1100) + 1);
        const off = (l - (n - 1) / 2) * c.r * .08;
        const pts = [], taken = new Set();
        for (let i = 0; i < ns; i++) {
          const u = -R + len * i / (ns - 1), x = c.x + Math.cos(an) * u - Math.sin(an) * off, y = c.y + Math.sin(an) * u + Math.cos(an) * off;
          const p = near(x, y, 350).find(q => !taken.has(q[1].short));
          const name = p ? p[1].short : c.name + ' metro ' + (l + 1) + '.' + (i + 1); taken.add(name);
          pts.push({ x, y, name });
        }
        const line = { id: lines.length, mode: 'metro', city: ci, number: 'M' + (metro.length + 1), color: COLORS[(metro.length + 7) % COLORS.length], headway: 300, dirs: [], pts };
        line.name = line.number + ' ' + pts[0].name + ' to ' + pts[ns - 1].name;
        for (let d = 0; d < 2; d++) {
          const order = d ? pts.slice().reverse() : pts;
          const dir = { id: d, route: [], stops: [], sched: [], next: t0 + Math.floor(rnd(seed, line.id, d) * 300), from: order[0].name, to: order[ns - 1].name, length: len };
          line.dirs.push(dir);
          let t = 0;
          order.forEach((p, i) => {
            if (i) t += dist(p.x, p.y, order[i - 1].x, order[i - 1].y) / 14 + 40;
            dir.sched.push(t);
            let w = 2; for (const [, q] of near(p.x, p.y, 500)) w += PULL[q.kind] || 0;
            const st = { id: stops.length, line: line.id, dir: d, seq: i, edge: -1, s: 0, ri: i, node: -1, x: p.x, y: p.y, name: p.name, weight: w, rate: 0, wait: 0, last: t0, visits: 0, lastBus: -1, timepoint: true, waitInt: 0 };
            stops.push(st); dir.stops.push(st);
          });
        }
        lines.push(line); metro.push(line);
      }
    });
    // nearest road node for metro stations (for walking)
    {
      const G = new Map();
      for (let n = 0; n < N; n++) { const k = pk(NX[n], NY[n]); if (!G.has(k)) G.set(k, []); G.get(k).push(n); }
      for (const st of stops) if (st.node < 0) {
        let bd = Infinity;
        for (let m = 1; m < 6 && st.node < 0; m++) for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++)
          for (const n of G.get(pk(st.x + i * 400, st.y + j * 400)) || []) { const d = dist(st.x, st.y, NX[n], NY[n]); if (d < bd) { bd = d; st.node = n; } }
      }
    }

    // ---------------- demand (passengers per hour as flows) ----------------
    {
      const per = {};
      for (const l of lines) for (const d of l.dirs) {
        let raw = 0;
        d.stops.forEach((s, i) => {
          let down = 0; for (let j = i + 1; j < d.stops.length; j++) down += d.stops[j].weight * Math.min(1, dist(s.x, s.y, d.stops[j].x, d.stops[j].y) / 1500);
          s.rate = s.weight * Math.sqrt(down); raw += s.rate;
        });
        const k = l.mode === 'intercity' ? 'ic' + l.id : l.city;
        (per[k] ||= { raw: 0, sum: 0, dirs: [] }).raw += raw / l.headway; per[k].dirs.push([l, d, raw]);
      }
      for (const k in per) for (const [l, d, raw] of per[k].dirs) {
        // boardings per hour on this line and direction
        const c = W.cities[l.city];
        const per1 = CAP * 3600 / l.headway;          // one full vehicle per departure
        const total = l.mode === 'intercity' ? 130 : per1 * (l.mode === 'bus' ? 1.5 : 3);
        const size = Math.min(1.2, .4 + (c.target / (W.scale || 1)) / 100000);
        for (const s of d.stops) s.rate = raw ? s.rate / raw * total * size * demandK : 0;
      }
    }

    // ---------------- timetables ----------------
    function retime() {
      for (const l of lines) if (l.mode !== 'metro') for (const d of l.dirs) {
        let t = 0, si = 1; d.sched = [0];
        for (let i = 0; i < d.route.length && si < d.stops.length; i++) {
          const e = d.route[i], free = W.eL[e] / Math.min(W.ev[e], BUSV);
          t += Math.max(free, Math.min(meso.obs[e], free * 6)) * 1.05;
          while (si < d.stops.length && d.stops[si].ri === i) { t += 12; d.sched.push(t); si++; }
        }
        d.stops.forEach((s, i) => { s.timepoint = i > 0 && i < d.stops.length - 1 && (l.mode === 'intercity' || i % 4 === 0); });
        d.run = d.sched[d.sched.length - 1];
        d.recovery = 120 + .1 * d.run;
      }
    }
    retime();

    // ---------------- buses ----------------
    const buses = [];
    const busOf = new Int32Array(meso.cap);
    const boost = new Int16Array(E), base = Float32Array.from(meso.headway);
    let inProc = false;
    const letters = 'ABCDEFGHJKLMNPRSTUVWXYZ';
    const plateFor = (city, i) => real ? 'OD 02 B' + letters[i % letters.length] + ' ' + String(1000 + (i * 37) % 9000) : CODES[city] + ' ' + String(1 + i % 20).padStart(2, '0') + ' P' + letters[(i / 9000 | 0) % letters.length] + ' ' + String(1000 + (i * 7) % 9000).padStart(4, '0');
    // buses needed so that every departure of the day finds one waiting
    function fleetFor(l) {
      let n = 0;
      l.dirs.forEach((d, k) => {
        const o = l.dirs[1 - k]; let need = 0;
        for (const t of d.deps) { let bal = 0; for (const x of d.deps) if (x <= t) bal++; for (const x of o.deps) if (x + o.run + o.recovery <= t) bal--; need = Math.max(need, bal); }
        n += need;
      });
      return Math.max(2, n);
    }
    for (const l of lines) if (l.mode !== 'metro') {
      const cycle = l.dirs.reduce((s, d) => s + d.run + d.recovery, 0), fleet = l.real ? fleetFor(l) : Math.ceil(cycle / l.headway) + 1;
      l.fleet = fleet;
      l.dirs.forEach((d, k) => { d.next = l.real ? depAfter(d, t0) : t0 + 30 + Math.floor(rnd(seed, l.id, k + 40) * l.headway); });
      for (let i = 0; i < fleet; i++) buses.push({ id: buses.length, line: l, d: i % 2, m: -1, i: 0, si: 0, state: 'layover', ready: t0, slot: -1, start: 0, load: 0, car: null, late: 0, boost: -1, until: 0, plate: plateFor(l.city, buses.length), trips: 0, dwell: 0, stopT: 0 });
    }

    const metrics = {};
    function resetStats() {
      metrics.from = meso.tick;
      metrics.line = lines.map(() => ({ visits: 0, onTime: 0, delay: 0, delay2: 0, hw: 0, hw2: 0, hwN: 0, bunched: 0, boarded: 0, left: 0, waitInt: 0, trips: 0, tripT: 0, tripL: 0, departures: 0, lateDepartures: 0, missed: 0, cancelled: 0, asks: 0 }));
      for (const s of stops) s.waitInt = 0;
    }
    resetStats();

    const trip = b => b.line.dirs[b.d];
    function arrivals(st, T) {
      const dt = T - st.last; if (dt <= 0) return;
      const n = poisson(st.rate * dt / 3600, rnd(seed, st.id, st.visits * 2), rnd(seed, st.id, st.visits * 2 + 1));
      const w = st.wait * dt + n * dt / 2;
      st.waitInt += w; st.wait += n; st.last = T; st.visits++;
    }
    // A bus reaches stop number si: people get off and on. Returns how long it stands there.
    function serve(b, si) {
      const T = meso.tick, d = trip(b), st = d.stops[si], M = metrics.line[b.line.id];
      const lastStop = si === d.stops.length - 1;
      arrivals(st, T);
      let off = b.load;
      if (!lastStop && si > 0) {
        let down = 0; for (let j = si; j < d.stops.length; j++) down += d.stops[j].weight;
        off = Math.min(b.load, Math.round(b.load * st.weight / down));
      } else if (si === 0) off = 0;
      b.load -= off;
      const rider = J && J.riding === b && (J.leg.to === st || J.off) ? 1 : 0;
      if (rider) alight(st);
      let on = 0;
      if (!lastStop) {
        const mine = J && J.state === 'waiting' && J.leg.from.line === st.line && J.leg.from.dir === st.dir && J.leg.from.seq === st.seq ? 1 : 0;
        if (mine && !passBy(b)) { if (b.load < CAP) board(b); else event('full', 'The bus is full, so you wait for the next one'); }
        on = Math.min(st.wait, CAP - b.load - (J && J.riding === b ? 1 : 0));
        on = Math.max(0, on);
        st.wait -= on; b.load += on;
        M.boarded += on; M.left += st.wait;
      }
      let dwell = off || on || (J && J.riding === b) || rider ? 4 + Math.max(2.5 * on, 1.5 * off) : 0;
      const sched = b.start + d.sched[si];
      if (ctl.holding && st.timepoint && T + dwell < sched) dwell = Math.min(sched - T, dwell + 240);
      if (si > 0) {
        const dev = T + dwell - sched;
        M.visits++; M.delay += dev; M.delay2 += dev * dev; if (dev >= EARLY && dev <= LATE) M.onTime++;
      }
      if (!lastStop) {
        if (st.lastBus >= metrics.from) {
          const h = T - st.lastBus;
          M.hw += h; M.hw2 += h * h; M.hwN++; if (h < .25 * b.line.headway) M.bunched++;
        }
        st.lastBus = T;
      }
      b.si = si + 1;
      return Math.ceil(dwell);
    }
    // serve every stop up to route index ri that has not been served yet
    function serveUpTo(b, ri) {
      const d = trip(b); let dwell = 0;
      while (b.si < d.stops.length && d.stops[b.si].ri <= ri) dwell += serve(b, b.si);
      return dwell;
    }

    function hold(b, until, state) {
      meso.cState[b.m] = HELD; meso.cEdge[b.m] = -1;
      b.state = state; b.until = until; b.car = null;
      unboost(b, false);
    }
    function endTrip(b, ok) {
      const T = meso.tick, d = trip(b), M = metrics.line[b.line.id];
      if (ok) { serveUpTo(b, d.route.length - 1); M.trips++; M.tripT += T - b.start; M.tripL += d.length; }
      else M.cancelled++;
      if (J && J.riding === b) { J.riding = null; event('broken', 'The bus could not finish its trip. You get off and find another way'); replan(); }
      b.load = 0; b.d ^= 1; b.slot = -1; b.state = 'layover'; b.ready = T + (ok ? 60 : 600); b.car = null; b.trips++;
    }

    function create(b) {
      if (!meso.nFree) return false;
      const car = meso.freeCars[--meso.nFree];
      meso.vtype[car] = 2; meso.cDest[car] = -2; meso.cHome[car] = b.line.city; meso.cVar[car] = 0; meso.cHops[car] = 0;
      meso.live[b.line.city]++; meso.count++; meso.stats.spawned++;
      meso.cState[car] = HELD; meso.cEdge[car] = -1;
      b.m = car; busOf[car] = b.id + 1;
      return true;
    }
    // put a standing bus back on the road, at route index k
    function launch(b, k, force) {
      const f = trip(b).route[k], car = b.m;
      if (meso.closed[f]) return false;
      if (meso.micro[f] && meso.onHandover) {
        const was = b.state, wi = b.i;
        b.state = 'run'; b.i = k; meso.cState[car] = MICRO; meso.cEdge[car] = f; meso.inMicro++;
        if (meso.onHandover(car, f) === false) { meso.inMicro--; meso.cState[car] = HELD; meso.cEdge[car] = -1; b.state = was; b.i = wi; return false; }
        return true;
      }
      if (!force && meso.onEdge[f] + meso.reserved[f] >= meso.store[f]) return false;
      b.state = 'run'; b.i = k; push.call(meso, car, f, meso.t);
      return true;
    }

    // ---------------- bus priority in the queue engine ----------------
    // While a late bus queues on an approach, that approach empties faster and every other approach of the
    // junction empties more slowly; when the bus has gone through, the others are held for 4 more seconds.
    const junction = n => {
      let k = 0; for (let i = W.inStart[n]; i < W.inStart[n + 1]; i++) k++;
      return k > 2 || (k === 2 && !(W.erev[W.inList[W.inStart[n]]] >= 0 && W.erev[W.inList[W.inStart[n] + 1]] >= 0));
    };
    function applyNode(n) {
      let any = 0; for (let i = W.inStart[n]; i < W.inStart[n + 1]; i++) any += boost[W.inList[i]];
      for (let i = W.inStart[n]; i < W.inStart[n + 1]; i++) {
        const e = W.inList[i];
        meso.headway[e] = !any ? base[e] : boost[e] ? base[e] / 1.6 : base[e] * 1.3;
      }
    }
    function unboost(b, passed) {
      const e = b.boost; if (e < 0) return;
      b.boost = -1; boost[e]--; const n = W.eb[e]; applyNode(n);
      if (passed) for (let i = W.inStart[n]; i < W.inStart[n + 1]; i++) {
        const o = W.inList[i];
        if (o !== e && o !== W.erev[e]) meso.nextFree[o] = Math.max(meso.nextFree[o], meso.tick + 4);
      }
    }
    function priority(b) {
      const car = b.m, late = ctl.priority && b.state === 'run' && b.late > 60;
      if (b.car) { if (b.car.m === car) { if (late && !b.car.prio) metrics.line[b.line.id].asks++; b.car.prio = late; } unboost(b, false); return; }
      const e = late && meso.cState[car] === QUEUED ? meso.cEdge[car] : -1;
      if (e !== b.boost) {
        unboost(b, true);
        if (e >= 0 && junction(W.eb[e])) { b.boost = e; boost[e]++; applyNode(W.eb[e]); metrics.line[b.line.id].asks++; }
      }
      // at the head of its queue the late bus does not wait for its turn
      if (b.boost >= 0 && meso.head[e] === car && meso.nextFree[e] > meso.tick) meso.nextFree[e] = meso.tick;
    }

    // ---------------- metro ----------------
    const trains = [];
    let trainId = 0;
    function metroTick(T) {
      for (const l of metro) for (const d of l.dirs) if (T >= d.next) {
        trains.push({ id: trainId++, line: l, d: d.id, start: d.next, si: 0, load: 0, plate: l.number + ' train ' + trainId });
        d.next += l.headway; metrics.line[l.id].departures++;
      }
      for (let i = trains.length - 1; i >= 0; i--) {
        const tr = trains[i], d = tr.line.dirs[tr.d];
        while (tr.si < d.stops.length && T >= tr.start + d.sched[tr.si]) {
          const si = tr.si++, st = d.stops[si], M = metrics.line[tr.line.id], last = si === d.stops.length - 1;
          arrivals(st, T);
          let down = 0; for (let j = si; j < d.stops.length; j++) down += d.stops[j].weight;
          tr.load -= last ? tr.load : si ? Math.min(tr.load, Math.round(tr.load * st.weight / down)) : 0;
          if (J && J.riding === tr && (J.leg.to === st || J.off)) alight(st);
          if (!last) {
            if (J && J.state === 'waiting' && J.leg.from === st && !passBy(tr)) board(tr);
            const on = Math.max(0, Math.min(st.wait, 900 - tr.load));
            st.wait -= on; tr.load += on; M.boarded += on; M.left += st.wait;
          }
          if (si) { M.visits++; M.onTime++; }
          if (!last) { if (st.lastBus >= metrics.from) { const h = T - st.lastBus; M.hw += h; M.hw2 += h * h; M.hwN++; } st.lastBus = T; }
        }
        if (tr.si >= d.stops.length) trains.splice(i, 1);
      }
    }

    // ---------------- one step of the timetable (whole seconds) ----------------
    function tick() {
      const T = meso.tick;
      for (const b of buses) {
        const l = b.line, d = trip(b), M = metrics.line[l.id];
        if (b.state === 'layover') {
          if (b.slot < 0) {
            if (T < b.ready) continue;
            const skip = l.real ? 900 : l.headway;
            while (d.next < T - skip) { bump(l, d); M.missed++; }
            if (l.real) { // nothing due here soon but overdue at the other end: go there empty
              const o = l.dirs[1 - b.d]; if (o.next < T - 60 && d.next > T + 600) { b.d ^= 1; b.ready = T + 60; continue; }
              if (d.next > T + 1200) continue;
            }
            b.slot = d.next; bump(l, d);
          }
          if (T < b.slot || T < b.ready) continue;
          if (b.m < 0 && !create(b)) continue;
          b.start = b.slot; b.si = 0; b.i = 0; b.load = 0; b.late = T - b.slot;
          meso.cHops[b.m] = 0;
          M.departures++; if (T - b.slot > LATE) M.lateDepartures++;
          b.state = 'dwell'; b.until = T + serve(b, 0); b.i = -1;
        }
        if (b.state === 'dwell') {
          if (T >= b.until) launch(b, b.i + 1, T >= b.until + 60);
          if (b.state === 'dwell') continue;
        }
        const si = Math.min(b.si, d.stops.length - 1);
        b.late = T - (b.start + d.sched[si]);
        priority(b);
      }
      metroTick(T);
      if (J) journeyTick(T);
    }

    // ---------------- hooks into the queue engine ----------------
    const push = meso._push, release = meso._release, nextEdge = meso.nextEdge, alternative = meso._alternative, finish = meso.finish, process = meso._process, oTick = meso._tick;
    const busCar = car => busOf[car] ? buses[busOf[car] - 1] : null;
    // The bus has come off the end of its road: stop there if a stop or the terminal is due.
    function arrive(b) {
      const d = trip(b);
      if (b.i === d.route.length - 1) { hold(b, 0, 'layover'); endTrip(b, true); return true; }
      const dwell = serveUpTo(b, b.i);
      if (dwell <= 0) return false;
      if (opts.blockOneLane && W.elanes[d.route[b.i]] === 1) meso.nextFree[d.route[b.i]] = meso.tick + dwell;
      hold(b, meso.tick + dwell, 'dwell');
      return true;
    }
    meso._process = function (e) { inProc = true; process.call(this, e); inProc = false; };
    meso._push = function (car, e, enter) {
      const b = busCar(car);
      if (b && b.state === 'run') {
        const r = trip(b).route;
        if (inProc) { if (arrive(b)) return; b.i++; }
        else if (e === r[b.i + 1]) b.i++;
        b.car = null;
      }
      push.call(this, car, e, enter);
    };
    const handover = meso.onHandover;
    meso.onHandover = function (car, f) {
      const b = busCar(car);
      if (!b) return handover ? handover(car, f) : false;
      if (inProc && b.state === 'run') {
        const i = b.i;
        if (i === trip(b).route.length - 1 || b.si < trip(b).stops.length && trip(b).stops[b.si].ri <= i) {
          meso.inMicro--;
          if (arrive(b)) return true;
          meso.inMicro++;
        }
        b.i++;
        if (handover(car, f) === false) { b.i--; return false; }
        return true;
      }
      return handover(car, f);
    };
    meso.nextEdge = function (car, node) {
      const b = busCar(car);
      if (!b) return nextEdge.call(this, car, node);
      const r = trip(b).route;
      if (b.i + 1 < r.length) return r[b.i + 1];
      const back = W.erev[r[b.i]];
      return back >= 0 ? back : W.outList[W.outStart[node]];
    };
    meso._alternative = function (car, node, avoid, back, needRoom) {
      return busOf[car] ? -1 : alternative.call(this, car, node, avoid, back, needRoom);
    };
    meso._release = function (car) {
      const b = busCar(car);
      if (b) { busOf[car] = 0; unboost(b, false); b.m = -1; endTrip(b, false); }
      release.call(this, car);
    };
    meso.finish = function (car) { // the detailed engine is done with this car: a bus stays ours
      const b = busCar(car);
      if (!b) return finish.call(this, car);
      if (this.cState[car] !== MICRO) return false;
      this.inMicro--;
      const ok = b.i >= trip(b).route.length - 1;
      hold(b, 0, 'layover'); endTrip(b, ok);
      return true;
    };
    meso._tick = function () { oTick.call(this); tick(); };

    // ---------------- hooks into the detailed engine ----------------
    const extend = sim.extend, want = sim.want, step = sim.step;
    sim.extend = function (c) {
      const b = busCar(c.m);
      if (!b) return extend.call(this, c);
      const r = trip(b).route;
      let k = Math.max(0, b.i); while (k < r.length && r[k] !== c.e) k++;
      if (k >= r.length) k = r.indexOf(c.e);
      if (k < 0) return;
      b.i = k; b.car = c;
      if (c.tripRoute !== r || c.r[c.i] !== c.e) { c.r = r.slice(k); c.i = 0; c.tripRoute = r; }
      c.fin = true;
    };
    sim.want = function (c, e) { return c.kind === 'bus' && c.m >= 0 && busOf[c.m] ? Math.min(e.v, BUSV) : want.call(this, c, e); };
    sim.step = function (dt) {
      step.call(this, dt);
      for (const c of this.cars) {
        if (!(c.m >= 0) || !busOf[c.m]) continue;
        const b = buses[busOf[c.m] - 1], d = trip(b);
        if (c.tripRoute !== d.route) continue;
        b.car = c;
        while (b.i < d.route.length - 1 && d.route[b.i] !== c.e && d.route[b.i + 1] === c.e) b.i++;
        if (b.stopping) {
          b.dwell -= dt;
          if (b.dwell <= 0 && clearBehind(c)) { b.stopping = false; c.parked = false; c.stay = 0; c.dwell = 0; }
          continue;
        }
        const st = d.stops[b.si];
        if (!st || st.ri !== b.i || st.edge !== c.e || b.si === d.stops.length - 1) {
          if (st && st.ri < b.i) serve(b, b.si);
          continue;
        }
        const gap = st.s - c.s;
        if (gap > 3) { if (gap < 80) c.v = Math.min(c.v, Math.sqrt(2 * 1.5 * gap) + .6); continue; }
        const dwell = serve(b, b.si);
        if (dwell > 0) { // into the bay, off the carriageway
          b.stopping = true; b.dwell = dwell; c.parked = true; c.stay = 1e12; c.dwell = 0; c.v = 0; c.lane = c.lat = 0; c.pt = this.t;
          this.unclaim(c);
        }
      }
    };
    function clearBehind(c) {
      for (const o of sim.cars) if (o !== c && !o.parked && o.e === c.e && o.lane === 0 && o.s > c.s - c.k.len - Math.max(6, o.v * 1.5) && o.s - o.k.len < c.s + 2) return false;
      return true;
    }
    const off = H.off;
    H.off = function (k) {
      for (const c of sim.cars) if (c.e === k && c.m >= 0 && busOf[c.m]) { const b = buses[busOf[c.m] - 1]; b.stopping = false; c.parked = false; c.stay = 0; b.car = null; }
      off.call(this, k);
    };

    // ---------------- queries ----------------
    const held = () => { let n = 0; for (const b of buses) if (b.m >= 0 && meso.cState[b.m] === HELD) n++; return n; };
    const refOf = v => v && v.m >= 0 ? { m: v.m, c: v.car && v.car.m === v.m ? v.car : null } : null;
    const find = ref => { if (!ref) return null; const m = ref.c ? ref.c.m : ref.m; return m >= 0 ? busCar(m) : null; };
    const plate = ref => { const b = find(ref); return b ? b.plate : null; };
    function position(b) {
      if (b.car && b.car.m === b.m) return { x: b.car.x, y: b.car.y };
      const d = trip(b);
      let e = b.m >= 0 && meso.cState[b.m] === QUEUED ? meso.cEdge[b.m] : -1, u = .5;
      if (e < 0) { const i = Math.max(0, Math.min(d.route.length - 1, b.i)); e = d.route[i]; u = b.state === 'layover' ? 0 : .9; }
      else u = Math.max(0, Math.min(1, (meso.t - meso.cEnter[b.m]) / (meso.cExit[b.m] - meso.cEnter[b.m])));
      return { x: NX[W.ea[e]] + (NX[W.eb[e]] - NX[W.ea[e]]) * u, y: NY[W.ea[e]] + (NY[W.eb[e]] - NY[W.ea[e]]) * u };
    }
    function trainPosition(tr) {
      const d = tr.line.dirs[tr.d], t = meso.t - tr.start;
      let i = 0; while (i < d.sched.length - 2 && t > d.sched[i + 1]) i++;
      const a = d.stops[i], b = d.stops[i + 1], u = Math.max(0, Math.min(1, (t - d.sched[i]) / (d.sched[i + 1] - d.sched[i] - 40)));
      return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
    }

    function stats() {
      const T = meso.tick;
      const make = () => ({ visits: 0, onTime: 0, delay: 0, delay2: 0, hw: 0, hw2: 0, hwN: 0, bunched: 0, boarded: 0, left: 0, waitInt: 0, trips: 0, tripT: 0, tripL: 0, departures: 0, lateDepartures: 0, missed: 0, cancelled: 0, asks: 0, ewt: 0, ewtN: 0 });
      const finishRow = r => ({
        onTime: r.visits ? r.onTime / r.visits : 0, delay: r.visits ? r.delay / r.visits : 0,
        wait: r.boarded ? r.waitInt / r.boarded : 0, excessWait: r.ewtN ? r.ewt / r.ewtN : 0,
        bunching: r.hwN ? r.bunched / r.hwN : 0, carried: Math.round(r.boarded), leftBehind: Math.round(r.left),
        busSpeed: r.tripT ? r.tripL / r.tripT * 3.6 : 0, trips: r.trips, departures: r.departures,
        lateDepartures: r.lateDepartures, missed: r.missed, cancelled: r.cancelled, priorityRequests: r.asks });
      const all = make(), per = lines.map((l, i) => {
        const r = { ...make(), ...metrics.line[i] };
        r.waitInt = 0;
        for (const d of l.dirs) for (const s of d.stops) r.waitInt += s.waitInt + s.wait * (T - s.last);
        // excess wait: waiting at random times for the headways seen, minus the timetable headway
        if (r.hwN) { r.ewt = Math.max(0, r.hw2 / (2 * r.hw) - l.headway / 2) * r.hwN; r.ewtN = r.hwN; }
        if (l.mode !== 'metro') for (const k in all) all[k] += r[k];
        return { id: l.id, number: l.number, name: l.name, mode: l.mode, headway: l.headway, ...finishRow(r) };
      });
      return { seconds: T - metrics.from, overall: finishRow(all), lines: per };
    }

    function departures(stop, n = 3) {
      const l = lines[stop.line], d = l.dirs[stop.dir], T = meso.tick, out = [];
      if (l.mode === 'metro') {
        for (const tr of trains) if (tr.line === l && tr.d === stop.dir && tr.si <= stop.seq) out.push(tr.start + d.sched[stop.seq] - T);
        for (let k = 0; out.length < n; k++) out.push(d.next + k * l.headway + d.sched[stop.seq] - T);
      } else {
        for (const b of buses) if (b.line === l && b.d === stop.dir && b.state !== 'layover' && b.si <= stop.seq) out.push(Math.max(0, b.start + d.sched[stop.seq] + Math.max(0, b.late) - T));
        if (l.real) for (let k = 0, t = T; k < n; k++) { t = depAfter(d, t + 1); if (t === Infinity) break; out.push(t + d.sched[stop.seq] - T); }
        else for (let k = 0; out.length < n; k++) out.push(Math.max(0, d.next + k * l.headway + d.sched[stop.seq] - T));
      }
      return out.sort((a, b) => a - b).slice(0, n);
    }

    // ---------------- journeys ----------------
    const SG = new Map();
    for (const s of stops) { const k = pk(NX[s.node], NY[s.node]); if (!SG.has(k)) SG.set(k, []); SG.get(k).push(s); }
    function stopsNear(x, y, R) {
      const out = [], m = Math.ceil(R / 400);
      for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++)
        for (const s of SG.get(pk(x + i * 400, y + j * 400)) || []) { const d = dist(x, y, s.x, s.y); if (d < R) out.push([s, d * 1.25 / WALK]); }
      return out;
    }
    const transfers = stops.map(s => stopsNear(s.x, s.y, 350).filter(q => q[0].line !== s.line));
    function reliability(l) {
      const m = metrics.line[l.id];
      if (l.mode === 'metro') return { delay: 0, sd: 20 };
      if (m.visits < 20) return { delay: 60, sd: 150 };
      const d = m.delay / m.visits;
      return { delay: d, sd: Math.sqrt(Math.max(400, m.delay2 / m.visits - d * d)) };
    }
    function search(x, y, tx, ty, banned) {
      const INF = 1e12, best = new Float64Array(stops.length).fill(INF), from = new Array(stops.length).fill(null);
      let marked = new Map();
      for (const [s, w] of stopsNear(x, y, 1100)) if (w < best[s.id]) { best[s.id] = w; from[s.id] = { walk: w, prev: null, at: s }; marked.set(s.id, from[s.id]); }
      let found = null, foundT = INF;
      const egress = new Map(stopsNear(tx, ty, 1100).map(q => [q[0].id, q[1]]));
      for (let round = 0; round < 4 && marked.size; round++) {
        const next = new Map(), byDir = new Map();
        for (const [id, lab] of marked) {
          const s = stops[id]; if (banned.has(s.line)) continue;
          const k = s.line * 2 + s.dir;
          if (!byDir.has(k)) byDir.set(k, []); byDir.get(k).push([s, lab]);
        }
        for (const [k, list] of byDir) {
          const l = lines[k >> 1], d = l.dirs[k & 1], rel = reliability(l), avg = l.headway / 2 + (l.mode === 'metro' ? 0 : 30);
          const waitAt = (i, t) => l.real ? depAfter(d, meso.tick + t - d.sched[i]) + d.sched[i] - meso.tick - t + 30 : avg;
          list.sort((a, b) => a[0].seq - b[0].seq);
          let board = null, bt = INF, p = 0;
          for (let i = list[0][0].seq; i < d.stops.length; i++) {
            const s = d.stops[i];
            if (board) {
              const t = bt + d.sched[i] - d.sched[board.stop.seq];
              if (t + 45 < best[s.id]) {
                best[s.id] = t + 45; // changing has a small cost, so pointless changes lose
                const lab = { ride: l, fromStop: board.stop, to: s, wait: board.wait, time: d.sched[i] - d.sched[board.stop.seq], prev: board.lab, at: s };
                from[s.id] = lab; next.set(s.id, lab);
              }
            }
            while (p < list.length && list[p][0].seq === i) {
              const [st, lab] = list[p++], t = lab.t0 ?? best[st.id], wait = waitAt(i, t);
              if (t + wait < bt - (board ? d.sched[i] - d.sched[board.stop.seq] : 0)) { board = { stop: st, lab, wait }; bt = t + wait; }
            }
          }
        }
        for (const [id, lab] of next) {
          if (egress.has(id) && best[id] + egress.get(id) < foundT) { foundT = best[id] + egress.get(id); found = { lab, egress: egress.get(id) }; }
        }
        const walked = new Map(next);
        for (const [id, lab] of next) for (const [s, w] of transfers[id]) if (best[id] + w < best[s.id]) {
          best[s.id] = best[id] + w;
          const q = { walk: w, prev: lab, at: s }; from[s.id] = q; walked.set(s.id, q);
        }
        marked = walked;
      }
      return found;
    }
    function driveTime(a, b) {
      const r = path(a, b, e => Math.max(W.eL[e] / W.ev[e], meso.obs[e]) + 1, -1);
      return r ? r.reduce((s, e) => s + Math.max(W.eL[e] / W.ev[e], meso.obs[e]), 0) : null;
    }
    function plan(fromNode, toNode) {
      const x = NX[fromNode], y = NY[fromNode], tx = NX[toNode], ty = NY[toNode];
      const drive = driveTime(fromNode, toNode), choices = [], seen = new Set();
      const banned = new Set();
      for (let attempt = 0; attempt < 5 && choices.length < 3; attempt++) {
        const f = search(x, y, tx, ty, banned);
        if (!f) break;
        const legs = [];
        for (let lab = f.lab; lab; lab = lab.prev) {
          if (lab.ride) legs.unshift({ mode: lab.ride.mode, line: lab.ride.id, number: lab.ride.number, color: lab.ride.color, from: lab.fromStop, to: lab.to, wait: Math.round(lab.wait), time: Math.round(lab.time) });
          else if (lab.walk > 1) legs.unshift({ mode: 'walk', to: lab.at, from: lab.prev ? lab.prev.at : null, time: Math.round(lab.walk) });
        }
        legs.push({ mode: 'walk', from: f.lab.at, to: null, toNode, time: Math.round(f.egress) });
        const rides = legs.filter(l => l.mode !== 'walk');
        if (!rides.length) break;
        const key = rides.map(l => l.line).join(',');
        // next time, do without one of these lines
        banned.add(rides.reduce((a, b) => b.time > a.time ? b : a).line);
        if (seen.has(key)) continue; seen.add(key);
        const sum = (k, l) => legs.reduce((s, g) => s + (l(g) ? g[k] || 0 : 0), 0);
        const walk = sum('time', g => g.mode === 'walk'), wait = sum('wait', () => true), ride = sum('time', g => g.mode !== 'walk');
        let late = 0, v = 0;
        for (const g of rides) { const r = reliability(lines[g.line]); late += Math.max(0, r.delay) * .5; v += r.sd ** 2 + (lines[g.line].real ? 0 : lines[g.line].headway ** 2 / 12); }
        const eta = walk + wait + ride + late, sd = Math.sqrt(v);
        choices.push({ fromNode, toNode, legs, walk, wait, ride, changes: rides.length - 1, eta: Math.round(eta), range: [Math.round(Math.max(walk + ride, eta - sd)), Math.round(eta + 1.6 * sd)], drive: drive && Math.round(drive) });
      }
      const d = dist(x, y, tx, ty) * 1.25, w = d / WALK;
      if (d < 2500 || !choices.length && d < 6000) choices.push({ fromNode, toNode, legs: [{ mode: 'walk', from: null, to: null, toNode, time: Math.round(w) }], walk: Math.round(w), wait: 0, ride: 0, changes: 0, eta: Math.round(w), range: [Math.round(w * .9), Math.round(w * 1.15)], drive: drive && Math.round(drive) });
      return choices.sort((a, b) => a.eta - b.eta).slice(0, 3);
    }

    // walking follows the streets: the way over the road network, on foot in either direction
    function nearNode(x, y) { let n = 0, bd = Infinity; for (let k = 0; k < N; k++) { const d = (NX[k] - x) ** 2 + (NY[k] - y) ** 2; if (d < bd && W.outStart[k + 1] > W.outStart[k]) { bd = d; n = k; } } return n; }
    function footpath(a, b) {
      const n = nearNode(a.x, a.y), k = nearNode(b.x, b.y), pts = [a];
      const r = n === k ? [] : path(n, k, e => W.etier[e] > 2 ? W.eL[e] * 6 : W.eL[e], -1);
      if (r && r.length) { let L = 0; for (const e of r) L += W.eL[e]; if (L < dist(a.x, a.y, b.x, b.y) * 2.2 + 150) { pts.push(nodeXY(n)); for (const e of r) pts.push(nodeXY(W.eb[e])); } }
      pts.push(b);
      // no doubling back at the ends
      if (pts.length > 3 && dist(pts[0].x, pts[0].y, pts[2].x, pts[2].y) < dist(pts[1].x, pts[1].y, pts[2].x, pts[2].y)) pts.splice(1, 1);
      const m = pts.length; if (m > 3 && dist(pts[m - 1].x, pts[m - 1].y, pts[m - 3].x, pts[m - 3].y) < dist(pts[m - 2].x, pts[m - 2].y, pts[m - 3].x, pts[m - 3].y)) pts.splice(m - 2, 1);
      let len = 0; const at = [0]; for (let i = 1; i < pts.length; i++) at.push(len += dist(pts[i].x, pts[i].y, pts[i - 1].x, pts[i - 1].y));
      return { pts, at, len };
    }
    function along(l, u) { const s = u * l.len; let i = 1; while (i < l.at.length - 1 && l.at[i] < s) i++; const a = l.pts[i - 1], b = l.pts[i], f = Math.max(0, Math.min(1, (s - l.at[i - 1]) / Math.max(.01, l.at[i] - l.at[i - 1]))); return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, dx: b.x - a.x, dy: b.y - a.y }; }
    let J = null;
    function event(type, text) {
      if (!J) return;
      const e = { t: meso.tick, type, text }; J.events.push(e); T.onEvent && T.onEvent(e);
    }
    const nodeXY = n => ({ x: NX[n], y: NY[n] });
    function startLeg(i) {
      const g = J.choice.legs[i];
      J.i = i; J.leg = g; J.since = meso.tick; J.riding = null;
      if (!g) { J.state = 'arrived'; event('arrived', 'You have arrived'); return; }
      if (g.mode === 'walk') {
        J.state = 'walking'; J.until = meso.tick + g.time; J.line = footpath(J.pos, g.to ? { x: g.to.x, y: g.to.y } : nodeXY(g.toNode));
        event('walk', 'Walk to ' + (g.to ? g.to.name : 'your destination') + ', about ' + Math.max(1, Math.round(g.time / 60)) + ' min');
      } else {
        J.state = 'waiting'; J.pos = { x: g.from.x, y: g.from.y };
        J.planned = departures(g.from, 1)[0];
        event('wait', 'Wait at ' + g.from.name + ' for ' + g.number + ', due in about ' + Math.round(J.planned / 60) + ' min');
      }
    }
    // the person chose to let the next one go
    function passBy(v) { if (!J.pass) return false; J.pass = false; J.since = meso.tick; J.missed = 0; J.planned = departures(J.leg.from, 2)[1] || 600; event('pass', 'You let this ' + (v.m === undefined ? 'train' : 'bus') + ' go. Next one in about ' + Math.max(1, Math.round(J.planned / 60)) + ' min'); return true; }
    function board(v) {
      J.state = 'riding'; J.riding = v;
      event('board', 'Boarded ' + J.leg.number + ' (' + v.plate + ') at ' + J.leg.from.name);
    }
    function alight(st) {
      J.riding = null; J.pos = { x: st.x, y: st.y };
      event('alight', 'Got off at ' + st.name);
      const early = J.off && J.leg.to !== st; J.off = false;
      if (early) return replan();
      startLeg(J.i + 1);
    }
    function replan() {
      const at = J.pos, to = J.choice.toNode;
      let n = 0, bd = Infinity; for (let k = 0; k < N; k++) { const d = (NX[k] - at.x) ** 2 + (NY[k] - at.y) ** 2; if (d < bd) { bd = d; n = k; } }
      const c = plan(n, to)[0];
      if (!c) { J.state = 'stranded'; event('stranded', 'No way to get there by public transport from here'); return; }
      J.choice = c; J.pos = nodeXY(n); event('replan', 'New plan from here'); startLeg(0);
    }
    function journeyTick(now) {
      if (J.state === 'walking') {
        const u = Math.min(1, (now - J.since) / Math.max(1, J.until - J.since));
        J.pos = along(J.line, u);
        if (now >= J.until) startLeg(J.i + 1);
      } else if (J.state === 'waiting') {
        if (!J.missed && now - J.since > J.planned + 180) { J.missed = J.i + 1; event('missed', 'The planned ' + J.leg.number + ' has not come. Next one in about ' + Math.round(departures(J.leg.from, 1)[0] / 60) + ' min'); }
        if (now - J.since > 3 * lines[J.leg.line].headway + 600) { J.since = now; J.planned = 1e9; event('replan', 'Waited too long, looking for another way'); replan(); }
      } else if (J.state === 'riding') J.pos = J.riding.m === undefined ? trainPosition(J.riding) : position(J.riding);
    }
    function startJourney(choice) {
      J = { choice, events: [], pos: nodeXY(choice.fromNode), start: meso.tick, riding: null, missed: 0, state: 'walking', i: 0 };
      const me = J;
      const api = {
        get state() { return me.state; }, get events() { return me.events; }, get position() { return me.pos; },
        get leg() { return me.leg; }, get vehicle() { return me.riding; },
        ref: () => me.riding && me.riding.m !== undefined ? refOf(me.riding) : null,
        get choice() { return me.choice; }, get index() { return me.i; }, get line() { return me.state === 'walking' ? me.line : null; },
        get due() { return me.state === 'waiting' ? departures(me.leg.from, 1)[0] : me.state === 'walking' ? me.until - meso.tick : null; }, // seconds
        get passing() { return !!me.pass; }, get leaving() { return !!me.off; },
        letGo: on => { if (me.state === 'waiting') me.pass = on !== false; }, getOff: on => { if (me.state === 'riding') me.off = on !== false; },
        nextStop: () => { const v = me.riding; if (!v) return null; const d = v.m === undefined ? v.line.dirs[v.d] : trip(v); return d.stops[Math.min(v.si, d.stops.length - 1)]; },
        stopsLeft: () => { const v = me.riding; return v ? Math.max(0, me.leg.to.seq - v.si + 1) : 0; },
        cancel: () => { if (J === me) J = null; me.state = 'cancelled'; } };
      T.journey = api;
      startLeg(0);
      return api;
    }

    // real timetables need a time of day. Buses that should already be under way are put on the road part of the way along.
    function underWay() {
      const T = meso.tick;
      for (const l of lines) if (l.real) l.dirs.forEach((d, k) => {
        for (const s of d.deps) {
          const ago = ((tod(T) - s) % DAY + DAY) % DAY; if (ago < 60 || ago > d.run - 60) continue;
          const b = buses.find(b => b.line === l && b.state === 'layover' && b.m < 0 && !b.seeded); if (!b) continue;
          let i = 0, x = 0; const f = ago / d.run * d.length; while (i < d.route.length - 2 && x < f) x += W.eL[d.route[i++]];
          if (!create(b)) return;
          b.seeded = true; b.d = k; b.slot = b.start = T - ago; b.load = 8 + (s / 60 + l.id * 7) % 25 | 0; b.late = 0; b.si = d.stops.findIndex(q => q.ri >= i); if (b.si < 1) b.si = 1;
          b.state = 'dwell'; b.until = T; b.i = i - 1; launch(b, i, true);
        }
      });
      for (const b of buses) b.seeded = false;
    }
    function setClock(min) {
      if (!real) return; const T = meso.tick; clockAt = min * 60 - T;
      for (const b of buses) if (b.state === 'layover') { b.slot = -1; b.ready = Math.min(b.ready, T); }
      for (const l of lines) if (l.real) for (const d of l.dirs) d.next = depAfter(d, T);
      underWay();
    }
    if (real) underWay();

    const T = {
      real: real ? { valid: real.valid } : null, clock: () => real ? tod(meso.t) : null, setClock,
      timetable: l => l.real ? l.dirs.map(d => ({ from: d.from, to: d.to, times: d.deps.map(s => ({ t: s, ac: d.ac.has(s) })), stops: d.stops.map((s, i) => ({ name: s.name, after: d.sched[i] })) })) : null,
      lines, stops, buses, trains, footpath, journey: null, onEvent: null, control: ctl,
      setControl(c) { Object.assign(ctl, c); },
      geometry: l => l.mode === 'metro' ? [l.pts.map(p => [p.x, p.y])] : l.dirs.map(d => [[NX[W.ea[d.route[0]]], NY[W.ea[d.route[0]]]], ...d.route.map(e => [NX[W.eb[e]], NY[W.eb[e]]])]),
      refOf, busOf: find, plate, position, trainPosition, held, departures, stats, resetStats, retime, plan, startJourney, driveTime,
      info(ref) {
        const b = find(ref); if (!b) return null;
        const d = trip(b), next = d.stops[Math.min(b.si, d.stops.length - 1)];
        return { plate: b.plate, line: b.line.number, name: b.line.name, to: d.to, nextStop: next.name, passengers: b.load, capacity: CAP, lateSeconds: b.state === 'layover' ? 0 : Math.round(b.late), state: b.state === 'layover' ? 'At the terminal' : b.state === 'dwell' || b.stopping ? 'At a stop' : 'Driving' };
      }
    };
    return T;
  }
  return { attach };
})();
if (typeof module !== 'undefined') module.exports = Transit;
