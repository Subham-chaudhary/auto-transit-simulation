// Self-driving taxis and auto-rickshaws: fleets made of vehicles that are already in the traffic.
// Attached from outside: const TX = Taxi.attach(H, { seed }). Engines are not edited.
// Instance methods wrapped: meso._release, _leave, finish, _spawn, _push, nextEdge, _alternative, _process, closeEdge;
//                           H.step, H.sim.step, H.classOf.
// A fleet vehicle is never released by the queue engine. Between trips it stands off the road at a node
// (meso.cState 3): TX.offRoad counts them, so  vehicles = on roads + in detailed zone + TX.offRoad.
// All times are simulated seconds. Every default marked "estimate" is a guess, not measured data.
const Taxi = (() => {
  const OFF = 3, MICRO = 2;
  const DEFAULTS = {
    carShare: 0.06,       // estimate: share of cars that are taxis
    autoShare: 0.7,       // estimate: share of auto-rickshaws that are for hire
    ratePerVehicle: 2.5,  // estimate: ride requests per hour per fleet vehicle (when ratePerHour is not set)
    ratePerHour: null,    // total ride requests per hour; null = from ratePerVehicle
    demand: true,         // make ride requests
    network: true,        // false: a free taxi only notices requests within `sight`
    sight: 300,
    shared: false,
    shareWilling: 0.6,    // estimate: share of riders who accept sharing
    detour: 1.35,         // a shared rider's time aboard may grow by this factor ...
    detourMax: 300,       // ... and by no more than this many seconds
    maxWait: 600,         // estimate: riders give up after this long without a pickup
    board: 30, alight: 20,// estimate: seconds stopped at the kerb
    cruiseShare: 0.2,     // estimate: idle vehicles that cruise instead of going to a rank
    rankStay: [600, 1500],// estimate: seconds waited at a rank before moving on
    candidates: 2,        // vehicles whose travel time is compared for each request
    gridEvery: 30,        // seconds between refreshes of the free-vehicle map
  };
  // estimate: rupees
  const FARE = { taxi: { base: 50, km: 16, min: 1.5 }, auto: { base: 30, km: 12, min: 1 } };
  const PLACE_WEIGHT = { station: 40, market: 14, mall: 14, hospital: 10, college: 8, office: 8, food: 3, home: 3 };
  const RANK_KINDS = { station: 1, market: 1, mall: 1, hospital: 1 };
  const CELL = 400, TRIP_SCALE = 3000, MAX_AUTO = 8000;

  function rng(s) {
    return () => {
      s = s + 0x6D2B79F5 | 0;
      let t = Math.imul(s ^ s >>> 15, 1 | s);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  class Fleet {
    constructor(H, opts) {
      this.H = H; this.meso = H.meso; this.W = H.W;
      this.cfg = { ...DEFAULTS, ...opts };
      const seed = (opts.seed || 1) >>> 0, W = this.W, m = this.meso;
      this.Rf = rng(seed * 31 + 1);   // fleet membership
      this.Rd = rng(seed * 31 + 2);   // demand (independent of matching, so policies see the same requests)
      this.Ri = rng(seed * 31 + 3);   // idle behaviour
      this.v = [];                    // fleet vehicles
      this.index = new Int32Array(m.cap).fill(-1);
      this.offRoad = 0;
      this.rides = new Map(); this.waiting = []; this.nextRide = 1;
      this.events = []; this.onEvent = null;
      this.due = new Map();           // second -> vehicles to act on
      this.local = new Map();         // target node -> routes near it
      this.sec = m.tick; this.grid = new Map(); this.shareGrid = new Map(); this.gridAt = -1e9;
      this.taken = W.cities.map(() => [0, 0]); // cars, autos
      this.acc = 0;
      this.resetStats();
      this._places();
      this._wrap();
      this._adoptAll();
    }

    resetStats() {
      this.st = { since: this.meso.tick, requests: 0, picked: 0, done: 0, gaveUp: 0, cancelled: 0, shared: 0,
        waits: [], emptyM: 0, loadedM: 0, rideS: 0 };
      this.metres0 = this.meso.stats.metres;
    }

    // ---------- places where people want rides, and ranks ----------
    _places() {
      const W = this.W, m = this.meso, R = rng(911);
      const w = W.cities.map(() => new Map());
      this.ranks = W.cities.map(() => []);
      for (const p of W.places) {
        const k = PLACE_WEIGHT[p.kind];
        if (k && W.zoneOf[p.node] >= 0) w[p.city].set(p.node, (w[p.city].get(p.node) || 0) + k);
        if (RANK_KINDS[p.kind] && W.zoneOf[p.node] >= 0) this.ranks[p.city].push(p.node);
      }
      // a few ordinary corners per zone, so that rides also start in plain streets
      for (let c = 0; c < W.cities.length; c++) for (const z of m.cityZones[c]) {
        const a = m.zStart[z], n = m.zStart[z + 1] - a;
        for (let i = 0; i < 5; i++) {
          const node = m.zNodes[a + (R() * n | 0)];
          w[c].set(node, (w[c].get(node) || 0) + 2);
        }
      }
      this.points = w.map(map => {
        const nodes = [...map.keys()], cum = new Float64Array(nodes.length);
        let s = 0;
        nodes.forEach((n, i) => { s += map.get(n); cum[i] = s; });
        return { nodes, cum, sum: s };
      });
      this.ranks.forEach((r, c) => { if (!r.length) r.push(this.points[c].nodes[0]); });
    }
    _point(c, R) {
      const p = this.points[c], x = R() * p.sum;
      let a = 0, b = p.cum.length - 1;
      while (a < b) { const h = a + b >> 1; if (p.cum[h] < x) a = h + 1; else b = h; }
      return p.nodes[a];
    }
    dist(a, b) { return Math.hypot(this.W.nx[a] - this.W.nx[b], this.W.ny[a] - this.W.ny[b]); }

    // ---------- routes: shared zone tables far away, a small cached search near the target ----------
    _local(t) {
      let r = this.local.get(t);
      if (r) return r;
      const W = this.W, m = this.meso, z = W.zoneOf[t];
      let want = 0;
      if (z >= 0) want = m.zStart[z + 1] - m.zStart[z];
      const centre = z >= 0 ? W.zoneNode[z] : -1;
      let needCentre = centre >= 0;
      const next = new Map(), time = new Map([[t, 0]]), done = new Set(), heap = [[0, t]];
      while (heap.length && done.size < 1500) {
        const top = heap[0], last = heap.pop();
        if (heap.length) {
          let i = 0;
          for (;;) {
            let c = 2 * i + 1;
            if (c >= heap.length) break;
            if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
            if (heap[c][0] >= last[0]) break;
            heap[i] = heap[c]; i = c;
          }
          heap[i] = last;
        }
        const u = top[1];
        if (done.has(u)) continue;
        done.add(u);
        if (W.zoneOf[u] === z) want--;
        if (u === centre) needCentre = false;
        if (want <= 0 && !needCentre) break;
        for (let k = W.inStart[u]; k < W.inStart[u + 1]; k++) {
          const e = W.inList[k];
          if (m.closed[e]) continue;
          const x = W.ea[e], d = top[0] + m.ff[e] + 1.5;
          if (done.has(x) || (time.has(x) && time.get(x) <= d)) continue;
          time.set(x, d); next.set(x, e);
          let i = heap.length; heap.push(0);
          while (i) { const p = i - 1 >> 1; if (heap[p][0] <= d) break; heap[i] = heap[p]; i = p; }
          heap[i] = [d, x];
        }
      }
      r = next;
      if (this.local.size > 6000) this.local.delete(this.local.keys().next().value);
      this.local.set(t, r);
      return r;
    }

    _step(t, node, variant) {
      const e = this._local(t).get(node);
      if (e !== undefined) return e;
      const z = this.W.zoneOf[t];
      return this.meso._lookup(z, variant, node);
    }

    // Travel time and distance by following the routing tables: no search per request.
    // Away from the target the tables are read straight from the queue engine's arrays; this is the hot loop.
    estimate(from, to) {
      const W = this.W, m = this.meso, loc = this._local(to), z = W.zoneOf[to], w = m.wt[0];
      const zc = W.zoneCity[z], l = m.dom[zc].loc, zt = m.zt[0], zo = m.zoff[z], gt = m.gt[0], go = zc * W.N;
      const os = W.outStart, ol = W.outList, eb = W.eb, eL = W.eL;
      let node = from, s = 0, metres = 0;
      for (let i = 0; i < 2000 && node !== to; i++) {
        let e = loc.get(node);
        if (e === undefined) {
          let k = l[node] >= 0 ? zt[zo + l[node]] : 255;
          if (k === 255) k = gt[go + node];
          if (k === 255) break;
          e = ol[os[node] + k];
        }
        s += w[e]; metres += eL[e]; node = eb[e];
      }
      return node === to ? { s: s / 4, m: metres } : { s: Infinity, m: Infinity };
    }

    // ---------- joining the engines ----------
    _wrap() {
      const tx = this, m = this.meso, H = this.H, W = this.W, ix = this.index;
      const of = car => ix[car] >= 0 ? tx.v[ix[car]] : null;
      const release = m._release.bind(m), leave = m._leave.bind(m), finish = m.finish.bind(m), spawn = m._spawn.bind(m),
        push = m._push.bind(m), nextEdge = m.nextEdge.bind(m), alt = m._alternative.bind(m), process = m._process.bind(m),
        close = m.closeEdge.bind(m);
      m._release = car => { const x = of(car); if (x) tx._arrived(x, W.eb[m.cEdge[car]]); else release(car); };
      m._leave = (e, at, why) => { const fleet = ix[m.head[e]] >= 0; leave(e, at, why); if (fleet) m.stats[why]--; };
      m.finish = car => {
        const x = of(car);
        if (!x) return finish(car);
        if (m.cState[car] !== MICRO) return false;
        const c = tx._detailed(car);
        if (c) m.cEdge[car] = c.e;
        finish(car); m.stats.arrived--;
        return true;
      };
      m._spawn = (city, initial) => {
        const car = m.nFree ? m.freeCars[m.nFree - 1] : -1;
        const ok = spawn(city, initial);
        if (ok) tx._consider(car);
        return ok;
      };
      m._push = (car, e, enter) => {
        push(car, e, enter);
        const x = of(car);
        if (x) tx._drove(x, W.eL[e]);
      };
      m.nextEdge = (car, node) => {
        const x = of(car);
        if (!x || x.target < 0) return nextEdge(car, node);
        return node === x.target ? -1 : tx._step(x.target, node, m.cVar[car]);
      };
      // At its target a fleet vehicle must stop even where an ordinary car would drive on.
      m._alternative = (car, node, avoid, back, room) => {
        const x = of(car);
        if (x && x.target === node) { m._schedule(m.cEdge[car], m.tick); return -1; }
        return alt(car, node, avoid, back, room);
      };
      m._process = e => {
        let car;
        while ((car = m.head[e]) >= 0 && ix[car] >= 0 && tx.v[ix[car]].target === W.eb[e]) {
          const at = Math.max(m.cExit[car], m.nextFree[e]);
          if (at > m.tick) break;
          m._leave(e, at, 'arrived');
        }
        process(e);
      };
      m.closeEdge = (e, shut) => { tx.local.clear(); close(e, shut); };

      const hstep = H.step.bind(H), sstep = H.sim.step.bind(H.sim);
      H.sim.step = dt => {
        sstep(dt);
        for (const c of H.sim.cars) if (c.m >= 0 && ix[c.m] >= 0) tx._drove(tx.v[ix[c.m]], c.v * dt);
      };
      H.step = dt => { hstep(dt); while (tx.sec < m.tick) tx._second(++tx.sec); };

      const base = H.classOf ? H.classOf.bind(H) : car => ['car', 'auto', 'bus', 'truck', 'bike'][m.vtype[car]];
      H.classOf = car => ix[car] >= 0 ? (m.vtype[car] === 1 ? 'auto' : 'taxi') : base(car);
    }

    _drove(x, metres) { if (x.aboard) this.st.loadedM += metres; else this.st.emptyM += metres; }
    _detailed(car) { return this.H.sim.cars.find(c => c.m === car) || null; }

    // The fleet is a fixed number per city and kind: the set share of that city's cars and autos.
    // Members never leave, so it must not be topped up merely because other vehicles come and go.
    _quota(c, type) {
      return Math.round((type ? this.cfg.autoShare * 0.18 : this.cfg.carShare * 0.68) * this.meso.target[c]);
    }
    _suitable(car) {
      const m = this.meso, c = m.cHome[car], e = m.cEdge[car];
      return m.vtype[car] <= 1 && this.index[car] < 0 && e >= 0 && this.W.ecity[e] === c && this.W.zoneCity[m.cDest[car]] === c;
    }

    _adoptAll() {
      const m = this.meso, pool = this.W.cities.map(() => [[], []]);
      for (let car = 0; car < m.cap; car++) if (m.cState[car] && this._suitable(car)) pool[m.cHome[car]][m.vtype[car]].push(car);
      pool.forEach((kinds, c) => kinds.forEach((l, type) => {
        for (let n = this._quota(c, type), i = 0; n > 0 && i < l.length; n--, i++) {
          const j = i + (this.Rf() * (l.length - i) | 0), car = l[j];
          l[j] = l[i]; this._join(car);
        }
      }));
    }

    // a vehicle created later joins only while its city is short (for example when attached before fill)
    _consider(car) {
      const m = this.meso;
      if (this._suitable(car) && this.taken[m.cHome[car]][m.vtype[car]] < this._quota(m.cHome[car], m.vtype[car])) this._join(car);
    }

    _join(car) {
      const m = this.meso, c = m.cHome[car], type = m.vtype[car];
      this.taken[c][type]++;
      const x = { i: this.v.length, car, city: c, type, target: -1, mode: 'cruise', node: -1, plan: [], aboard: 0,
        parked: false, ready: 0, blocked: 0, token: 0 };
      this.index[car] = x.i; this.v.push(x);
    }

    // ---------- moving a vehicle ----------
    _later(x, at) {
      x.token = at = Math.max(at, this.meso.tick + 1);
      let l = this.due.get(at);
      if (!l) this.due.set(at, l = []);
      l.push(x);
    }

    _arrived(x, node) {
      const m = this.meso;
      m.cState[x.car] = OFF; m.cEdge[x.car] = -1; this.offRoad++;
      x.parked = true; x.node = node; x.blocked = 0; x.ready = m.tick;
      // acted on after the engine step, never from inside it
      this._later(x, m.tick + 1);
    }

    // Sends a vehicle towards x.target from wherever it is.
    _retarget(x) {
      const m = this.meso, car = x.car;
      if (x.target >= 0) m.cDest[car] = this.W.zoneOf[x.target];
      m.cTurn[car] = -1; m.cHops[car] = 0;
      if (x.parked) { this._later(x, Math.max(m.tick + 1, x.ready)); return; }
      if (m.cState[car] === MICRO) { const c = this._detailed(car); if (c) this.H.sim.reroute(c); }
      else if (m.head[m.cEdge[car]] === car) m._schedule(m.cEdge[car], Math.max(m.cExit[car], m.nextFree[m.cEdge[car]]));
    }

    // Pull out from the kerb, only when there is room.
    _depart(x) {
      const m = this.meso, W = this.W, car = x.car, node = x.node;
      let e = x.target >= 0 ? this._step(x.target, node, m.cVar[car]) : -1;
      if (e < 0 || m.closed[e] || x.blocked > 30) {
        const a = W.outStart[node], k = W.outStart[node + 1] - a;
        for (let i = 0; i < k; i++) {
          const f = W.outList[a + (i + x.blocked) % k];
          if (!m.closed[f]) { e = f; break; }
        }
      }
      let ok = false;
      if (e >= 0 && !m.closed[e]) {
        if (m.micro[e]) {
          m.cState[car] = MICRO; m.cEdge[car] = e; m.inMicro++;
          ok = this.H.enter(car, e) !== false;
          if (!ok) { m.cState[car] = OFF; m.cEdge[car] = -1; m.inMicro--; }
          else this._drove(x, 0);
        } else if ((m.onEdge[e] + m.reserved[e] < m.store[e] && m.waitHead[e] < 0) || x.blocked > 120) {
          m._push(car, e, m.t); ok = true;
        }
      }
      if (ok) { x.parked = false; x.blocked = 0; this.offRoad--; }
      else { x.blocked++; this._later(x, m.tick + 1); }
    }

    _act(x) {
      if (!x.parked) return;
      const now = this.meso.tick;
      if (x.plan.length) {
        if (x.plan[0].node === x.node) { this._serve(x); return; }
        if (now < x.ready) { this._later(x, x.ready); return; }
        x.target = x.plan[0].node; this.meso.cDest[x.car] = this.W.zoneOf[x.target];
        this._depart(x);
        return;
      }
      // idle
      if (now < x.ready) { this._later(x, x.ready); return; }
      if (x.mode !== 'rank' && x.target === x.node && this.ranks[x.city].includes(x.node)) {
        x.mode = 'rank';
        const [a, b] = this.cfg.rankStay;
        x.ready = now + (a + this.Ri() * (b - a) | 0);
        this._later(x, x.ready);
        return;
      }
      if (x.target < 0 || x.target === x.node) this._idleTarget(x, x.node);
      this.meso.cDest[x.car] = this.W.zoneOf[x.target];
      this._depart(x);
    }

    _idleTarget(x, from) {
      const c = x.city, R = this.Ri;
      let t = -1;
      if (R() < this.cfg.cruiseShare) {
        x.mode = 'cruise';
        for (let i = 0; i < 8 && t < 0; i++) { const p = this._point(c, R); if (p !== from && (this.dist(p, from) < 1500 || i === 7)) t = p; }
      } else {
        x.mode = 'reposition';
        const ranks = this.ranks[c];
        if (R() < 0.7) {
          let bd = Infinity;
          for (const r of ranks) { const d = this.dist(r, from); if (r !== from && d < bd) { bd = d; t = r; } }
        } else t = ranks[R() * ranks.length | 0];
      }
      if (t < 0 || t === from) { t = this._point(c, R); if (t === from) t = this.points[c].nodes[(this.points[c].nodes.indexOf(t) + 1) % this.points[c].nodes.length]; }
      x.target = t;
    }

    // Everything planned at this node happens, then the vehicle waits for the boarding time.
    _serve(x) {
      const now = this.meso.tick;
      let wait = 0;
      while (x.plan.length && x.plan[0].node === x.node) {
        const s = x.plan.shift(), r = s.ride;
        if (s.pick) {
          x.aboard++; r.status = 'riding'; r.pickedAt = now; this.st.picked++; this.st.waits.push(now - r.t);
          wait = Math.max(wait, this.cfg.board);
          this._event('pickup', r);
        } else {
          x.aboard--; r.status = 'done'; r.doneAt = now; this.st.done++; this.st.rideS += now - r.pickedAt;
          wait = Math.max(wait, this.cfg.alight);
          this._event('dropoff', r);
          if (!r.user) this.rides.delete(r.id);
        }
      }
      x.ready = now + wait;
      if (!x.plan.length) { x.aboard = 0; this._idleTarget(x, x.node); this._index(this.grid, x); }
      else x.target = x.plan[0].node;
      this._later(x, x.ready);
    }

    // ---------- requests ----------
    _event(type, r, extra) {
      if (!r.user && !this.onEvent) return;
      const ev = { t: this.meso.tick, type, ride: r.id, user: r.user, m: r.veh ? r.veh.car : -1, ...extra };
      if (r.user) this.events.push(ev);
      if (this.onEvent) this.onEvent(ev);
    }

    _ride(from, to, o) {
      const r = { id: this.nextRide++, from, to, city: this.W.ncity[from], t: this.meso.tick, status: 'waiting', veh: null,
        shared: !!o.shared, kind: o.kind || null, user: !!o.user, retry: 0, tries: 0, pickedAt: -1, doneAt: -1, direct: 0, metres: 0 };
      this.rides.set(r.id, r); this.waiting.push(r); this.st.requests++;
      return r;
    }

    _demand() {
      if (!this.cfg.demand || !this.v.length) return;
      const R = this.Rd, W = this.W;
      const rate = (this.cfg.ratePerHour ?? this.cfg.ratePerVehicle * this.v.length) / 3600;
      // cities ask for rides in proportion to their traffic
      const size = this.meso.target;
      let total = 0; for (let i = 0; i < size.length; i++) total += size[i];
      // Poisson arrivals in this second
      let k = 0;
      for (let p = R(), l = Math.exp(-Math.min(rate, 500)); p > l; p *= R()) k++;
      for (; k > 0; k--) {
        let x = R() * total, c = 0;
        while (c < W.cities.length - 1 && x >= size[c]) x -= size[c++];
        const from = this._point(c, R), willing = R() < this.cfg.shareWilling;
        let to = from;
        for (let i = 0; i < 12; i++) {
          const q = this._point(c, R), d = this.dist(from, q);
          if (d > 500 && R() < Math.exp(-(d - 500) / TRIP_SCALE)) { to = q; break; }
          if (i === 11 && q !== from) to = q;
        }
        if (to !== from) this._ride(from, to, { shared: this.cfg.shared && willing });
      }
    }

    // where a vehicle can next change its plan, and how long until it gets there
    _where(x) {
      const m = this.meso, car = x.car;
      // an idle vehicle waiting at a rank can leave at once
      if (x.parked) return { node: x.node, s: x.plan.length ? Math.max(0, x.ready - m.tick) : 0 };
      const e = m.cEdge[car];
      if (m.cState[car] === MICRO) {
        const c = this._detailed(car);
        if (c) return { node: this.W.eb[c.e], s: (this.V().edges[c.e].L - c.s) / Math.max(3, c.v) };
        return { node: this.W.eb[e], s: m.ff[e] };
      }
      return { node: this.W.eb[e], s: Math.max(0, m.cExit[car] - m.tick) };
    }
    V() { return this.H.V; }

    _cell(node) { return (this.W.nx[node] / CELL + 1000 | 0) * 4096 + (this.W.ny[node] / CELL + 1000 | 0); }
    _posNode(x) {
      if (x.parked) return x.node;
      return this.W.eb[this.meso.cEdge[x.car]];
    }
    _buildGrid() {
      for (const g of [this.grid, this.shareGrid]) for (const l of g.values()) l.length = 0;
      this.gridAt = this.meso.tick;
      for (const x of this.v) {
        let g;
        if (!x.plan.length) g = this.grid;
        else if (this.cfg.shared && this._shareable(x)) g = this.shareGrid;
        else continue;
        this._index(g, x);
      }
    }
    _index(g, x) {
      const k = this._cell(this._posNode(x));
      let l = g.get(k);
      if (!l) g.set(k, l = []);
      l.push(x);
    }
    _shareable(x) {
      const p = x.plan;
      if (!p.length) return false;
      const r = p[p.length - 1].ride;
      return r.shared && p.every(s => s.ride === r);
    }

    // up to n vehicles closest (as the crow flies) to a node, from the grid
    _near(grid, node, n, reach, ok) {
      const W = this.W, px = W.nx[node], py = W.ny[node], cx = px / CELL + 1000 | 0, cy = py / CELL + 1000 | 0;
      const best = [], rings = Math.ceil(reach / CELL);
      const look = (i, j) => {
        const l = grid.get(i * 4096 + j);
        if (l) for (const x of l) {
          if (!ok(x)) continue;
          const q = this._posNode(x), d = Math.hypot(W.nx[q] - px, W.ny[q] - py);
          if (d > reach || (best.length === n && d >= best[n - 1].d)) continue;
          let k = best.length;
          while (k && best[k - 1].d > d) k--;
          best.splice(k, 0, { x, d });
          if (best.length > n) best.pop();
        }
      };
      let found = 0;
      for (let r = 0; r <= rings; r++) {
        if (!r) look(cx, cy);
        else {
          for (let i = -r; i <= r; i++) { look(cx + i, cy - r); look(cx + i, cy + r); }
          for (let j = -r + 1; j < r; j++) { look(cx - r, cy + j); look(cx + r, cy + j); }
        }
        // close enough is good enough: stop one ring after the list is full
        if (best.length === n && (best[n - 1].d <= r * CELL || ++found > 1)) break;
      }
      return best;
    }

    _fits(x, r) {
      if (x.city !== r.city) return false;
      if (r.kind) return r.kind === (x.type ? 'auto' : 'taxi');
      return !x.type || this.dist(r.from, r.to) < MAX_AUTO;
    }

    _findFree(r) {
      const left = this.cfg.maxWait - (this.meso.tick - r.t);
      const free = x => !x.plan.length && !x.aboard && this._fits(x, r);
      if (!this.cfg.network) {
        const l = this._near(this.grid, r.from, 1, this.cfg.sight, free);
        if (!l.length) return null;
        const x = l[0].x, w = this._where(x);
        return { x, eta: w.s + this.estimate(w.node, r.from).s };
      }
      let best = null;
      for (const { x } of this._near(this.grid, r.from, this.cfg.candidates, 6000, free)) {
        const w = this._where(x), eta = w.s + this.estimate(w.node, r.from).s;
        if (eta <= left && (!best || eta < best.eta)) best = { x, eta };
      }
      return best;
    }

    // A second party for a taxi that has one: pick up first, then drop in whichever order keeps both detours small.
    _findShared(r) {
      const left = this.cfg.maxWait - (this.meso.tick - r.t), now = this.meso.tick;
      const ok = x => this._shareable(x) && this._fits(x, r) && x.plan.length > 0;
      const reach = this.cfg.network ? 2500 : this.cfg.sight;
      const direct = r.direct;
      const limit = d => Math.min(d * this.cfg.detour, d + this.cfg.detourMax);
      let best = null;
      for (const { x } of this._near(this.shareGrid, r.from, 1, reach, ok)) {
        const a = x.plan[x.plan.length - 1].ride, aboard = a.status === 'riding', w = this._where(x);
        // time until the first rider boards (if not aboard yet), then the new pickup
        let t = w.s, node = w.node;
        let aStart = aboard ? a.pickedAt - now : 0;
        if (!aboard) {
          t += this.estimate(node, a.from).s; aStart = t; t += this.cfg.board; node = a.from;
        }
        const eta = t + this.estimate(node, r.from).s;
        if (eta > left) continue;
        const t0 = eta + this.cfg.board;
        const ab = this.estimate(r.from, a.to).s, ba = this.estimate(a.to, r.to).s;
        const bEnd = direct, aEnd = this.estimate(r.to, a.to).s;
        const options = [
          { order: 'a', aT: t0 + ab - aStart, bT: ab + this.cfg.alight + ba, cost: ab + ba },
          { order: 'b', aT: t0 + bEnd + this.cfg.alight + aEnd - aStart, bT: bEnd, cost: bEnd + aEnd },
        ];
        for (const o of options) {
          if (o.aT > limit(a.direct) || o.bT > limit(direct)) continue;
          if (!best || eta < best.eta || (best.x === x && o.cost < best.cost)) best = { x, eta, a, order: o.order, cost: o.cost, pickedA: aboard };
        }
      }
      return best;
    }

    _match(r) {
      let best = this._findFree(r), share = null;
      if (r.shared) {
        r.direct = r.direct || this.estimate(r.from, r.to).s;
        const s = this._findShared(r);
        if (s && (!best || s.eta <= best.eta + 120)) share = s;
      }
      if (share) best = share;
      if (!best) return false;
      const x = best.x;
      r.direct = r.direct || this.estimate(r.from, r.to).s;
      r.veh = x; r.status = 'coming'; r.eta = this.meso.tick + best.eta;
      const pick = { node: r.from, pick: true, ride: r }, drop = { node: r.to, pick: false, ride: r };
      if (share) {
        const a = share.a, da = { node: a.to, pick: false, ride: a };
        const head = share.pickedA ? [] : [{ node: a.from, pick: true, ride: a }];
        x.plan = head.concat(pick, share.order === 'a' ? [da, drop] : [drop, da]);
        this.st.shared++;
        a.withOther = r.withOther = true;
        this._event('shared', a);
      } else x.plan = [pick, drop];
      this._event('assigned', r, { eta: Math.round(best.eta) });
      x.mode = 'hired';
      x.target = x.plan[0].node;
      // a vehicle waiting at a rank leaves at once; one still boarding finishes first
      if (x.parked && x.plan.length === 2 && !share) x.ready = this.meso.tick;
      this._retarget(x);
      return true;
    }

    // removes a ride from its vehicle and lets the vehicle carry on
    _unassign(r) {
      const x = r.veh;
      if (!x) return;
      const first = x.plan[0];
      x.plan = x.plan.filter(s => s.ride !== r);
      if (r.status === 'riding') {
        // set the rider down at the next corner
        x.aboard--;
      }
      if (!x.plan.length) { this._idleTarget(x, this._where(x).node); this._retarget(x); }
      else if (x.plan[0] !== first) { x.target = x.plan[0].node; this._retarget(x); }
    }

    _second(now) {
      const due = this.due.get(now);
      if (due) {
        this.due.delete(now);
        for (const x of due) if (x.token === now) { x.token = 0; this._act(x); }
      }
      this._demand();
      if (!this.waiting.length) return;
      if (now - this.gridAt >= this.cfg.gridEvery) this._buildGrid();
      const keep = [], every = this.cfg.network ? 10 : 2;
      for (const r of this.waiting) {
        if (r.status !== 'waiting' && r.status !== 'coming') continue;
        if (now - r.t >= this.cfg.maxWait) {
          this._unassign(r); r.status = 'gave up'; r.veh = null; this.st.gaveUp++;
          this._event('gaveup', r);
          if (!r.user) this.rides.delete(r.id);
          continue;
        }
        // a request that keeps failing is tried less often
        if (r.status === 'waiting' && now >= r.retry && !this._match(r)) r.retry = now + every * Math.min(6, ++r.tries);
        keep.push(r);
      }
      this.waiting = keep;
    }

    // ---------- for the person using the page ----------
    quote(from, to, kind = 'taxi', shared = false) {
      const trip = this.estimate(from, to), f = FARE[kind];
      let price = f.base + f.km * trip.m / 1000 + f.min * trip.s / 60;
      if (shared) price *= 0.75;
      if (this.meso.tick - this.gridAt >= this.cfg.gridEvery) this._buildGrid();
      const found = this._findFree({ from, to, city: this.W.ncity[from], kind, t: this.meso.tick });
      return { kind, price: Math.round(price), km: trip.m / 1000, rideS: Math.round(trip.s),
        waitS: found ? Math.round(found.eta) : null };
    }
    requestRide(from, to, opts = {}) {
      if (from === to || this.W.zoneOf[from] < 0 || this.W.zoneOf[to] < 0) return null;
      const q = this.quote(from, to, opts.kind || 'taxi', opts.shared);
      const r = this._ride(from, to, { kind: opts.kind || 'taxi', shared: opts.shared && this.cfg.shared, user: true });
      r.price = q.price;
      this._event('requested', r);
      if (!this._match(r)) r.retry = this.meso.tick + 1;
      return { id: r.id, ...q };
    }
    status(id) {
      const r = this.rides.get(id);
      if (!r) return null;
      const x = r.veh, now = this.meso.tick;
      let eta = null, ref = null;
      if (x && r.status !== 'done' && r.status !== 'cancelled') {
        const w = this._where(x), goal = r.status === 'riding' ? r.to : r.from;
        eta = Math.round(w.s + this.estimate(w.node, goal).s);
      }
      if (x) ref = this.ref(x.car);
      return { id: r.id, status: r.status === 'coming' && x.parked && x.node === r.from ? 'arrived' : r.status,
        ref, waitedS: (r.pickedAt >= 0 ? r.pickedAt : now) - r.t, etaS: eta, price: r.price, shared: !!r.withOther };
    }
    cancel(id) {
      const r = this.rides.get(id);
      if (!r || r.status === 'done' || r.status === 'cancelled' || r.status === 'gave up') return false;
      this._unassign(r);
      r.status = 'cancelled'; this.st.cancelled++;
      this._event('cancelled', r);
      return true;
    }

    ref(car) { return { m: car, c: this.index[car] >= 0 && this.meso.cState[car] === MICRO ? this._detailed(car) : null }; }
    isFleet(car) { return this.index[car] >= 0; }
    occupancy(car) { const i = this.index[car]; return i < 0 ? null : this.v[i].aboard ? 'occupied' : 'free'; }
    // vehicles standing off the road, for drawing
    forEachStanding(fn) { for (const x of this.v) if (x.parked) fn(x.car, x.node, x.aboard > 0); }

    stats() {
      const st = this.st, w = [...st.waits].sort((a, b) => a - b), hours = Math.max(1, this.meso.tick - st.since) / 3600;
      let free = 0, atRank = 0, repositioning = 0, busy = 0;
      for (const x of this.v) {
        if (x.plan.length || x.aboard) busy++;
        else if (x.mode === 'reposition') repositioning++;
        else { free++; if (x.mode === 'rank') atRank++; }
      }
      const km = (st.emptyM + st.loadedM) / 1000, out = st.picked + st.gaveUp;
      return { fleet: this.v.length, free, atRank, busy, repositioning, waitingNow: this.waiting.length,
        requests: st.requests, picked: st.picked, gaveUp: st.gaveUp, cancelled: st.cancelled, shared: st.shared,
        waitAvg: w.length ? w.reduce((a, b) => a + b, 0) / w.length : 0,
        wait90: w.length ? w[Math.floor(0.9 * (w.length - 1))] : 0,
        served: out ? st.picked / out : 1,
        emptyShare: km ? st.emptyM / 1000 / km : 0, fleetKm: km,
        totalKm: (this.meso.stats.metres - this.metres0) / 1000,
        ridesPerHour: st.done / hours };
    }
  }

  return { attach: (H, opts = {}) => new Fleet(H, opts), DEFAULTS, FARE };
})();
if (typeof module !== 'undefined') module.exports = Taxi;
