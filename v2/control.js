// Vehicle numbers, spectating any vehicle, everything worth knowing about it, and full control on demand.
// Attach from outside: const K = Control.attach(H)   (H = new Hybrid(W, meso, cfg))
// Instance methods wrapped: meso._spawn, meso._leave, meso._release, meso._push;
// sim.lanes, sim.want, sim.reroute, sim.drop, sim.spawn, sim.startTrip, sim.crash; H.follow, H.setZone, H.step.
const Control = (() => {
  const node = typeof require === 'function';
  const M = () => node ? require('./micro2.js') : { alternatives, chain, path, measure, VEH };
  const CODES = ['RK', 'CK', 'AG', 'MD', 'UJ', 'BL'];
  const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';          // 24, no I or O
  const SPAN = 99 * 24 * 24 * 10000, MULT = 48271;     // prime, shares no factor with SPAN: serial -> number is one to one
  const TYPES = ['car', 'auto', 'bus', 'truck', 'bike'];
  const ZONE_CAP = 900;                                // roads per followed vehicle beyond the near part
  const ok = extra => ({ ok: true, ...extra }), no = reason => ({ ok: false, reason });

  function attach(H) {
    const { path, chain, alternatives, VEH } = M();
    const W = H.W, V = H.V, E = V.edges, N = V.nodes, sim = H.sim, m = H.meso, KMH = 1 / 3.6;
    const code = new Int32Array(m.cap).fill(-1), home = new Uint8Array(m.cap), born = new Float32Array(m.cap),
      freeT = new Float32Array(m.cap), lastE = new Int32Array(m.cap).fill(-1), orig = new Int32Array(m.cap).fill(-1);
    const serial = new Array(W.cities.length).fill(0);
    let spec = null, finishing = [], own = null, ownNo = null, next = null, followClock = 0, inFollow = false, lost = false;
    const K = { events: [], onEvent: null };
    const emit = (type, text, data) => {
      K.events.push({ t: m.t, type, text, data }); if (K.events.length > 200) K.events.shift();
      K.onEvent?.(type, text, data);
    };

    // ---------------- vehicle numbers ----------------
    const newCode = city => (++serial[city] * MULT) % SPAN;
    const chars = new Uint8Array(10);
    function write(city, x) { // 10 characters, no spaces: CC dd LL nnnn
      const p = (W.codes || CODES)[city] || 'XX';
      const n = x % 10000; let y = (x - n) / 10000;
      const l = y % 576; const d = (y - l) / 576 + 1;
      chars[0] = p.charCodeAt(0); chars[1] = p.charCodeAt(1);
      chars[2] = 48 + (d / 10 | 0); chars[3] = 48 + d % 10;
      chars[4] = LETTERS.charCodeAt(l / 24 | 0); chars[5] = LETTERS.charCodeAt(l % 24);
      chars[6] = 48 + (n / 1000 | 0); chars[7] = 48 + (n / 100 | 0) % 10; chars[8] = 48 + (n / 10 | 0) % 10; chars[9] = 48 + n % 10;
    }
    const text = (city, x) => {
      write(city, x); const s = String.fromCharCode(...chars);
      return s.slice(0, 2) + ' ' + s.slice(2, 4) + ' ' + s.slice(4, 6) + ' ' + s.slice(6);
    };
    const cityNear = n => {
      if (W.ncity[n] >= 0) return W.ncity[n];
      let best = 0, bd = Infinity;
      W.cities.forEach((c, i) => { const d = (c.x - W.nx[n]) ** 2 + (c.y - W.ny[n]) ** 2; if (d < bd) { bd = d; best = i; } });
      return best;
    };
    function assignMeso(i, city, e) {
      code[i] = newCode(city); home[i] = city; born[i] = m.t; orig[i] = W.ea[e]; freeT[i] = m.ff[e]; lastE[i] = e;
    }
    for (let i = 0; i < m.cap; i++) if (m.cState[i] !== 0) assignMeso(i, m.cHome[i], m.cEdge[i]);
    // detailed vehicles that do not come from the queue engine (your own, and any added by other modules)
    function numberObj(c) {
      if (c.no === undefined) {
        const e = E[c.e];
        if (c.mine && ownNo) c.no = ownNo;
        else { const city = cityNear(e.a); c.no = { city, code: newCode(city) }; if (c.mine) ownNo = c.no; }
        c.born ??= m.t; c.origin ??= e.a;
      }
      return c.no;
    }

    const spawn0 = m._spawn;
    m._spawn = function (city, initial) {
      if (!this.nFree) return false;
      const i = this.freeCars[this.nFree - 1];
      lastE[i] = -1; freeT[i] = 0;
      const done = spawn0.call(this, city, initial);
      if (done) assignMeso(i, city, this.cEdge[i]);
      return done;
    };
    const push0 = m._push;
    m._push = function (car, e, enter) {
      if (lastE[car] !== e) { lastE[car] = e; freeT[car] += this.ff[e]; }
      return push0.call(this, car, e, enter);
    };
    let leaving = null;
    const leave0 = m._leave;
    m._leave = function (e, at, why) { leaving = why; const r = leave0.call(this, e, at, why); leaving = null; return r; };
    const release0 = m._release;
    m._release = function (car) {
      if (spec && !spec.own && spec.m === car) ended(spec, this.cEdge[car], leaving);
      if (finishing.length) finishing = finishing.filter(f => f.m !== car);
      return release0.call(this, car);
    };

    // ---------------- finding the object behind a reference ----------------
    function alive(c) { return c && !c.gone; }
    function objOf(i) { for (const c of sim.cars) if (c.m === i) return c; return null; }
    function resolve(f) { // focus -> detailed object or null
      if (f.own) return sim.me;
      if (f.m < 0) return alive(f.c) ? f.c : null;
      if (!alive(f.c) || f.c.m !== f.m) f.c = objOf(f.m);
      return f.c;
    }
    // ref, number text or own car -> {m,c} ; null if that vehicle no longer exists
    function lookup(ref) {
      if (ref == null) return null;
      if (typeof ref === 'string') { const r = K.find(ref, 2); return r.length ? r[0].ref : null; }
      if (typeof ref === 'number') ref = { m: ref, c: null };
      if (ref.m >= 0) {
        if (m.cState[ref.m] === 0 || (ref.code !== undefined && ref.code !== code[ref.m])) return null;
        const c = alive(ref.c) && ref.c.m === ref.m ? ref.c : m.cState[ref.m] === 2 ? objOf(ref.m) : null;
        return { m: ref.m, c, code: code[ref.m] };
      }
      return ref.c && sim.cars.includes(ref.c) ? { m: -1, c: ref.c } : null;
    }
    const noOf = r => {
      if (r.m >= 0) return text(home[r.m], code[r.m]);
      const n = numberObj(r.c); return text(n.city, n.code);
    };
    const plateOfObj = c => noOf({ m: c.m >= 0 ? c.m : -1, c });
    const kindOf = r => r.c ? r.c.kind : TYPES[m.vtype[r.m]] || 'car';

    K.plate = ref => { const r = lookup(ref); return r ? noOf(r) : ''; };

    K.find = function (query, limit = 20) {
      const q = String(query ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const out = [], L = q.length;
      if (!L || L > 10) return out;
      const qc = Array.from(q, ch => ch.charCodeAt(0));
      const match = () => {
        outer: for (let o = 0; o + L <= 10; o++) {
          for (let k = 0; k < L; k++) if (chars[o + k] !== qc[k]) continue outer;
          return true;
        }
        return false;
      };
      const add = (ref, city) => out.push({ plate: noOf(ref), ref, type: kindOf(ref), city: W.cities[city].name });
      for (const c of sim.cars) if (!(c.m >= 0)) {
        const n = numberObj(c); write(n.city, n.code);
        if (match() && out.length < limit) add({ m: -1, c }, n.city);
      }
      for (let i = 0; i < m.cap && out.length < limit; i++) {
        if (m.cState[i] === 0) continue;
        if (code[i] < 0) assignMeso(i, m.cHome[i], m.cEdge[i]);
        write(home[i], code[i]);
        if (match()) add({ m: i, c: null, code: code[i] }, home[i]);
      }
      return out;
    };

    // ---------------- places and routes ----------------
    const placeName = n => {
      let best = null, bd = Infinity;
      for (const p of W.places) { const d = (W.nx[p.node] - W.nx[n]) ** 2 + (W.ny[p.node] - W.ny[n]) ** 2; if (d < bd) { bd = d; best = p; } }
      if (!best) return 'the road';
      return bd < 900 ? best.name : 'near ' + best.name;
    };
    function toNode(s) {
      if (Number.isInteger(s)) return s >= 0 && s < W.N ? s : -1;
      if (s && Number.isInteger(s.node)) return toNode(s.node);
      if (typeof s === 'string' && s.trim()) {
        const q = s.trim().toLowerCase(), p = W.places.find(p => p.name.toLowerCase() === q) || W.places.find(p => p.name.toLowerCase().includes(q));
        return p ? p.node : -1;
      }
      return -1;
    }
    const zoneFor = n => {
      if (W.zoneOf[n] >= 0) return W.zoneOf[n];
      let best = 0, bd = Infinity;
      for (let z = 0; z < W.zoneNode.length; z++) { const p = W.zoneNode[z], d = (W.nx[p] - W.nx[n]) ** 2 + (W.ny[p] - W.ny[n]) ** 2; if (d < bd) { bd = d; best = z; } }
      return best;
    };
    // the roads a queue-engine car will take after edge `from`, by its own routing table
    function walk(i, from, max = 2000) {
      const r = [];
      for (let k = from; r.length < max;) { k = m.nextEdge(i, E[k].b); if (k < 0) break; r.push(k); }
      return r;
    }
    function routeOf(r) { // {edges:[current, ...], s: metres along current}
      const c = r.c;
      if (c) {
        const edges = c.r.slice(c.i);
        if (c.m >= 0 && !c.fin) for (const k of walk(c.m, edges[edges.length - 1])) edges.push(k);
        return { edges, s: c.s };
      }
      const e = m.cEdge[r.m], span = m.cExit[r.m] - m.cEnter[r.m];
      const s = m.cState[r.m] === 1 ? Math.max(0, Math.min(1, (m.t - m.cEnter[r.m]) / (span || 1))) * E[e].L : 0;
      const first = m.cTurn[r.m], edges = [e];
      if (m.cState[r.m] === 1 && first >= 0) { edges.push(first); edges.push(...walk(r.m, first)); }
      else edges.push(...walk(r.m, e));
      return { edges, s };
    }

    // ---------------- following: the detailed zone ----------------
    function zoneOf(f, ahead, behind, Z) {
      const c = f.own ? sim.me : resolve(f);
      let edges, i = 0, s = 0, cur;
      if (c) { cur = c.e; edges = c.r; i = c.i; s = c.s; }
      else if (f.m >= 0 && m.cState[f.m] !== 0) { cur = m.cEdge[f.m]; edges = [cur]; }
      else return;
      const add = n => { for (const k of N[n].out) Z.add(k); for (const k of N[n].inn) Z.add(k); };
      const e = E[cur]; add(e.a); add(e.b); Z.add(cur);
      if (behind) for (const n of f.trail || []) add(n);
      let d = -s, last = cur, size = Z.size;
      const take = k => { Z.add(k); add(E[k].b); d += E[k].L; last = k; };
      for (let j = i; j < edges.length && d < ahead && (d < 500 || Z.size - size < ZONE_CAP); j++) take(edges[j]);
      const id = c ? c.m : f.m;
      if (id >= 0 && !(c && c.fin)) for (let hops = 0; hops < 400 && d < ahead && (d < 500 || Z.size - size < ZONE_CAP); hops++) {
        const k = m.nextEdge(id, E[last].b); if (k < 0) break; take(k);
      }
      if (cur !== f.lastE) { f.trail = (f.trail || []).concat(e.a).slice(-3); f.lastE = cur; }
    }
    function zones(ahead) {
      const Z = new Set();
      const two = spec && !spec.own && sim.me;
      if (sim.me) { own ||= { own: true, m: -1 }; zoneOf(own, two ? Math.min(ahead, 1500) : ahead, true, Z); }
      if (spec && !spec.own) zoneOf(spec, two ? Math.min(ahead, 1500) : ahead, true, Z);
      for (const f of finishing.slice(-3)) zoneOf(f, 300, true, Z);
      return Z;
    }
    const setZone0 = H.setZone.bind(H), follow0 = H.follow.bind(H);
    const focused = () => (spec && !spec.own) || finishing.length > 0;
    H.setZone = function (set) {
      if (focused() && !inFollow) { set = new Set(set); for (const k of zones(600)) set.add(k); }
      setZone0(set);
    };
    H.follow = function (ahead = 2500) {
      if (!focused()) return follow0(ahead);
      inFollow = true; try { setZone0(zones(ahead)); } finally { inFollow = false; }
    };
    // nothing left to follow: give every road back to normal traffic
    const settle = () => { if (focused()) H.follow(); else if (sim.me) follow0(); else setZone0(new Set()); };

    // ---------------- spectating ----------------
    Object.defineProperty(K, 'spectated', {
      get() { if (!spec) return null; if (spec.own) return sim.me ? { m: -1, c: sim.me } : null; const c = resolve(spec); return spec.m < 0 ? c && { m: -1, c } : { m: spec.m, c, code: code[spec.m] }; }
    });
    K.own = () => sim.me ? { m: -1, c: sim.me } : null;

    K.spectate = function (ref) {
      const r = lookup(ref);
      if (!r) return no('That vehicle is no longer on the road.');
      if (r.c && r.c === sim.me) { if (spec && !spec.own) K.release(); lost = false; spec = { own: true, m: -1 }; return ok({ plate: noOf(r) }); }
      if (spec && !spec.own && (r.m >= 0 ? spec.m === r.m : spec.c === r.c)) return ok({ plate: noOf(r) });
      if (spec) letGo(spec);
      const back = r.m >= 0 ? finishing.findIndex(f => f.m === r.m) : -1;
      spec = back >= 0 ? finishing.splice(back, 1)[0] : { own: false, m: r.m, c: r.c, dec: [] };
      spec.releasing = false; next = null; lost = false;
      H.follow();
      return ok({ plate: noOf(r), ref: K.spectated });
    };
    function letGo(f) {
      if (f.own) return;
      const c = resolve(f);
      if (!c || !c.ctl) return;
      if (c.ctl.pull || (c.parked && !c.charge)) { // let it get back on the road first
        f.releasing = true; if (c.ctl.pull) resumeCar(c); finishing.push(f);
      } else handBackCar(c);
    }
    K.release = function () {
      if (!spec) { if (!lost) return no('You are not following any vehicle.'); lost = false; return ok(); }
      const f = spec; spec = null; letGo(f); settle();
      return ok();
    };

    function ended(f, edge, why) {
      const c = f.c, plate = text(home[f.m], code[f.m]), crashed = c && (c.hit || c.dead);
      const at = edge >= 0 ? W.eb[edge] : orig[f.m];
      const arrived = !crashed && (why === 'arrived' || why === null && c && !c.removed);
      if (f === spec) { spec = null; lost = true; }
      if (!arrived) return emit('removed', plate + (crashed ? ' was towed away after it broke down or crashed.' : ' left the road before reaching its destination.'), { plate });
      const city = cityNear(at), zs = m.cityZones[city], z = zs[(m.rand() * zs.length) | 0];
      next = { plate, code: code[f.m], home: home[f.m], vtype: m.vtype[f.m], city, at, zone: z };
      emit('arrived', plate + ' has arrived at ' + placeName(at) + '. Its next trip could be to ' + placeName(W.zoneNode[z]) + '.', { plate });
    }
    K.nextTrip = () => next && { plate: next.plate, from: placeName(next.at), to: placeName(W.zoneNode[next.zone]) };
    K.acceptNextTrip = function () {
      if (!next) return no('There is no next trip on offer.');
      const t = next, out = N[t.at].out.find(k => !m.closed[k]);
      if (out === undefined) return no('Every road out of that spot is closed.');
      if (!m.nFree) return no('The roads are completely full.');
      next = null;
      // waits at the start of the road until there is a safe gap, like any vehicle joining
      const i = m.freeCars[--m.nFree];
      m.cState[i] = 2; m.cEdge[i] = out; m.cDest[i] = t.zone; m.cHome[i] = t.home; m.cVar[i] = i % 3; m.cHops[i] = 0; m.cTurn[i] = -1;
      m.cEnter[i] = m.cExit[i] = m.t; m.vtype[i] = t.vtype; m.live[t.home]++; m.count++; m.inMicro++; m.stats.spawned++;
      code[i] = t.code; home[i] = t.home; born[i] = m.t; orig[i] = t.at; freeT[i] = m.ff[out]; lastE[i] = out;
      H.pending.push([i, out]);
      if (spec) letGo(spec);
      spec = { own: false, m: i, c: null, dec: [] }; lost = false;
      H.follow();
      return ok({ plate: t.plate });
    };

    // ---------------- what we know ----------------
    const userStops = c => c.mine || !c.ctl ? c.stops : c.stops.slice(0, -1);
    function waitReason(c) {
      const e = E[c.e], n = N[e.b], nx = c.r[c.i + 1];
      if (n.turn && n.turn.i !== c.e) return 'another road has its turn to go';
      if (sim.cfg.junction === 'signals' && n.sig) return 'the light is red';
      if (nx !== undefined) for (const [k, q] of n.claims) if (k !== c && sim.crosses(n, { i: c.e, o: nx, l: c.lane, ol: Math.min(c.lane, E[nx].lanes - 1) }, q)) return 'waiting for ' + plateOfObj(k) + ' to cross';
      if (nx !== undefined && !sim.active.has(nx) && sim.full(nx)) return 'the road ahead is full';
      return 'vehicles ahead of it go first';
    }
    function stateOf(r) {
      const c = r.c;
      if (!c) {
        if (m.cState[r.m] === 2) return 'waiting to join the road';
        const e = m.cEdge[r.m];
        if (m.head[e] === r.m && m.blocked[e] >= 0) return 'waiting at a junction';
        return m.t > m.cExit[r.m] + 1 ? 'waiting in traffic' : 'driving';
      }
      if (c.hit) return 'crashed';
      if (c.dead) return 'stopped with a flat battery';
      if (c.ctl?.pulled) return 'stopped at the side';
      if (c.ctl?.pull) return 'pulling over';
      if (c.parked) return c.charge ? c.queue ? 'waiting for a free charger' : 'charging' : 'parked';
      if (c.hold) return 'waiting, no open road';
      if (c.halt && c.v < 1) return 'waiting at a junction';
      return c.v < .5 ? 'waiting in traffic' : 'driving';
    }
    K.info = function (ref) {
      const r = lookup(ref === undefined ? K.spectated || (lost ? null : K.own()) : ref);
      if (!r) return null;
      const c = r.c, kind = kindOf(r), route = routeOf(r), e = E[route.edges[0]], vmax = (VEH[kind]?.vmax ?? 80) * KMH;
      let dist = -route.s, time = 0;
      for (let i = 0; i < route.edges.length; i++) {
        const k = route.edges[i], f = E[k], part = i ? 1 : 1 - route.s / f.L;
        dist += f.L; time += part * f.L / (Math.min(f.v, vmax) * Math.max(.2, m.edgeSpeedRatio(k)));
      }
      const end = E[route.edges[route.edges.length - 1]].b;
      const stops = c && (c.ctl || c.mine) ? userStops(c) : [r.m >= 0 ? W.zoneNode[m.cDest[r.m]] : end];
      const since = c && !(r.m >= 0) ? (numberObj(c), c.born) : born[r.m];
      const free = r.m >= 0 ? freeT[r.m] - m.ff[e.id] * (1 - route.s / e.L) : c.freeT || 0;
      const trip = m.t - since;
      const out = {
        number: noOf(r), type: VEH[kind]?.name || kind, kind,
        speed: c ? c.v * 3.6 : stateOf(r) === 'driving' ? Math.min(e.v, vmax) * m.edgeSpeedRatio(e.id) * 3.6 : 0,
        limit: (W.zoneLimit?.[e.id] || e.v) * 3.6,
        preferredSpeed: c?.ctl?.pref != null ? c.ctl.pref * 3.6 : null, hurry: !!c?.prio,
        road: e.name || 'unnamed road', city: W.ecity[e.id] >= 0 ? W.cities[W.ecity[e.id]].name : 'countryside',
        battery: c ? c.bat : null,
        origin: placeName(c && !(r.m >= 0) ? c.origin : orig[r.m]),
        destination: placeName(stops.length ? stops[stops.length - 1] : end),
        stops: stops.map((n, i) => ({ node: n, name: placeName(n), stay: c?.ctl?.stay.get(n) ?? (i < stops.length - 1 ? 15 : 0) })),
        distanceLeft: Math.max(0, dist), timeLeft: time,
        route: route.edges, edge: e.id, lane: c ? c.lane : null, lanes: e.lanes,
        state: stateOf(r), controlled: !!(c && (c.ctl || c.mine)),
        hears: [], hearsCount: 0, following: null, waiting: null,
        decisions: (spec && !spec.own && (r.m >= 0 ? spec.m === r.m : spec.c === c) ? spec.dec : c?.mine ? own?.dec : null)?.slice() || [],
        tripTime: trip, delay: Math.max(0, trip - free)
      };
      if (c && !c.parked) {
        const near = sim.bubble(c);
        out.hearsCount = near.length;
        out.hears = near.slice(0, 30).map(plateOfObj);
        for (const k of sim.active) for (let l = 0; l < E[k].lanes; l++) E[k].q[l] ||= [];
        const L = sim.lead(c, c.lane);
        if (L && L.o.kind) out.following = { number: plateOfObj(L.o), gap: Math.max(0, L.gap) };
        if (c.halt) out.waiting = waitReason(c);
      }
      return out;
    };

    // ---------------- control ----------------
    function takeOverCar(c) {
      if (c.ctl) return ok();
      if (!c.mine && !(c.m >= 0)) return no('This vehicle runs on its own service and can only be watched.');
      if (c.hit) return no('This vehicle has crashed and cannot take commands.');
      const ctl = c.ctl = { stay: new Map(), via: -1, pref: null, lane: null, pull: false, pulled: false };
      if (c.mine) return ok();
      // keep the route it had already chosen; only now it is written out in full
      const nx = c.r[c.i + 1];
      const rest = c.r.slice(c.i);
      if (c.m >= 0 && !c.fin) rest.push(...walk(c.m, rest[rest.length - 1]));
      const dest = E[rest[rest.length - 1]].b;
      c.r = rest; c.i = 0; c.fin = true; c.stops = [dest, dest];
      if (rest.length > 1900) { const way = chain(V, [E[c.e].b, dest], { vmax: c.k.vmax * KMH }); if (way) c.r = [c.e, ...(nx !== undefined ? [nx] : []), ...way]; }
      return ok();
    }
    function handBackCar(c) {
      const ctl = c.ctl;
      if (!ctl) return;
      c.prio = false; c.ann = null; c.hold = false;
      if (c.mine) { ctl.pref = null; ctl.lane = null; ctl.via = -1; return; }
      const dest = c.stops[c.stops.length - 1];
      c.ctl = null; c.charge = false;
      if (c.m >= 0) {
        m.cDest[c.m] = zoneFor(dest);
        const keep = N[E[c.e].b].claims.has(c) ? 2 : 1;
        c.r = c.r.slice(c.i, c.i + keep); c.i = 0; c.fin = false; c.stops = []; sim.extend(c);
      }
    }
    // run a command on the followed vehicle, or your own if you are not following another
    function onCar(focus, fn) {
      if (!focus && !spec && lost) return no('The vehicle you were following has gone. Stop following to control your own.');
      const f = focus || spec || (sim.me ? (own ||= { own: true, m: -1 }) : null);
      if (!f) return no('Pick a vehicle first.');
      const c = f.own ? sim.me : resolve(f);
      if (!c) return no(f.own ? 'You have no trip running.' : 'This vehicle is still joining the road. Try again in a moment.');
      if (c.hit) return no('This vehicle has crashed and cannot take commands.');
      const took = takeOverCar(c);
      return took.ok ? fn(c, f) : took;
    }
    const nodeAhead = c => { // where a new route can start: after the current road, or after the junction it has booked
      const booked = N[E[c.e].b].claims.has(c) && c.r[c.i + 1] !== undefined ? [c.r[c.i + 1]] : [];
      return { booked, from: E[booked.length ? booked[0] : c.e].b };
    };
    const shut = c => x => sim.haz.some(h => c.know.has(h.id) && sim.blocks(h, x));
    function applyRoute(c, way, booked) { c.r = [c.e, ...booked, ...way]; c.i = 0; c.fin = true; c.hold = false; }

    function setList(c, list, wantCharge) {
      if (!list.length) return no('A trip needs at least one destination.');
      const locked = c.parked && !c.ctl.pulled; // standing at a stop: that stop stays first until it leaves
      if (locked && list[0] !== c.stops[0]) list = [c.stops[0], ...list];
      if (list.some(n => n < 0)) return no('That place could not be found.');
      const { from } = nodeAhead(c);
      let at = from;
      for (const n of list) { if (n !== at && !path(V, at, n, { vmax: c.k.vmax * KMH, bad: shut(c) })) return no('There is no open road to ' + placeName(n) + '.'); at = n; }
      c.stops = c.mine ? list : [...list, list[list.length - 1]];
      if (!locked) {
        const station = V.stations.some(s => s.node === list[0]);
        c.charge = station && (wantCharge || c.charge);
      }
      sim.reroute(c);
      return ok({ stops: list.map(placeName) });
    }

    const ops = {
      takeOver: f => onCar(f, () => ok()),
      handBack: f => {
        const g = f || spec || own; const c = g && (g.own ? sim.me : resolve(g));
        if (!c || !c.ctl) return no('You are not controlling this vehicle.');
        if (c.ctl.pull || c.ctl.pulled || (c.parked && !c.mine)) return no('Get it back on the road before handing it back.');
        handBackCar(c); return ok();
      },
      setStops: (f, list) => onCar(f, c => Array.isArray(list) ? setList(c, list.map(toNode)) : no('Give a list of stops.')),
      addStop: (f, stop, index) => onCar(f, c => {
        const l = userStops(c).slice(), n = toNode(stop);
        if (n < 0) return no('That place could not be found.');
        l.splice(Math.max(c.parked && !c.ctl.pulled ? 1 : 0, Math.min(index ?? l.length - 1, l.length)), 0, n);
        return setList(c, l);
      }),
      removeStop: (f, i) => onCar(f, c => {
        const l = userStops(c).slice();
        if (!(i >= 0 && i < l.length)) return no('There is no stop with that number.');
        if (l.length === 1) return no('That is the only destination. Change it instead.');
        if (i === 0 && c.parked && !c.ctl.pulled) return ops.skipStop(f);
        l.splice(i, 1); return setList(c, l);
      }),
      moveStop: (f, i, j) => onCar(f, c => {
        const l = userStops(c).slice();
        if (!(i >= 0 && i < l.length && j >= 0 && j < l.length)) return no('There is no stop with that number.');
        if ((i === 0 || j === 0) && c.parked && !c.ctl.pulled) return no('It is standing at the first stop. Move stops after it leaves.');
        l.splice(j, 0, ...l.splice(i, 1)); return setList(c, l);
      }),
      setDestination: (f, stop) => onCar(f, c => {
        const l = userStops(c).slice(), n = toNode(stop);
        if (n < 0) return no('That place could not be found.');
        l[l.length - 1] = n; return setList(c, l);
      }),
      skipStop: f => onCar(f, c => {
        const l = userStops(c);
        if (l.length < 2) return no('There is no stop to skip, only the destination.');
        if (c.parked && !c.ctl.pulled) { c.stay = .01; c.charge = false; return ok(); }
        return setList(c, l.slice(1));
      }),
      setStay: (f, i, seconds) => onCar(f, c => {
        const l = userStops(c);
        if (!(i >= 0 && i < l.length - 1)) return no('Stay time can only be set for a stop on the way.');
        if (!(seconds >= 0 && seconds <= 86400)) return no('Stay time must be between zero seconds and one day.');
        c.ctl.stay.set(l[i], seconds); return ok();
      }),
      routes: (f, count = 3) => onCar(f, c => {
        const { booked, from } = nodeAhead(c), stops = userStops(c);
        let list = alternatives(V, [from, ...stops], c.k.vmax * KMH, shut(c));
        const back = (booked.length ? E[booked[0]] : E[c.e]).rev;
        const fwd = list.filter(a => a.r[0] !== back); if (fwd.length) list = fwd;
        c.ctl.choices = list.slice(0, Math.min(3, count)).map(a => ({ r: a.r, stops: stops.join() }));
        if (!list.length) return no('No open road reaches the destination.');
        return ok({ routes: list.slice(0, Math.min(3, count)).map((a, i) => ({ index: i, km: a.L / 1000, minutes: a.t / 60, via: a.via, edges: [c.e, ...booked, ...a.r] })) });
      }),
      setRoute: (f, i) => onCar(f, c => {
        const a = c.ctl.choices?.[i];
        if (!a || a.stops !== userStops(c).join()) return no('Ask for route choices again first.');
        const { booked, from } = nodeAhead(c);
        let k = a.r.findIndex(k => E[k].a === from);
        if (k < 0) return no('The vehicle has already passed the start of that route. Ask for choices again.');
        c.ctl.via = -1; applyRoute(c, a.r.slice(k), booked); return ok();
      }),
      routeVia: (f, road) => onCar(f, c => {
        let k = -1;
        if (Number.isInteger(road)) k = road >= 0 && road < W.E ? road : -1;
        else if (typeof road === 'string' && road.trim()) {
          const q = road.trim().toLowerCase(), p = sim.pos(c); let bd = Infinity;
          for (const e of E) if (e.name && e.name.toLowerCase().includes(q)) {
            const d = (W.nx[e.a] - p.x) ** 2 + (W.ny[e.a] - p.y) ** 2; if (d < bd) { bd = d; k = e.id; }
          }
        }
        if (k < 0) return no('That road could not be found.');
        const way = viaRoute(c, k);
        if (!way) return no('There is no open way to the destination through that road.');
        c.ctl.via = k; applyRoute(c, way.r, way.booked); return ok({ road: E[k].name || 'unnamed road', edge: k });
      }),
      setPreferredSpeed: (f, kmh) => onCar(f, c => {
        if (kmh == null) { c.ctl.pref = null; return ok({ kmh: null }); }
        if (!(kmh >= 5)) return no('Preferred speed must be at least 5 km/h.');
        const max = Math.min(c.k.vmax, E[c.e].v * 3.6 * 1.25);
        c.ctl.pref = Math.min(kmh, c.k.vmax) * KMH;
        return ok({ kmh: Math.min(kmh, c.k.vmax), now: Math.min(kmh, max), note: kmh > max ? 'It goes no faster than a quarter over the limit, and no faster than the vehicle can.' : '' });
      }),
      setHurry: (f, on) => onCar(f, c => { c.prio = !!on; return ok(); }),
      pullOver: f => onCar(f, c => {
        if (c.dead) return no('The battery is flat. It has already stopped.');
        if (c.parked) return no('It is already off the road.');
        if (c.ctl.pull) return no('It is already pulling over.');
        c.ctl.pull = true; c.ctl.side = null; c.ctl.wait = 0;
        note(c, 'Told the vehicles nearby it is pulling over.'); return ok();
      }),
      resume: f => onCar(f, c => resumeCar(c)),
      turnAround: f => onCar(f, c => {
        const e = E[c.e];
        if (c.parked || c.ctl.pull) return no('Get it back on the road before turning around.');
        if (e.rev < 0) return no('This is a one-way road. It cannot turn around here.');
        c.uturn = true; c.ctl.via = -1; note(c, 'Will turn around when the other side is clear.'); return ok();
      }),
      setLane: (f, lane) => onCar(f, c => {
        if (lane != null && !(Number.isInteger(lane) && lane >= 0 && lane < 3)) return no('Lanes are numbered 0 (left), 1 and 2.');
        c.ctl.lane = lane ?? null; return ok();
      }),
      setBattery: (f, level) => onCar(f, c => {
        if (!(level >= 0 && level <= 1)) return no('Battery level must be between 0 and 1.');
        c.bat = level;
        if (level > 0 && c.dead && !c.hit) sim.rescue(c);
        if (level === 0 && !c.mine) { c.dead = true; }
        return ok();
      }),
      findFood: f => findKind(f, 'food', 'a place to eat'),
      findCharger: f => findKind(f, 'charge', 'a charger'),
      findParking: f => findKind(f, 'parking', 'a car park')
    };
    function findKind(f, kind, what) {
      return onCar(f, c => {
        const { from } = nodeAhead(c), p = N[from];
        const list = (kind === 'charge' ? V.stations : W.places.filter(x => x.kind === kind))
          .map(x => ({ x, d: (W.nx[x.node] - p.x) ** 2 + (W.ny[x.node] - p.y) ** 2 })).sort((a, b) => a.d - b.d).slice(0, 4);
        let best = null, bt = Infinity;
        for (const { x } of list) {
          const way = x.node === from ? [] : path(V, from, x.node, { vmax: c.k.vmax * KMH, bad: shut(c) });
          if (!way) continue;
          const t = way.reduce((s, k) => s + E[k].L / E[k].v, 0); if (t < bt) { bt = t; best = x; }
        }
        if (!best) return no('Could not reach ' + what + ' from here.');
        const l = userStops(c).slice(), at = c.parked && !c.ctl.pulled ? 1 : 0;
        l.splice(at, 0, best.node);
        const r = setList(c, l, kind === 'charge');
        return r.ok ? ok({ place: best.name, node: best.node }) : r;
      });
    }
    function viaRoute(c, k) {
      const { booked, from } = nodeAhead(c), o = { vmax: c.k.vmax * KMH, bad: shut(c) }, e = E[k];
      const a = chain(V, [from, e.a], o), b = chain(V, [e.b, ...userStops(c)], o);
      return a && b && !o.bad(e) ? { r: [...a, k, ...b], booked } : null;
    }
    function resumeCar(c) {
      const ctl = c.ctl;
      if (ctl.pulled) { ctl.resume = true; ctl.wait = 0; note(c, 'Signalled that it wants to rejoin. Waiting for a safe gap.'); return ok(); }
      if (ctl.pull) { ctl.pull = false; note(c, 'Stopped pulling over.'); return ok(); }
      if (c.parked) { if (c.charge) c.charge = false; c.stay = .01; return ok(); }
      return no('It is not stopped at the side.');
    }
    for (const name in ops) K[name] = (...a) => ops[name](null, ...a);
    // the same commands for your own vehicle while you follow another
    K.mine = {};
    for (const name in ops) K.mine[name] = (...a) => sim.me ? ops[name](own ||= { own: true, m: -1 }, ...a) : no('You have no trip running.');

    function note(c, what) {
      const f = c.mine ? (own ||= { own: true, m: -1 }) : spec && !spec.own && resolve(spec) === c ? spec : null;
      if (!f) return;
      (f.dec ||= []).push({ t: m.t, text: what }); if (f.dec.length > 8) f.dec.shift();
      emit('decision', what, { plate: plateOfObj(c) });
    }

    // ---------------- hooks inside the detailed engine ----------------
    const want0 = sim.want;
    sim.want = function (c, e) {
      const ctl = c.ctl;
      let v = want0.call(this, c, e);
      const p = c.letIn;
      if (p) {
        const gap = !p.gone && p.ctl?.resume ? p.e === c.e ? p.s - p.k.len - c.s : c.r[c.i + 1] === p.e ? E[c.e].L - c.s + p.s - p.k.len : -1 : -1;
        if (gap > 0) v = Math.min(v, Math.max(.01, (gap - 6) / 3)); else c.letIn = null;
      }
      if (!ctl) return v;
      if (ctl.pref != null) {
        const zl = W.zoneLimit?.[e.id];
        const t = Math.min(ctl.pref, e.v * 1.25, c.k.vmax * KMH, zl || Infinity);
        v = Math.max(t, c.v * .93); // ease down, do not stamp on the brakes
      }
      if (ctl.pull && !ctl.pulled && ctl.side && ctl.side.e === c.e) v = Math.min(v, Math.max(.6, Math.sqrt(2.4 * Math.max(0, ctl.side.s - c.s)), c.v * .85));
      return v;
    };
    const reroute0 = sim.reroute;
    sim.reroute = function (c, why) {
      const ctl = c.ctl;
      if (!ctl) return reroute0.call(this, c, why);
      if (ctl.via >= 0) {
        if (c.e === ctl.via) ctl.via = -1;
        else { const way = viaRoute(c, ctl.via); if (way) { applyRoute(c, way.r, way.booked); return true; } ctl.via = -1; }
      }
      const id = c.m; c.m = -1;
      const done = reroute0.call(this, c, why);
      c.m = id; if (done) c.fin = true;
      return done;
    };

    // safe to move across into lane `to`? same rule the engine's own lane changes use
    function gapIn(c, to) {
      let F = null, B = null;
      for (const o of E[c.e].q[to]) { if (!sim.knows(c, o, Math.abs(o.s - c.s))) continue; if (o.s >= c.s) { F ||= o; } else B = o; }
      const fg = F ? F.s - F.k.len - c.s : 1e3, bg = B ? c.s - c.k.len - B.s : 1e3;
      const good = fg > 3 + c.v * .5 + Math.max(0, c.v - (F ? F.v : 0)) * 1.5 && bg > 3 + (B ? B.v * .5 + Math.max(0, B.v - c.v) * 2 : 0);
      if (!good && B && !B.haz && bg < 60) B.yieldTo = c;
      return good;
    }
    function moveTo(c, target, dt) {
      const e = E[c.e], to = c.lane + Math.sign(target - c.lane);
      c.cool = 1;
      if (to === c.lane || c.s < c.k.len + 8 || e.L - c.s < 20 || N[e.b].claims.has(c) || !gapIn(c, to)) { c.ctl.moveT = 0; c.ann = null; return; }
      const t = c.ctl.moveT = (c.ctl.moveT || 0) + dt;
      c.ann = { to, t }; // announced for a second before it moves
      if (t < 1) return;
      const q = e.q[c.lane], k = q.indexOf(c); if (k >= 0) q.splice(k, 1);
      c.lane = to; e.q[to].push(c); e.q[to].sort((a, b) => a.s - b.s); c.ctl.moveT = 0; c.ann = null; sim.st.gaps++;
    }
    function clearToRejoin(c) {
      const e = E[c.e];
      const clear = (o, behind) => o.haz || behind > 5 + o.v + o.v * o.v / 4;
      for (const o of e.q[0]) {
        if (o.s <= c.s) { if (!clear(o, c.s - c.k.len - o.s)) return false; }
        else if (o.s - o.k.len - c.s < 4) return false;
      }
      for (const j of N[e.a].inn) if (sim.active.has(j) && j !== e.rev) for (const q of E[j].q) for (const o of q)
        if (!o.haz && o.r[o.i + 1] === c.e && !clear(o, E[j].L - o.s + c.s - c.k.len)) return false;
      return true;
    }
    // after a long wait, slow vehicles behind hold back and let it in (they hear its signal)
    function askToBeLetIn(c) {
      const e = E[c.e];
      for (const o of e.q[0]) if (!o.haz && o.v < 4 && c.s - c.k.len - o.s >= 6) o.letIn = c;
      for (const j of N[e.a].inn) if (sim.active.has(j) && j !== e.rev) for (const q of E[j].q) for (const o of q)
        if (!o.haz && o.v < 4 && o.r[o.i + 1] === c.e && E[j].L - o.s > 15) o.letIn = c;
    }
    function drive(c, dt) {
      const ctl = c.ctl, e = E[c.e];
      if (!c.mine) c.still = 0; // a vehicle you control is never cleared away as stuck
      if (ctl.pulled) {
        if (!ctl.resume) return;
        ctl.wait += dt;
        if (!clearToRejoin(c)) { ctl.safe = 0; if (ctl.wait > 8) askToBeLetIn(c); return; }
        ctl.safe = (ctl.safe || 0) + dt;
        if (ctl.safe < 1) return;
        c.parked = false; c.v = 0; c.cool = 3; c.stay = 0; c.dwell = 0; c.charge = ctl.charge; ctl.pulled = ctl.resume = ctl.pull = false; ctl.safe = 0;
        e.q[0].push(c); e.q[0].sort((a, b) => a.s - b.s);
        note(c, 'Found a gap and rejoined the road.');
        return;
      }
      if (c.parked) { const n = e.b; if (ctl.stay.has(n)) c.stay = Math.max(.01, ctl.stay.get(n)); return; }
      if (ctl.pull) {
        // a spot in the left lane: on level ground, clear of both junctions
        if (!ctl.side || ctl.side.e !== c.e) {
          const lo = c.k.len + 12, hi = e.L - 25, s = Math.max(lo, c.s + c.v * c.v / 4 + 8);
          ctl.side = hi >= lo && s <= hi && e.z0 === 0 && e.z1 === 0 ? { e: c.e, s } : null;
        }
        if (c.lane > 0) moveTo(c, 0, dt); else c.cool = 1;
        const side = ctl.side;
        if (side && c.lane === 0 && c.lat < .2 && c.v < 1 && (side.s - c.s < 4 || c.v < .3) && c.s >= c.k.len + 10 && c.s <= e.L - 22) {
          const q = e.q[0], k = q.indexOf(c); if (k >= 0) q.splice(k, 1);
          c.parked = true; c.v = 0; c.lat = 0; c.dwell = 0; c.stay = 1e9; ctl.charge = !!c.charge; c.charge = false; ctl.pulled = true; ctl.pull = false; ctl.resume = false;
          c.pt = sim.t; sim.unclaim(c); c.ann = null;
          note(c, 'Stopped at the side of the road, out of the way.');
        }
        return;
      }
      if (ctl.lane != null && !c.uturn) { const t = Math.min(ctl.lane, e.lanes - 1); if (c.lane !== t) moveTo(c, t, dt); else c.cool = 1; }
    }
    const lanes0 = sim.lanes;
    sim.lanes = function (dt) {
      // vehicles with a command of their own keep the engine's lane choice out of the way
      for (const c of this.cars) if (c.ctl && (c.ctl.pull || c.ctl.lane != null)) c.cool = 1;
      lanes0.call(this, dt);
      for (const c of this.cars) {
        if (c.ctl && !c.dead) drive(c, dt);
        if (c.m >= 0) { if (lastE[c.m] !== c.e) { lastE[c.m] = c.e; freeT[c.m] += m.ff[c.e]; } }
        else if (c.ce !== c.e) { if (c.ce !== undefined) c.freeT = (c.freeT || 0) + E[c.ce].L / E[c.ce].v; c.ce = c.e; }
      }
    };
    const drop0 = sim.drop;
    sim.drop = function (c) {
      drop0.call(this, c); c.gone = true;
      if (spec && !spec.own && spec.m < 0 && spec.c === c) { spec = null; lost = true; emit('removed', plateOfObj(c) + ' has finished and left the road.', {}); }
    };
    const trip0 = sim.startTrip;
    sim.startTrip = function (...a) { const c = trip0.apply(this, a); own = { own: true, m: -1, dec: [] }; numberObj(c); return c; };
    const crash0 = sim.crash;
    sim.crash = function (a, b, where) {
      const hit = [a, b].filter(c => c.mine || spec && spec.m === c.m && c.m >= 0);
      crash0.call(this, a, b, where);
      for (const c of hit) emit('crashed', plateOfObj(c) + ' was in a crash.', { plate: plateOfObj(c) });
    };

    // ---------------- after each step ----------------
    function watch(f) { // remember what the followed vehicle decided
      const c = f.own ? sim.me : resolve(f);
      if (!c) return;
      const was = f.was, road = E[c.e].name, waiting = !!c.halt && c.v < 1;
      if (was && was.c === c) {
        if (c.lane !== was.lane && c.e === was.e) note(c, c.lane > was.lane ? 'Moved one lane to the right.' : 'Moved one lane to the left.');
        if (road && road !== was.road) note(c, 'Turned on to ' + road + '.');
        if (waiting && !was.waiting) note(c, 'Stopped at a junction: ' + waitReason(c) + '.');
        if (!waiting && was.waiting) note(c, 'Went through the junction.');
        if (c.parked && !was.parked && !c.ctl?.pulled) note(c, c.charge ? 'Pulled in to charge.' : 'Pulled in at a stop.');
      }
      f.was = { c, e: c.e, lane: c.lane, road: road || was?.road, waiting, parked: c.parked };
    }
    const step0 = H.step;
    H.step = function (dt) {
      step0.call(this, dt);
      if (spec) watch(spec);
      if (sim.me && own && !(spec && spec.own)) watch(own);
      // a controlled vehicle that has reached its last stop finishes its trip
      for (const f of spec && !spec.own ? [spec, ...finishing] : finishing) {
        const c = resolve(f);
        if (!c) continue;
        if (c.ctl && c.parked && !c.ctl.pulled && c.stops.length <= 2 && c.stops[0] === c.stops[c.stops.length - 1] && c.m >= 0) {
          m.finish(c.m); sim.drop(c); continue;
        }
        if (f.releasing && c.ctl) {
          if (c.ctl.pulled) c.ctl.resume = true;
          else if (!c.parked && !c.ctl.pull) handBackCar(c);
        }
      }
      const before = finishing.length;
      finishing = finishing.filter(f => { const c = resolve(f); return !(f.releasing && c && !c.ctl); });
      followClock += dt;
      if (finishing.length !== before) { followClock = 0; settle(); }
      else if (focused() && followClock >= .5) { followClock = 0; H.follow(); }
    };

    return K;
  }
  return { attach, CODES };
})();
if (typeof module !== 'undefined') module.exports = Control;
