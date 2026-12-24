// What a traffic analyst needs, collected by watching. Attach from outside: const ST = Stats.attach(H,{plate})
// It reads the engines and never writes to them: no random numbers, no changed decisions.
// Instance methods wrapped: meso._push, _spawn, _leave, finish, closeEdge; sim.crash, addHazard, clearHazard; H.step, enter, off.
// Times are simulated seconds (meso.t). Speeds are km/h. Density and "car flow" are in car equivalents (a bike is 0.3).
//
// Coverage, read this before using any crash figure: crashes (and flat batteries, unsafe moves) can only happen
// on roads run by the detailed engine. Crash rates divide by detailed km only. No detailed km means no rate
// (null), never zero.
const Stats = (() => {
  const UNITS = [10, 8, 28, 25, 3];                    // tenths of a car, as in meso.js
  const PERIOD = 30;                                   // every road is looked at once in this many seconds
  const JAM_RATIO = .35, JAM_FILL = .6, JAM_HOLD = 60; // under 35% of free speed, over 60% full, for 60 s
  const WIN = 450;                                     // half window for road rankings (so 7.5 to 15 minutes)
  const FWIN = 300;                                    // half window for flow per road
  const F = ['secs', 'vehSec', 'vSec', 'lost', 'km', 'detKm', 'trips', 'crashes', 'unsafe', 'jamSec', 'detSec'];
  const I = {}; F.forEach((f, i) => I[f] = i);
  const NF = F.length;
  const TIERS = ['local road', 'urban road', 'city road', 'bypass', 'state highway', 'national highway', 'ramp'];
  const SERIES = ['vehicles', 'detailed', 'speed', 'delay', 'trips', 'km', 'detailedKm', 'crashes', 'crashRate', 'unsafe', 'jams'];

  function attach(H, opt = {}) {
    if (H.stats_) return H.stats_;
    const W = H.W, m = H.meso, sim = H.sim, V = H.V, E = W.E, NC = W.cities.length;
    const COLS = NC + 2, BETWEEN = NC, ALL = NC + 1;
    const col = new Uint8Array(E);
    for (let e = 0; e < E; e++) col[e] = W.ecity[e] < 0 ? BETWEEN : W.ecity[e];
    const colOf = city => city === 'all' || city == null ? ALL : city === -1 || city === 'between' ? BETWEEN : +city;
    const cityName = c => c === ALL ? 'All' : c === BETWEEN ? 'Between cities' : W.cities[c].name;
    const cityKey = c => c === BETWEEN ? -1 : c;
    const plate = opt.plate || (ref => ref.c.mine ? 'Your car' : 'Car ' + (ref.m >= 0 ? ref.m : ref.c.id));
    const cap = { events: opt.maxEvents || 4000, m1: 1440, m15: 1344, h1: 2160, fd: 1500, watch: 14 };

    // ---------------- event log ----------------
    const log = [], dropped = { events: 0, byType: {}, minutes: 0 };
    let seq = 0;
    function emit(type, o) {
      const ev = { id: ++seq, t: o.t ?? m.t, type, city: o.city, cityName: cityName(o.city < 0 ? BETWEEN : o.city), ...o };
      log.push(ev);
      if (log.length > cap.events) { const d = log.shift(); dropped.events++; dropped.byType[d.type] = (dropped.byType[d.type] || 0) + 1; }
      return ev;
    }
    function nearPlace(x, y) {
      let b = null, bd = 2500 * 2500;
      for (const p of W.places) { const d = (W.nx[p.node] - x) ** 2 + (W.ny[p.node] - y) ** 2; if (d < bd) { bd = d; b = p; } }
      return b ? b.short : '';
    }
    const midX = e => (W.nx[W.ea[e]] + W.nx[W.eb[e]]) / 2, midY = e => (W.ny[W.ea[e]] + W.ny[W.eb[e]]) / 2;
    function placeName(e) {
      if (W.ename[e] >= 0) return W.names[W.ename[e]];
      const near = nearPlace(midX(e), midY(e));
      return (TIERS[W.etier[e]] || 'road').replace(/^./, c => c.toUpperCase()) + (near ? ' near ' + near : '');
    }
    const inText = e => W.ename[e] >= 0 ? placeName(e) : (W.etier[e] === 1 ? 'an ' : 'a ') + placeName(e).replace(/^./, c => c.toLowerCase());
    const at = e => ({ edge: e, road: placeName(e), x: midX(e), y: midY(e), city: cityKey(col[e]) });

    // ---------------- per road ----------------
    const F32 = () => new Float32Array(E);
    const flows = new Uint32Array(E * 2);   // per road, ever: [2e] vehicles that entered, [2e+1] the same in tenths of a car
    const fA = new Uint32Array(E), fB = new Uint32Array(E);              // count at the last two flow snapshots
    const uA = new Uint32Array(E), uB = new Uint32Array(E);
    let tA = m.t, tB = m.t;
    let wLost = F32(), wVeh = F32(), wVel = F32(), pLost = F32(), pVeh = F32(), pVel = F32();
    let wStart = m.t, pStart = m.t;

    // ---------------- time buckets ----------------
    const acc = new Float64Array(COLS * NF);   // gathered since the last flush
    const stores = [['m1', 60], ['m15', 900], ['h1', 3600]].map(([name, size]) => ({ name, size, max: cap[name], list: [] }));
    function bucket(s, t) {
      const k = Math.floor((t - 1e-6) / s.size);
      let b = s.list[s.list.length - 1];
      if (!b || b.k < k) {
        s.list.push(b = { k, d: new Float64Array(COLS * NF) });
        if (s.list.length > s.max) { s.list.shift(); if (s.name === 'm1') dropped.minutes++; }
      }
      return b;
    }
    function flush(t) {
      for (let f = 0; f < NF; f++) { let s = 0; for (let c = 0; c <= BETWEEN; c++) s += acc[c * NF + f]; acc[ALL * NF + f] = f === I.secs ? acc[f] : s; }
      for (const s of stores) { const d = bucket(s, t).d; for (let i = 0; i < d.length; i++) d[i] += acc[i]; }
      acc.fill(0);
    }

    // ---------------- snapshot of who is where (queue engine roads) ----------------
    const zero = () => new Float64Array(COLS * 3);    // vehicles, sum of speed, sum of share of free speed lost
    let snap = zero(), build = zero(), cursor = 0;

    // ---------------- jams ----------------
    const since = new Float64Array(E).fill(-1), calm = new Uint8Array(E), jamOf = new Int32Array(E), ratio = new Float32Array(E).fill(1);
    const active = new Map(), ended = [];
    let jamId = 0;
    const touching = e => {
      const out = [];
      for (const n of [W.ea[e], W.eb[e]]) {
        for (let i = W.outStart[n]; i < W.outStart[n + 1]; i++) out.push(W.outList[i]);
        for (let i = W.inStart[n]; i < W.inStart[n + 1]; i++) out.push(W.inList[i]);
      }
      return out;
    };
    function join(e, t) {
      const ids = new Set();
      for (const f of touching(e)) if (jamOf[f] && f !== e) ids.add(jamOf[f]);
      let j = null;
      for (const id of ids) { const o = active.get(id); if (!j || o.start < j.start) j = o; }
      if (!j) {
        j = { id: ++jamId, start: since[e], edges: new Set(), peakRoads: 0, peakMetres: 0, metres: 0, worstRatio: 2, worst: e };
        active.set(j.id, j);
        jamOf[e] = j.id; j.edges.add(e); j.metres += W.eL[e]; worse(j, e);
        emit('jam start', { ...at(e), since: j.start, jam: j.id, text: 'Jam formed on ' + inText(e) + '.' });
        return;
      }
      for (const id of ids) if (id !== j.id) {   // two jams have met: they are one now
        const o = active.get(id);
        for (const f of o.edges) { jamOf[f] = j.id; j.edges.add(f); }
        j.metres += o.metres; j.start = Math.min(j.start, o.start);
        if (o.worstRatio < j.worstRatio) { j.worstRatio = o.worstRatio; j.worst = o.worst; }
        active.delete(id);
        emit('jam merged', { ...at(j.worst), jam: j.id, text: 'Two jams met and became one on ' + inText(j.worst) + '.' });
      }
      jamOf[e] = j.id; j.edges.add(e); j.metres += W.eL[e]; worse(j, e);
    }
    function worse(j, e) {
      if (ratio[e] < j.worstRatio) { j.worstRatio = ratio[e]; j.worst = e; }
      j.peakRoads = Math.max(j.peakRoads, j.edges.size); j.peakMetres = Math.max(j.peakMetres, j.metres);
    }
    function leave(e, t) {
      const j = active.get(jamOf[e]); jamOf[e] = 0;
      if (!j) return;
      j.edges.delete(e); j.metres -= W.eL[e];
      if (j.edges.size) return;
      active.delete(j.id);
      const done = view(j, t); done.end = t; ended.push(done); if (ended.length > 500) ended.shift();
      emit('jam end', { ...at(j.worst), jam: j.id, duration: t - j.start, roads: j.peakRoads, metres: j.peakMetres,
        text: 'Jam on ' + inText(j.worst) + ' cleared after ' + Math.round((t - j.start) / 60) + ' min (at most ' + j.peakRoads + (j.peakRoads > 1 ? ' road sections).' : ' road section).') });
    }
    function view(j, t) {
      const e = j.worst;
      return { id: j.id, start: j.start, age: t - j.start, roads: j.edges.size, metres: Math.max(0, j.metres), peakRoads: j.peakRoads,
        peakMetres: j.peakMetres, worstSpeedShare: j.worstRatio, ...at(e), cityName: cityName(col[e]) };
    }
    const room = e => W.eL[e] * W.elanes[e] >= 22;     // too short to hold three cars: not judged on its own
    function judge(e, r, fill, t) {
      ratio[e] = r;
      if (r < JAM_RATIO && fill > JAM_FILL && room(e)) {
        calm[e] = 0;
        if (since[e] < 0) since[e] = t;
        else if (!jamOf[e]) { if (t - since[e] >= JAM_HOLD) join(e, t); }
        else worse(active.get(jamOf[e]), e);
      } else if (since[e] >= 0) {
        if (jamOf[e] && ++calm[e] < 2) return;        // one good look is not the end of a jam
        if (jamOf[e]) leave(e, t);
        since[e] = -1; calm[e] = 0;
      }
    }

    // ---------------- stuck vehicles ----------------
    const stuckAt = new Map();
    function stuck(e, text, extra) {
      if (m.t - (stuckAt.get(e) ?? -1e9) < 600) return;
      stuckAt.set(e, m.t);
      if (stuckAt.size > 5000) stuckAt.delete(stuckAt.keys().next().value);
      emit('stuck', { ...at(e), ...extra, text });
    }

    // ---------------- looking at queue engine roads, a slice at a time ----------------
    const ev = W.ev, lanes = W.elanes, len = W.eL;
    function lookRoad(e, t, span) {
      if (m.micro[e]) return;                        // the detailed engine owns it
      const n = m.onEdge[e];
      if (!n) { if (since[e] >= 0) judge(e, 1, 0, t); else ratio[e] = 1; return; }
      const r = m.edgeSpeedRatio(e), c = col[e] * 3, v = ev[e] * r;
      build[c] += n; build[c + 1] += n * v; build[c + 2] += n * (1 - r);
      wVeh[e] += n * span; wVel[e] += n * v * span; wLost[e] += n * (1 - r) * span;
      judge(e, r, m.used[e] / m.room[e], t);
      if (m.blocked[e] >= 0 && t - m.blocked[e] >= 120) stuck(e, 'Vehicles have not been able to move on from ' + inText(e) + ' for over 2 min.');
    }
    function finishCycle() {
      for (let k = 0; k < 3; k++) { let s = 0; for (let c = 0; c <= BETWEEN; c++) s += build[c * 3 + k]; build[ALL * 3 + k] = s; }
      const o = snap; snap = build; build = o; build.fill(0);
    }

    // ---------------- detailed engine ----------------
    // Where each car was last seen is kept on the car itself (stE, stD): much cheaper than a WeakMap, and no engine reads it.
    const VT = { car: 0, auto: 1, bus: 2, truck: 3, bike: 4 };
    let detTally = new Float64Array(COLS * 3);
    function watchCars() {                           // once a second: entries, detailed km (doing it every step cost five times as much)
      const cars = sim.cars;
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i], e = c.e, dist = c.dist;
        if (c.stE === undefined) { c.stE = e; c.stD = 0; }
        else if (e !== c.stE) { c.stE = e; flows[2 * e]++; flows[2 * e + 1] += UNITS[VT[c.kind]] || 10; }
        if (dist !== c.stD) { const k = (dist - c.stD) / 1000, b = col[e] * NF; acc[b + I.detKm] += k; acc[b + I.km] += k; c.stD = dist; }
      }
    }
    function tallyCars() {                           // once a second
      detTally.fill(0);
      for (const c of sim.cars) {
        if (c.parked) continue;
        const k = col[c.e] * 3, lim = ev[c.e], v = Math.min(c.v * 3.6, lim * 3.6) / 3.6;
        detTally[k]++; detTally[k + 1] += c.v; detTally[k + 2] += 1 - v / lim;
      }
      for (let j = 0; j < 3; j++) { let s = 0; for (let c = 0; c <= BETWEEN; c++) s += detTally[c * 3 + j]; detTally[ALL * 3 + j] = s; }
    }
    function lookDetailed(t, span) {
      const on = new Map();
      for (const c of sim.cars) {
        if (c.parked) continue;
        let o = on.get(c.e); if (!o) on.set(c.e, o = [0, 0, 0, 0]);
        o[0]++; o[1] += c.v; o[2] += c.half >= 0 ? 2 : c.k.len + 3; o[3] += UNITS[VT[c.kind]] || 10;
        if (c.still > 90 && !c.dead) stuck(c.e, 'A vehicle has stood still for over 90 s on ' + inText(c.e) + '.', { vehicles: [plate({ m: c.m >= 0 ? c.m : -1, c })] });
      }
      for (const e of sim.active) {
        const o = on.get(e);
        if (!o) { if (since[e] >= 0) judge(e, 1, 0, t); else ratio[e] = 1; continue; }
        const r = Math.min(1, o[1] / o[0] / ev[e]);
        wVeh[e] += o[0] * span; wVel[e] += o[1] * span; wLost[e] += o[0] * (1 - r) * span;
        judge(e, r, o[2] / (len[e] * lanes[e]), t);
      }
      return on;
    }

    // ---------------- density against flow for chosen roads ----------------
    const watched = new Map();                       // key -> {edges, points, last, sum}
    const keyOf = e => W.ename[e] >= 0 ? 'n' + col[e] + ':' + W.ename[e] : 'e' + e;
    let named = null;                               // road name and city -> its sections, made on first use
    const roadEdges = e => {
      if (W.ename[e] < 0) return [e];
      if (!named) {
        named = new Map();
        for (let f = 0; f < E; f++) if (W.ename[f] >= 0 && room(f)) { const k = keyOf(f); let l = named.get(k); if (!l) named.set(k, l = []); l.push(f); }
      }
      return named.get(keyOf(e)) || [e];
    };
    function watch(e) {
      const key = keyOf(e);
      let w = watched.get(key);
      if (w) { watched.delete(key); watched.set(key, w); return w; }
      const edges = roadEdges(e);
      w = { edges, points: [], t: m.t, n: 0, count: Uint32Array.from(edges, f => flows[2 * f]), units: Uint32Array.from(edges, f => flows[2 * f + 1]),
        dens: new Float64Array(edges.length), vel: new Float64Array(edges.length), veh: new Float64Array(edges.length) };
      watched.set(key, w);
      if (watched.size > cap.watch) watched.delete(watched.keys().next().value);
      return w;
    }
    function now(e, det) {                           // {n, speed in m/s, car units on it}
      if (m.micro[e]) { const o = det && det.get(e); return o ? [o[0], o[1] / o[0], o[3] / 10] : [0, ev[e], 0]; }
      const n = m.onEdge[e];
      return [n, ev[e] * m.edgeSpeedRatio(e), n ? m.used[e] / 10 : 0];
    }
    function sampleWatched(t, det) {
      for (const w of watched.values()) {
        const E_ = w.edges;
        for (let i = 0; i < E_.length; i++) {
          const e = E_[i], o = now(e, det);
          w.dens[i] += o[2] / (len[e] * lanes[e] / 1000); w.veh[i] += o[0]; w.vel[i] += o[0] * o[1];
        }
        w.n++;
        if (t - w.t < 59.5) continue;
        const h = 3600 / (t - w.t);
        for (let i = 0; i < E_.length; i++) {
          const e = E_[i], flow = (flows[2 * e + 1] - w.units[i]) / 10 * h / lanes[e], k = w.dens[i] / w.n;
          if (k > 0 || flow > 0) {
            const free = ev[e] * 3.6, speed = w.veh[i] ? w.vel[i] / w.veh[i] * 3.6 : free;
            w.points.push({ t, edge: e, density: k, flow, vehicles: (flows[2 * e] - w.count[i]) * h / lanes[e], speed, broken: speed < free * JAM_RATIO });
          }
          w.count[i] = flows[2 * e]; w.units[i] = flows[2 * e + 1];
        }
        if (w.points.length > cap.fd) w.points.splice(0, w.points.length - cap.fd);
        w.t = t; w.n = 0; w.dens.fill(0); w.vel.fill(0); w.veh.fill(0);
      }
    }

    // ---------------- hooks ----------------
    let quiet = 0;                                    // >0: a push that is not a vehicle driving on to a road
    const wrap = (o, k, make) => { const orig = o[k]; o[k] = make(orig); };
    wrap(m, '_push', orig => function (car, e, enter) {
      if (!quiet) { flows[2 * e]++; flows[2 * e + 1] += UNITS[this.vtype[car]]; }   // called very often: kept tiny
      return orig.call(this, car, e, enter);
    });
    wrap(m, '_spawn', orig => function (city, initial) { quiet++; const r = orig.call(this, city, initial); quiet--; return r; });
    wrap(m, '_leave', orig => function (e, at_, why) {
      if (why === 'arrived') acc[col[e] * NF + I.trips]++;
      else stuck(e, 'A vehicle gave up its trip: no way forward from ' + inText(e) + '.');
      return orig.call(this, e, at_, why);
    });
    wrap(m, 'finish', orig => function (car) {
      const e = this.cEdge[car], ok = orig.call(this, car);
      if (ok && e >= 0) acc[col[e] * NF + I.trips]++;
      return ok;
    });
    const loose = new Map(), ownClosed = new Set();  // closures made without a hazard
    wrap(m, 'closeEdge', orig => function (e, shut = true) {
      const was = !!this.closed[e];
      const r = orig.call(this, e, shut);
      if (was !== !!shut) loose.set(e, !!shut);
      return r;
    });
    wrap(H, 'enter', orig => function (car, k) {
      const ok = orig.call(this, car, k);
      if (ok) { flows[2 * k]++; flows[2 * k + 1] += UNITS[m.vtype[car]]; }
      return ok;
    });
    wrap(H, 'off', orig => function (k) { quiet++; const r = orig.call(this, k); quiet--; return r; });
    wrap(sim, 'crash', orig => function (a, b, where) {
      const names = [a, b].map(c => String(plate({ m: c.m >= 0 ? c.m : -1, c })));
      const e = a.e, p = this.pos(a);
      orig.call(this, a, b, where);
      const junction = /at a junction/.test(where), cut = where.indexOf('. ');
      const cause = cut >= 0 ? where.slice(cut + 2).trim() : '';
      acc[col[e] * NF + I.crashes]++;
      emit('crash', { ...at(e), x: p.x, y: p.y, node: junction ? W.eb[e] : undefined, vehicles: names, cause: cause || 'Not recorded',
        text: names.join(' and ') + ' crashed ' + (junction ? 'at a junction on ' : 'on ') + inText(e) + '.' + (cause ? ' ' + cause : '') });
    });
    const clearedAt = new Map();                      // one 'cleared' line per road per 5 minutes is enough
    const fresh = [];                                 // hazards whose vehicle is not known until the step ends
    wrap(sim, 'addHazard', orig => function (eid, s, kind) { const h = orig.call(this, eid, s, kind); fresh.push(h); return h; });
    wrap(sim, 'clearHazard', orig => function (h) {
      const had = this.haz.includes(h);
      orig.call(this, h);
      if (!had) return;
      const i = fresh.indexOf(h); if (i >= 0) { fresh.splice(i, 1); note(h); }
      const road = placeName(h.e), onRoad = inText(h.e);
      if (h.kind === 'close' || h.kind !== 'crash' && h.kind !== 'flat') emit('reopened', { ...at(h.e), text: (h.kind === 'close' ? 'Road reopened: ' : 'Lane cleared: ') + road + '.' });
      else if (m.t - (clearedAt.get(h.e) ?? -1e9) >= 300) { clearedAt.set(h.e, m.t); emit('cleared', { ...at(h.e), text: (h.kind === 'crash' ? 'Crash cleared on ' : 'Stopped vehicle moved off ') + onRoad + '.' }); }
    });
    function note(h) {
      if (h.kind === 'crash') return;                 // the crash itself is already in the log
      if (h.kind === 'flat') {
        const c = h.car, who = c ? String(plate({ m: c.m >= 0 ? c.m : -1, c })) : 'A vehicle';
        emit('flat battery', { ...at(h.e), vehicles: c ? [who] : [], text: who + ' stopped with a flat battery on ' + inText(h.e) + '.' });
      } else if (h.kind === 'close') emit('closure', { ...at(h.e), text: 'Road closed: ' + placeName(h.e) + '.' });
      else emit('lane blocked', { ...at(h.e), text: 'Lane blocked on ' + inText(h.e) + (h.shut ? ', which has only one lane, so the road is shut.' : '.') });
    }
    for (const h of sim.haz) note(h);

    let nextPick = 0, unsafe0 = sim.st.unsafe, last = m.t, lastFlush = m.t, lastDet = m.t, lastFd = m.t, sum = 0, detCache = null;
    function after() {
      const t = m.t, d = t - last;
      while (fresh.length) note(fresh.shift());
      if (loose.size) {
        for (const [e, shut] of loose) {
          if (shut && !sim.haz.some(h => sim.blocks(h, V.edges[e]))) { ownClosed.add(e); emit('closure', { ...at(e), text: 'Road closed: ' + placeName(e) + '.' }); }
          else if (!shut && ownClosed.delete(e)) emit('reopened', { ...at(e), text: 'Road reopened: ' + placeName(e) + '.' });
        }
        loose.clear();
      }
      if (d <= 1e-9) return;
      last = t;
      if (!primed && m.count) { primed = true; for (let e = 0; e < E; e++) lookRoad(e, t, 0); finishCycle(); cursor = 0; }   // attached before the roads were filled
      if (sim.st.unsafe !== unsafe0) {               // blind junction entries and two cars taking one gap
        const c = sim.cars.find(c => c.mine) || sim.cars[0];
        acc[(c ? col[c.e] : BETWEEN) * NF + I.unsafe] += sim.st.unsafe - unsafe0; unsafe0 = sim.st.unsafe;
      }
      // a slice of the roads
      sum += d * E / PERIOD;
      let n = Math.min(E, Math.floor(sum)); sum -= n;
      while (n-- > 0) {
        lookRoad(cursor, t, PERIOD);
        if (++cursor === E) { cursor = 0; finishCycle(); }
      }
      if (t - lastDet >= PERIOD - 1e-6) { detCache = sim.active.size ? lookDetailed(t, t - lastDet) : null; lastDet = t; }
      if (watched.size && t - lastFd >= PERIOD - 1e-6) { sampleWatched(t, detCache); lastFd = t; }
      if (t - lastFlush >= 1 - 1e-6) {
        const s = t - lastFlush; lastFlush = t;
        if (sim.cars.length) watchCars();
        tallyCars();
        acc[I.secs] += s;
        const jamsIn = new Float64Array(COLS);
        for (const j of active.values()) jamsIn[col[j.worst]]++;
        for (let c = 0; c <= BETWEEN; c++) {
          const k = c * 3, b = c * NF;
          const veh = snap[k] + detTally[k];
          acc[b + I.vehSec] += veh * s;
          acc[b + I.vSec] += (snap[k + 1] + detTally[k + 1]) * s;
          acc[b + I.km] += snap[k + 1] * s / 1000;   // queue engine roads: speed over time. Detailed cars add their own odometers.
          acc[b + I.lost] += (snap[k + 2] + detTally[k + 2]) * s;
          acc[b + I.jamSec] += jamsIn[c] * s;
          acc[b + I.detSec] += detTally[k] * s;
        }
        flush(t);
        if (t - wStart >= WIN) {
          let a = pLost; pLost = wLost; wLost = a.fill(0); a = pVeh; pVeh = wVeh; wVeh = a.fill(0); a = pVel; pVel = wVel; wVel = a.fill(0);
          pStart = wStart; wStart = t;
        }
        if (t - tA >= FWIN) { fB.set(fA); uB.set(uA); tB = tA; for (let e = 0; e < E; e++) { fA[e] = flows[2 * e]; uA[e] = flows[2 * e + 1]; } tA = t; }
        // keep the worst roads under observation so their diagrams have a history when first opened
        if (t >= nextPick) {
          const top = ST.worstRoads(6);
          for (const w of top.reverse()) watch(w.edge);
          nextPick = t + (top.length ? 300 : 20);   // ranking all roads takes tens of ms on the full map
        }
      }
    }
    wrap(H, 'step', orig => function (dt) { const r = orig.call(this, dt); after(); return r; });

    // a first full look, so there are figures at once
    for (let e = 0; e < E; e++) { since[e] = -1; lookRoad(e, m.t, 0); }
    finishCycle();
    let primed = m.count > 0;

    // ---------------- queries ----------------
    const minutes = () => stores[0].list;
    function total(c, from, to) {                    // add up minute buckets that start inside [from, to)
      const d = new Float64Array(NF);
      const useStore = stores.find(s => !s.list.length || s.list[0].k * s.size <= from + s.size) || stores[2];
      for (const b of useStore.list) {
        const t0 = b.k * useStore.size;
        if (t0 < from - 1e-6 || t0 >= to - 1e-6) continue;
        const o = c * NF;
        for (let f = 0; f < NF; f++) d[f] += b.d[o + f];
        d[I.secs] += c === 0 ? 0 : b.d[I.secs] - b.d[o + I.secs];   // time is the same for every city
      }
      return d;
    }
    function figures(d) {
      const s = d[I.secs], veh = d[I.vehSec], v = veh ? d[I.vSec] / veh : null;
      return {
        seconds: s,
        vehicles: s ? veh / s : null,
        detailed: s ? d[I.detSec] / s : null,
        speed: v == null ? null : v * 3.6,
        delay: d[I.vSec] > 0 ? d[I.lost] / (d[I.vSec] / 1000) : null,   // seconds lost per km travelled
        lostHours: d[I.lost] / 3600,
        trips: d[I.trips], km: d[I.km], detailedKm: d[I.detKm],
        crashes: d[I.crashes], unsafe: d[I.unsafe],
        crashRate: d[I.detKm] > 0 ? d[I.crashes] * 1000 / d[I.detKm] : null,
        detailedShare: d[I.km] > 0 ? d[I.detKm] / d[I.km] : 0,
        jams: s ? d[I.jamSec] / s : null
      };
    }
    function span(window) {                          // number of seconds back from now, or {from,to}
      if (window && typeof window === 'object') return { from: window.from ?? 0, to: window.to ?? m.t + 60 };
      const w = window || 900, end = (Math.floor((m.t - 1e-6) / 60) + 1) * 60;
      return { from: end - Math.max(60, Math.ceil(w / 60) * 60), to: end };
    }
    const marks = [], ranked = new Map();
    function diff(a, b) {
      const out = {};
      for (const k of ['vehicles', 'speed', 'delay', 'trips', 'km', 'detailedKm', 'crashes', 'crashRate', 'jams', 'unsafe']) {
        let x = a[k], y = b[k];
        if (k === 'trips' || k === 'km' || k === 'detailedKm' || k === 'crashes' || k === 'unsafe') { // counts: per hour, so unequal windows compare fairly
          x = a.seconds ? x * 3600 / a.seconds : null; y = b.seconds ? y * 3600 / b.seconds : null;
        }
        out[k] = { a: x, b: y, change: x == null || y == null ? null : y - x, pct: x ? (y - x) / x * 100 : null };
      }
      return out;
    }

    const ST = {
      cities: W.cities.map((c, i) => ({ id: i, name: c.name })),
      get t() { return m.t; },
      get dropped() { return { events: dropped.events, byType: { ...dropped.byType }, minutes: dropped.minutes }; },
      get marks() { return marks.slice(); },
      series_names: SERIES,
      // Figures for the last `window` seconds, plus the window before it (null until there is at least half of one).
      summary(city = 'all', window = 900) {
        const c = colOf(city), r = span(window), w = r.to - r.from;
        const out = figures(total(c, r.from, r.to));
        const p = figures(total(c, r.from - w, r.from));
        out.previous = p.seconds >= w * .5 ? p : null;
        let veh = snap[c * 3] + detTally[c * 3], vel = snap[c * 3 + 1] + detTally[c * 3 + 1];
        out.city = city; out.name = cityName(c); out.from = r.from; out.to = r.to;
        out.now = { vehicles: veh, speed: veh ? vel / veh * 3.6 : null, jams: ST.jams(city).length, detailed: detTally[c * 3] };
        return out;
      },
      series(name, city = 'all', window = 3600, size = 60) {
        const s = size >= 3600 ? stores[2] : size >= 900 ? stores[1] : stores[0];
        const c = colOf(city), r = span(window), out = [];
        let cur = null;
        for (const b of s.list) {
          const t0 = b.k * s.size;
          if (t0 + s.size <= r.from || t0 >= r.to) continue;
          const k = Math.floor(t0 / size);
          if (!cur || cur.k !== k) out.push(cur = { k, d: new Float64Array(NF) });
          for (let f = 0; f < NF; f++) cur.d[f] += b.d[c * NF + f];
          cur.d[I.secs] += b.d[I.secs] - b.d[c * NF + I.secs];
        }
        return out.map(o => { const f = figures(o.d); return { t: o.k * size, v: f[name], partial: f.seconds < size * .95, seconds: f.seconds }; });
      },
      // {type, city, since, until, text, limit}; newest first. type may be a list.
      events(f = {}) {
        const types = f.type ? [].concat(f.type) : null, q = f.text ? String(f.text).toLowerCase() : '';
        const c = f.city == null || f.city === 'all' ? null : +cityKey(colOf(f.city));
        const out = [], lim = f.limit ?? 200;
        for (let i = log.length - 1; i >= 0 && out.length < lim; i--) {
          const e = log[i];
          if (types && !types.includes(e.type)) continue;
          if (c != null && e.city !== c) continue;
          if (f.since != null && e.t < f.since || f.until != null && e.t > f.until) continue;
          if (q && !(e.text + ' ' + e.type + ' ' + e.cityName).toLowerCase().includes(q)) continue;
          out.push(e);
        }
        return out;
      },
      // counts of events by kind in equal steps of time
      eventCounts(city = 'all', window = 3600, size = 300) {
        const r = span(window), c = city === 'all' ? null : cityKey(colOf(city));
        const from = Math.max(0, Math.floor(r.from / size) * size), out = [];
        for (let t = from; t < r.to - 1e-6 && t <= m.t; t += size) out.push({ t, counts: {} });
        for (const e of log) {
          if (c != null && e.city !== c) continue;
          const o = out[Math.floor((e.t - from) / size)];
          if (o && e.t >= from) o.counts[e.type] = (o.counts[e.type] || 0) + 1;
        }
        return out;
      },
      jams(city = 'all') {
        const c = colOf(city);
        return [...active.values()].filter(j => c === ALL || col[j.worst] === c).map(j => view(j, m.t)).sort((a, b) => b.metres - a.metres);
      },
      pastJams: () => ended.slice().reverse(),
      // Named roads ranked by vehicle hours lost to slow driving over the last 7 to 15 minutes.
      worstRoads(n = 10, city = 'all') {
        const c = colOf(city), key_ = n + ':' + c, hit = ranked.get(key_);
        if (hit && m.t - hit.t < 10 && m.t >= hit.t) return hit.rows.slice();   // a dashboard asks every second
        const groups = new Map();
        for (let e = 0; e < E; e++) {
          const lost = wLost[e] + pLost[e];
          if (lost <= 0 || c !== ALL && col[e] !== c) continue;
          const key = keyOf(e);
          let g = groups.get(key);
          if (!g) groups.set(key, g = { lost: 0, veh: 0, vel: 0, free: 0, edge: e, top: 0 });
          const veh = wVeh[e] + pVeh[e];
          g.lost += lost; g.veh += veh; g.vel += wVel[e] + pVel[e]; g.free += veh * ev[e];
          if (lost > g.top && room(e)) { g.top = lost; g.edge = e; }
        }
        const rows = [...groups.values()].sort((a, b) => b.lost - a.lost).slice(0, n).map(g => ({
          ...at(g.edge), cityName: cityName(col[g.edge]), lostHours: g.lost / 3600,
          speed: g.veh ? g.vel / g.veh * 3.6 : null, free: g.veh ? g.free / g.veh * 3.6 : ev[g.edge] * 3.6 }));
        if (rows.length) ranked.set(key_, { t: m.t, rows });
        return rows.slice();
      },
      // One road section, plus the diagram points of the whole named road. Asking starts collecting points.
      road(edge) {
        if (!(edge >= 0 && edge < E)) return null;
        const w = watch(edge), o = now(edge, detCache), dt = m.t - tB;
        return {
          ...at(edge), cityName: cityName(col[edge]), lanes: lanes[edge], length: len[edge], free: ev[edge] * 3.6,
          vehicles: o[0], speed: o[0] ? o[1] * 3.6 : null,
          density: o[2] / (len[edge] * lanes[edge] / 1000),
          flow: dt > 5 ? (flows[2 * edge] - fB[edge]) * 3600 / dt / lanes[edge] : null,
          carFlow: dt > 5 ? (flows[2 * edge + 1] - uB[edge]) / 10 * 3600 / dt / lanes[edge] : null,
          detailed: !!m.micro[edge], jam: jamOf[edge] || null, closed: !!m.closed[edge],
          sections: w.edges.length, points: w.points.slice(),
          crowdedDensity: JAM_FILL * 1000 / 7.5      // over this, a road is more than 60% full
        };
      },
      junction(node) {
        if (!(node >= 0 && node < W.N)) return null;
        const ways = [], dt = m.t - tB;
        for (let i = W.inStart[node]; i < W.inStart[node + 1]; i++) {
          const e = W.inList[i], o = now(e, detCache);
          ways.push({ ...at(e), lanes: lanes[e], vehicles: o[0], speed: o[0] ? o[1] * 3.6 : null,
            density: o[2] / (len[e] * lanes[e] / 1000),
            flow: dt > 5 ? (flows[2 * e] - fB[e]) * 3600 / dt / lanes[e] : null, jam: jamOf[e] || null });
        }
        const crashes = log.filter(e => e.type === 'crash' && e.node === node).length;
        return { node, x: W.nx[node], y: W.ny[node], approaches: ways, vehiclesPerHour: ways.reduce((s, a) => s + (a.flow || 0) * a.lanes, 0), crashes };
      },
      mark(name) {
        const k = { t: m.t, name: String(name).slice(0, 80) };
        marks.push(k); if (marks.length > 200) marks.shift();
        emit('change', { city: -1, cityName: 'All', text: 'You changed: ' + k.name });
        return k;
      },
      // compare({from,to},{from,to},city), or compare(mark) for equal times before and after a change
      compare(a, b, city = 'all') {
        if (a && a.t != null && a.name != null) {
          if (typeof b !== 'object') city = b ?? city;
          const w = Math.min(a.t, m.t - a.t, 3600);
          b = { from: Math.ceil(a.t / 60) * 60, to: Math.ceil(a.t / 60) * 60 + w };
          a = { from: Math.floor(a.t / 60) * 60 - w, to: Math.floor(a.t / 60) * 60 };
        }
        const c = colOf(city), A = figures(total(c, a.from, a.to)), B = figures(total(c, b.from, b.to));
        return { a: A, b: B, diff: diff(A, B), enough: A.seconds >= 60 && B.seconds >= 60 };
      },
      // Rows for a CSV file; the first row is the header. kind: 'minutes' (default) or 'events'.
      exportRows(kind = 'minutes') {
        if (kind === 'events') return [['time_s', 'kind', 'city', 'road', 'x', 'y', 'vehicles', 'cause', 'text'],
          ...log.map(e => [Math.round(e.t), e.type, e.cityName, e.road || '', e.x != null ? Math.round(e.x) : '', e.y != null ? Math.round(e.y) : '', (e.vehicles || []).join('; '), e.cause || '', e.text])];
        const rows = [['minute_start_s', 'city', 'vehicles', 'speed_kmh', 'delay_s_per_km', 'trips', 'vehicle_km', 'detailed_km', 'crashes', 'crashes_per_1000_detailed_km', 'jams', 'unsafe_moves']];
        const r = v => v == null ? '' : Math.round(v * 100) / 100;
        for (const b of minutes()) for (let c = 0; c < COLS; c++) {
          const d = b.d.slice(c * NF, c * NF + NF); d[I.secs] = b.d[I.secs];
          const f = figures(d);
          rows.push([b.k * 60, cityName(c), r(f.vehicles), r(f.speed), r(f.delay), f.trips, r(f.km), r(f.detailedKm), f.crashes, r(f.crashRate), r(f.jams), f.unsafe]);
        }
        return rows;
      }
    };
    return H.stats_ = ST;
  }
  return { attach };
})();
if (typeof module !== 'undefined') module.exports = Stats;
