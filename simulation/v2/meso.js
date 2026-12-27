// Queue engine: every car is its own agent, roads are FIFO queues (as in MATSim's QSim).
// Event driven: only edges whose head car is due are touched. All per-car and per-edge state is in typed arrays.
//
// Beyond the contract:
//   build(ms) -> true when the routing tables are ready (call it from a browser frame); step() finishes it if needed
//   finish(car)      a car handed to the detailed engine has ended its trip there (nextEdge returned -1)
//   car ids are reused after a car parks; forEachOnEdge gives (car, position) front car first
//   setMix([car,auto,bus,truck,bike]) shares for trips that start from now on (also opts.mix)
//   isFull(e): no room to enter. Use it instead of comparing onEdge with store: onEdge counts vehicles,
//   store is room in cars, and a bike takes much less than a car's room.
//   opts.wave: speed (m/s) at which freed room travels back up a road (default 5 = 18 km/h; 0 = instantly)
//   counters in .stats; .inMicro = cars currently owned by the detailed engine; count includes them
const Meso = (() => {
  const VMAX = [33.3, 13.9, 22.2, 19.4, 22.2];    // car, auto, bus, truck, bike (m/s)
  // Room and saturation headway per vehicle in tenths of a passenger-car unit (PCU). Chosen near Indian
  // measurements (bike 0.21-0.23, auto 0.85-1.03, but bus/truck 3.7-5.2) and below the design values of
  // IRC:106-1990 for two-wheelers and autos (0.5-0.75, 1.2-2.0; bus and truck 2.2-3.7). Both sets are
  // tabulated in https://komunikacie.uniza.sk/pdfs/csl/2025/02/10.pdf
  const UNITS = [10, 8, 28, 25, 3];
  // Shares of MOVING vehicles, car, auto, bus, truck, bike. An ESTIMATE, not a count: RESEARCH.md section 3
  // guesses about 24,000 two-wheelers, 4,000 autos, 2,500 cars and a few thousand buses and trucks moving
  // at once in Bhubaneswar; no measured figure was found.
  const MIX = [0.09, 0.12, 0.02, 0.05, 0.72];
  const NV = 3;                                   // routing table variants
  const WHEEL = 2048, MASK = WHEEL - 1, DIAL = 4096;
  const DETOUR_AFTER = 60, SQUEEZE_AFTER = 120;   // seconds blocked at the head
  const NONE = 255, FREE = 0, QUEUED = 1, MICRO = 2;

  function hash(a, b) {
    let h = Math.imul(a + 1, 73856093) ^ Math.imul(b + 7, 19349663);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  class Meso {
    constructor(W, opts = {}) {
      this.W = W;
      const N = W.N, E = W.E, C = W.cities.length, Z = W.zoneNode.length;
      const sum = W.cities.reduce((s, c) => s + c.target, 0);
      const cap = this.cap = opts.cap || Math.ceil(sum * 1.1) + 1000;
      this.C = C; this.Z = Z;
      this.rs = (opts.seed || 1) >>> 0;
      this.refreshPerTick = opts.refreshPerTick ?? 12;  // zone tables rebuilt per simulated second; fewer and jams pile up
      this.urgentPerTick = opts.urgentPerTick ?? 24;    // tables rebuilt per second after a closure
      this.onHandover = null;
      this.t = 0; this.tick = 0; this.count = 0; this.inMicro = 0;
      this.stats = { spawned: 0, arrived: 0, gaveUp: 0, moves: 0, detours: 0, forced: 0, closureDiversions: 0,
        handovers: 0, injected: 0, tablesRebuilt: 0, metres: 0, interTrips: 0 };

      // cars
      this.cLink = new Int32Array(cap); this.cEdge = new Int32Array(cap).fill(-1); this.cTurn = new Int32Array(cap);
      this.cEnter = new Float32Array(cap); this.cExit = new Float32Array(cap);
      this.cDest = new Int16Array(cap); this.cHome = new Int8Array(cap);
      this.cVar = new Uint8Array(cap); this.vtype = new Uint8Array(cap);
      this.cState = new Uint8Array(cap); this.cHops = new Uint16Array(cap);
      this.freeCars = new Int32Array(cap); for (let i = 0; i < cap; i++) this.freeCars[i] = cap - 1 - i;
      this.nFree = cap;

      // edges
      this.onEdge = new Int32Array(E);
      this.head = new Int32Array(E).fill(-1); this.tail = new Int32Array(E).fill(-1);
      this.store = new Int32Array(E); this.ff = new Float32Array(E); this.crossT = new Float32Array(E); // crossT: crossing time reported by the detailed engine, 0 = none
      this.headway = new Float32Array(E);
      this.nextFree = new Float64Array(E); this.obs = new Float32Array(E);
      this.closed = new Uint8Array(E); this.micro = new Uint8Array(E);
      // room in use, tenths of a PCU: vehicles on the edge, and space freed but not yet felt at its entrance
      this.used = new Int32Array(E); this.holes = new Int32Array(E); this.room = new Int32Array(E);
      this.wave = opts.wave ?? 5;
      this.hq = []; for (let i = 0; i < WHEEL; i++) this.hq.push([]);
      this.junctionShare = opts.junctionShare ?? 0.9; this.mixCum = new Float64Array(VMAX.length); this.setMix(opts.mix || MIX);
      // waiting for room downstream: FIFO of upstream edges per full edge (this is what makes merging fair)
      this.waitHead = new Int32Array(E).fill(-1); this.waitTail = new Int32Array(E).fill(-1);
      this.waitNext = new Int32Array(E).fill(-1); this.waitOn = new Int32Array(E).fill(-1);
      this.reserved = new Uint16Array(E); this.resv = new Int32Array(E).fill(-1);
      this.blocked = new Float32Array(E).fill(-1);
      // two time wheels: "try this edge" and "this head has been stuck long enough"
      this.wH = new Int32Array(WHEEL).fill(-1); this.wT = new Int32Array(WHEEL).fill(-1); this.wN = new Int32Array(E).fill(-1);
      this.inWheel = new Uint8Array(E);
      this.dH = new Int32Array(WHEEL).fill(-1); this.dN = new Int32Array(E).fill(-1); this.inDead = new Uint8Array(E);

      for (let e = 0; e < E; e++) {
        const L = W.eL[e];
        this.store[e] = Math.max(2 * W.elanes[e], Math.floor(L * W.elanes[e] / 7.5)); // the shortest pieces of real roads still hold a vehicle on its way in and one on its way out
        this.room[e] = this.store[e] * 10;
        this.ff[e] = Math.max(0.2, L / W.ev[e]);
        this.obs[e] = this.ff[e];
      }
      this._junctions();
      this._graph();
      this._zones();
      this._interLimit();
      this.localShare = opts.localShare ?? 0.4; this.interShare = opts.interShare ?? 0.2;
      this.target = new Int32Array(C); this.live = new Int32Array(C);
      for (let c = 0; c < C; c++) this.target[c] = W.cities[c].target;
      this.built = false; this.buildMs = 0;
      this._builder = this._build();
      if (!opts.incremental) this.build();
    }

    rand() { // mulberry32, state on the object so runs repeat
      let s = this.rs = (this.rs + 0x6D2B79F5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    // Outflow headway. Where several approaches compete, each gets a fixed share of the green, so none can starve.
    _junctions() {
      const W = this.W, { N, E } = W;
      const weight = e => W.elanes[e] * (W.etier[e] === 6 ? 2 : W.etier[e] + 1);
      for (let e = 0; e < E; e++) this.headway[e] = 2 / W.elanes[e];
      for (let n = 0; n < N; n++) {
        const i0 = W.inStart[n], i1 = W.inStart[n + 1], o = W.outStart[n + 1] - W.outStart[n];
        const k = i1 - i0;
        if (k < 2) continue;
        if (k === 2 && o === 2 && W.erev[W.inList[i0]] >= 0 && W.erev[W.inList[i0 + 1]] >= 0) continue; // bend in a road
        // Joining a divided highway is a merge: nobody crosses anybody, so nobody waits for a turn. All that is shared is the road after it.
        let hin = -1, hout = -1, two = false;
        for (let i = i0; i < i1; i++) { const e = W.inList[i]; if (W.etier[e] === 5 && W.erev[e] < 0) { if (hin >= 0) two = true; hin = e; } }
        for (let i = W.outStart[n]; i < W.outStart[n + 1]; i++) { const e = W.outList[i]; if (W.etier[e] === 5 && W.erev[e] < 0) { if (hout >= 0) two = true; hout = e; } }
        if (hin >= 0 && hout >= 0 && !two) {
          let ln = 0; for (let i = i0; i < i1; i++) ln += W.elanes[W.inList[i]];
          for (let i = i0; i < i1; i++) { const e = W.inList[i]; if (e !== hin) this.headway[e] = 2 / Math.min(W.elanes[e], W.elanes[hout] * W.elanes[e] / ln * 1.2); }
          continue;
        }
        let sum = 0; for (let i = i0; i < i1; i++) sum += weight(W.inList[i]);
        for (let i = i0; i < i1; i++) {
          const e = W.inList[i];
          const share = Math.min(1, Math.max(0.12, this.junctionShare * weight(e) / sum)); // calibrated on bench_junction.js: about 0.9 of a road, with the Indian mix of flow at a time
          this.headway[e] = 2 / (W.elanes[e] * share);
        }
      }
    }

    // Routing domains: one per city (its nodes plus nearby countryside) and one for the whole map.
    _graph() {
      const W = this.W, { N, E } = W, C = this.C;
      this.outIdx = new Uint8Array(E);
      for (let n = 0; n < N; n++) for (let i = W.outStart[n]; i < W.outStart[n + 1]; i++) this.outIdx[W.outList[i]] = i - W.outStart[n];
      const domain = nodes => {
        const n = nodes.length, loc = new Int32Array(N).fill(-1);
        for (let i = 0; i < n; i++) loc[nodes[i]] = i;
        const start = new Int32Array(n + 1), from = [], edge = [];
        for (let i = 0; i < n; i++) {
          const g = nodes[i];
          for (let k = W.inStart[g]; k < W.inStart[g + 1]; k++) {
            const e = W.inList[k], u = loc[W.ea[e]];
            if (u >= 0) { from.push(u); edge.push(e); }
          }
          start[i + 1] = from.length;
        }
        return { n, loc, start, from: Int32Array.from(from), edge: Int32Array.from(edge) };
      };
      this.dom = [];
      for (let c = 0; c < C; c++) {
        const city = W.cities[c], nodes = [], R2 = (city.r * 1.25) ** 2;
        for (let n = 0; n < N; n++) {
          if (W.ncity[n] === c || (W.ncity[n] < 0 && (W.nx[n] - city.x) ** 2 + (W.ny[n] - city.y) ** 2 < R2)) nodes.push(n);
        }
        this.dom.push(domain(Int32Array.from(nodes)));
      }
      this.all = domain(Int32Array.from({ length: N }, (_, i) => i));
      this.dist = new Int32Array(N);
      this.bHead = new Int32Array(DIAL);
      this.pNode = new Int32Array(E + N + 1); this.pNext = new Int32Array(E + N + 1);
      this.wt = []; for (let v = 0; v < NV; v++) this.wt.push(new Uint16Array(E));
      this.wCursor = 0;
      this._weights(0, E);
    }

    _weights(a, b) {
      const E = this.W.E;
      for (let k = a; k < b; k++) {
        const e = k % E;
        let t = this.ff[e];
        const q = this.onEdge[e];
        if (q) {
          const full = Math.min(1, this.used[e] / this.room[e]), h = this.head[e];
          const stuck = this.blocked[e] >= 0 && h >= 0 ? this.t - this.cEnter[h] : 0;
          t = Math.max(t * (1 + 3 * full * full), this.obs[e], stuck);
        }
        else if (this.micro[e] && this.crossT[e] > t) t = this.crossT[e]; // jams inside the detailed area count too
        if (this.W.eb[e] >= 0) t += 1.5; // a small cost per link keeps routes off endless side streets
        this.wt[0][e] = Math.min(DIAL - 1, Math.max(1, Math.round(t * 4)));
        for (let v = 1; v < NV; v++) this.wt[v][e] = Math.min(DIAL - 1, Math.max(1, Math.round(t * 4 * (1 + 0.45 * hash(e >> 1, v)))));
      }
    }

    // Reverse Dijkstra (bucket queue) from the source nodes; writes "which out-edge to take" per domain node.
    _dijkstra(d, sources, nSrc, v, out, off) {
      const n = d.n, dist = this.dist, bHead = this.bHead, pNode = this.pNode, pNext = this.pNext;
      const start = d.start, from = d.from, edge = d.edge, w = this.wt[v], closed = this.closed, outIdx = this.outIdx;
      dist.fill(0x7fffffff, 0, n); bHead.fill(-1); out.fill(NONE, off, off + n);
      let np = 0, pending = 0;
      for (let i = 0; i < nSrc; i++) {
        const s = sources[i]; dist[s] = 0; pNode[np] = s; pNext[np] = bHead[0]; bHead[0] = np++; pending++;
      }
      for (let cur = 0; pending > 0; cur++) {
        const b = cur & (DIAL - 1);
        let p;
        while ((p = bHead[b]) >= 0) {
          bHead[b] = pNext[p]; pending--;
          const u = pNode[p];
          if (dist[u] !== cur) continue;
          for (let k = start[u], end = start[u + 1]; k < end; k++) {
            const e = edge[k];
            if (closed[e]) continue;
            const x = from[k], nd = cur + w[e];
            if (nd < dist[x]) {
              dist[x] = nd; out[off + x] = outIdx[e];
              const bb = nd & (DIAL - 1);
              pNode[np] = x; pNext[np] = bHead[bb]; bHead[bb] = np++; pending++;
            }
          }
        }
      }
    }

    _zones() {
      const W = this.W, { N } = W, Z = this.Z, C = this.C;
      // zone -> member nodes, city -> nodes that trips may start from
      const zc = new Int32Array(Z + 1);
      for (let n = 0; n < N; n++) if (W.zoneOf[n] >= 0) zc[W.zoneOf[n] + 1]++;
      for (let z = 0; z < Z; z++) zc[z + 1] += zc[z];
      this.zStart = zc; this.zNodes = new Int32Array(zc[Z]);
      const fill = zc.slice();
      for (let n = 0; n < N; n++) if (W.zoneOf[n] >= 0) this.zNodes[fill[W.zoneOf[n]]++] = n;
      this.cityNodes = []; this.cityZones = [];
      for (let c = 0; c < C; c++) { this.cityNodes.push([]); this.cityZones.push([]); }
      for (let n = 0; n < N; n++) { const z = W.zoneOf[n]; if (z >= 0) this.cityNodes[W.zoneCity[z]].push(n); }
      for (let z = 0; z < Z; z++) if (zc[z + 1] > zc[z]) this.cityZones[W.zoneCity[z]].push(z);
      this.near = new Int16Array(Z * 6);
      for (let z = 0; z < Z; z++) {
        const p = W.zoneNode[z];
        const d2 = q => (W.nx[W.zoneNode[q]] - W.nx[p]) ** 2 + (W.ny[W.zoneNode[q]] - W.ny[p]) ** 2;
        const l = this.cityZones[W.zoneCity[z]].filter(q => q !== z).sort((a, b) => d2(a) - d2(b) || a - b);
        for (let i = 0; i < 6; i++) this.near[z * 6 + i] = l.length ? l[i % l.length] : z;
      }
      this.zoff = new Int32Array(Z);
      let total = 0;
      for (let z = 0; z < Z; z++) { this.zoff[z] = total; total += this.dom[W.zoneCity[z]].n; }
      this.zt = []; this.gt = [];
      for (let v = 0; v < NV; v++) { this.zt.push(new Uint8Array(total).fill(NONE)); this.gt.push(new Uint8Array(C * N).fill(NONE)); }
      this.nTables = NV * (Z + C);
      this.urgent = new Int32Array(this.nTables); this.uHead = 0; this.uLen = 0; this.inUrgent = new Uint8Array(this.nTables);
      this.rrZone = 0; this.rrGate = 0;
      this.srcBuf = new Int32Array(N);
    }

    // Highways carry far less than city streets, so new inter-city trips are limited to what the roads
    // leaving each city can take; without this the gateways fill up and never drain.
    _interLimit() {
      const W = this.W;
      this.interRate = new Float32Array(this.C); this.interTokens = new Float32Array(this.C);
      for (let e = 0; e < W.E; e++) {
        const b = W.eb[e], a = W.ea[e];
        if (W.ncity[a] >= 0 && W.ncity[b] !== W.ncity[a]) this.interRate[W.ncity[a]] += 0.5 * W.elanes[e];
      }
      for (let c = 0; c < this.C; c++) this.interRate[c] *= 0.25;
    }

    // table ids: [0, NV*Z) zone tables, then NV*C gateway tables
    _buildTable(id) {
      const Z = this.Z;
      if (id < NV * Z) {
        const z = id % Z, v = (id / Z) | 0, d = this.dom[this.W.zoneCity[z]], s = d.loc[this.W.zoneNode[z]];
        this.srcBuf[0] = s;
        this._dijkstra(d, this.srcBuf, s >= 0 ? 1 : 0, v, this.zt[v], this.zoff[z]);
      } else {
        const k = id - NV * Z, c = k % this.C, v = (k / this.C) | 0, l = this.cityNodes[c];
        for (let i = 0; i < l.length; i++) this.srcBuf[i] = l[i];
        this._dijkstra(this.all, this.srcBuf, l.length, v, this.gt[v], c * this.W.N);
      }
    }

    *_build() { for (let id = 0; id < this.nTables; id++) { this._buildTable(id); yield id; } }

    build(budgetMs = Infinity) {
      if (this.built) return true;
      const t0 = performance.now();
      do {
        if (this._builder.next().done) { this.built = true; break; }
      } while (performance.now() - t0 < budgetMs);
      this.buildMs += performance.now() - t0;
      return this.built;
    }

    tableBytes() { return (this.zt[0].length + this.gt[0].length) * NV; }
    memoryBytes() {
      let s = 0;
      const seen = new Set();
      const add = a => { if (ArrayBuffer.isView(a) && !seen.has(a.buffer)) { seen.add(a.buffer); s += a.buffer.byteLength; } };
      for (const k in this) { if (k === 'W') continue; const x = this[k]; add(x); if (Array.isArray(x)) x.forEach(add); }
      for (const d of [...this.dom, this.all]) for (const k in d) add(d[k]);
      return s;
    }

    // ---------------- routing decisions ----------------
    _lookup(z, v, node) {
      const c = this.W.zoneCity[z], l = this.dom[c].loc[node];
      let k = NONE;
      if (l >= 0) k = this.zt[v][this.zoff[z] + l];
      if (k === NONE) k = this.gt[v][c * this.W.N + node];
      return k === NONE ? -1 : this.W.outList[this.W.outStart[node] + k];
    }

    // The edge this car takes from this node; -1 = it parks here.
    nextEdge(car, node) {
      const z = this.cDest[car], W = this.W;
      if (W.zoneOf[node] === z && (node === W.zoneNode[z] || hash(car, node) < 0.3)) return -1;
      return this._lookup(z, this.cVar[car], node);
    }

    // Another open way out of a node that still leads to the destination (closest to it as the crow flies).
    _alternative(car, node, avoid, back, needRoom) {
      const W = this.W, z = this.cDest[car], v = this.cVar[car], dn = W.zoneNode[z];
      let best = -1, bd = Infinity, uturn = -1;
      for (let i = W.outStart[node]; i < W.outStart[node + 1]; i++) {
        const f = W.outList[i];
        if (f === avoid || this.closed[f] || this.micro[f]) continue;
        if (needRoom && (this.isFull(f) || this.waitHead[f] >= 0)) continue;
        const m = W.eb[f];
        const on = this._lookup(z, v, m);
        if (m !== dn && (on < 0 || on === W.erev[f])) { if (f === back) uturn = f; continue; }
        if (f === back) { uturn = f; continue; }
        const d = (W.nx[m] - W.nx[dn]) ** 2 + (W.ny[m] - W.ny[dn]) ** 2;
        if (d < bd) { bd = d; best = f; }
      }
      return best >= 0 ? best : uturn;
    }

    // ---------------- wheels and queues ----------------
    _schedule(e, at) {
      if (this.inWheel[e] || this.waitOn[e] >= 0) return;
      let k = Math.ceil(at);
      if (k < this.tick) k = this.tick;
      else if (k > this.tick + WHEEL - 1) k = this.tick + WHEEL - 1;
      const b = k & MASK;
      this.wN[e] = -1;
      if (this.wH[b] < 0) this.wH[b] = e; else this.wN[this.wT[b]] = e;
      this.wT[b] = e; this.inWheel[e] = 1;
    }
    _deadline(e, at) {
      if (this.inDead[e]) return;
      let k = Math.ceil(at);
      if (k <= this.tick) k = this.tick + 1; else if (k > this.tick + WHEEL - 1) k = this.tick + WHEEL - 1;
      const b = k & MASK;
      this.dN[e] = this.dH[b]; this.dH[b] = e; this.inDead[e] = 1;
    }
    _wait(e, f) {
      this.waitOn[e] = f; this.waitNext[e] = -1;
      if (this.waitHead[f] < 0) this.waitHead[f] = e; else this.waitNext[this.waitTail[f]] = e;
      this.waitTail[f] = e;
    }
    _unwait(e) {
      const f = this.waitOn[e];
      if (f < 0) return;
      let p = -1, x = this.waitHead[f];
      while (x !== e) { p = x; x = this.waitNext[x]; }
      if (p < 0) this.waitHead[f] = this.waitNext[e]; else this.waitNext[p] = this.waitNext[e];
      if (this.waitTail[f] === e) this.waitTail[f] = p;
      this.waitOn[e] = -1;
    }
    // A vehicle may enter while any room is left, so a long one can overhang by less than its own size
    // (otherwise buses would starve behind a stream of bikes). A promised place counts as one car.
    isFull(e) { return this.used[e] + this.holes[e] + this.reserved[e] * 10 >= this.room[e]; }

    // room appeared on f: let the longest waiting approach in
    _wake(f) {
      const u = this.waitHead[f];
      if (u < 0 || this.isFull(f)) return;
      this.waitHead[f] = this.waitNext[u]; this.waitOn[u] = -1;
      if (!this.inWheel[u]) { this.resv[u] = f; this.reserved[f]++; this._schedule(u, this.tick); }
    }
    _wakeAll(f) {
      let u;
      while ((u = this.waitHead[f]) >= 0) { this.waitHead[f] = this.waitNext[u]; this.waitOn[u] = -1; this._schedule(u, this.tick); }
    }

    _push(car, e, enter) {
      const exit = enter + Math.max(this.ff[e], this.W.eL[e] / VMAX[this.vtype[car]]);
      this.cEdge[car] = e; this.cEnter[car] = enter; this.cExit[car] = exit; this.cLink[car] = -1; this.cTurn[car] = -1;
      this.cState[car] = QUEUED;
      this.used[e] += UNITS[this.vtype[car]];
      if (this.head[e] < 0) { this.head[e] = car; this.tail[e] = car; this.onEdge[e]++; this._schedule(e, Math.max(exit, this.nextFree[e])); }
      else { this.cLink[this.tail[e]] = car; this.tail[e] = car; this.onEdge[e]++; }
    }
    _pop(e) {
      const car = this.head[e], n = this.cLink[car];
      this.head[e] = n; if (n < 0) this.tail[e] = -1;
      this.onEdge[e]--; this.blocked[e] = -1;
      const u = UNITS[this.vtype[car]];
      this.used[e] -= u;
      if (this.wave > 0) { // the space is felt at the entrance only after the backward wave gets there
        const d = Math.min(WHEEL - 1, Math.max(1, Math.round(this.W.eL[e] / this.wave)));
        this.holes[e] += u;
        this.hq[(this.tick + d) & MASK].push(e * 32 + u);
      } else if (this.waitHead[e] >= 0) this._wake(e);
      return car;
    }
    _freeHoles(b) {
      const q = this.hq[b];
      for (let i = 0; i < q.length; i++) {
        const u = q[i] % 32, e = (q[i] - u) / 32;
        this.holes[e] = Math.max(0, this.holes[e] - u); // setMicro may have cleared them
        if (this.waitHead[e] >= 0) this._wake(e);
      }
      q.length = 0;
    }
    _release(car) {
      this.cState[car] = FREE; this.cEdge[car] = -1;
      this.live[this.cHome[car]]--; this.count--;
      this.freeCars[this.nFree++] = car;
    }

    // ---------------- the events ----------------
    _process(e) {
      const T = this.tick, W = this.W;
      let granted = this.resv[e];
      if (granted >= 0) { this.reserved[granted]--; this.resv[e] = -1; }
      for (;;) {
        const car = this.head[e];
        if (car < 0) break;
        let at = this.cExit[car];
        if (this.nextFree[e] > at) at = this.nextFree[e];
        if (at > T) { this._schedule(e, at); break; }
        const node = W.eb[e];
        let f = this.cTurn[car];
        const stuck = this.blocked[e] < 0 ? 0 : T - this.blocked[e];
        if (f < 0 || this.closed[f]) {
          f = this.nextEdge(car, node);
          if (f < 0 && W.zoneOf[node] === this.cDest[car] &&
              (node === W.zoneNode[this.cDest[car]] || hash(car, node) < 0.3)) { this._leave(e, at, 'arrived'); continue; }
          if (f < 0 || this.closed[f]) {
            const g = this._alternative(car, node, f, W.erev[e], false);
            if (g >= 0) { if (f >= 0) this.stats.closureDiversions++; f = g; }
            else { // nowhere to go: wait, and give up eventually
              if (stuck >= SQUEEZE_AFTER) { this._leave(e, at, 'gaveUp'); continue; }
              if (this.blocked[e] < 0) this.blocked[e] = T;
              this._schedule(e, T + 5); break;
            }
          }
          this.cTurn[car] = f;
        }
        const enter = at > T - 1 ? at : T - 1;
        if (this.micro[f]) {
          if (this.onHandover) {
            // remove first, so the callback may inject or finish this car straight away
            const exit = this.cExit[car], ent = this.cEnter[car];
            this.cState[car] = MICRO; this.cEdge[car] = f; this.inMicro++;
            this._pop(e);
            if (this.onHandover(car, f) === false) { // no room: back to the front of the queue
              this.inMicro--; this.cState[car] = QUEUED; this.cEdge[car] = e; this.cExit[car] = exit; this.cEnter[car] = ent;
              this.cLink[car] = this.head[e]; this.head[e] = car; if (this.tail[e] < 0) this.tail[e] = car;
              this.onEdge[e]++;
              this.used[e] += UNITS[this.vtype[car]];
              if (this.wave > 0) { const q = this.hq[(T + Math.min(WHEEL - 1, Math.max(1, Math.round(W.eL[e] / this.wave)))) & MASK];
                const i = q.lastIndexOf(e * 32 + UNITS[this.vtype[car]]); if (i >= 0) { q.splice(i, 1); this.holes[e] -= UNITS[this.vtype[car]]; } }
              this._schedule(e, T + 1); break;
            }
            this.stats.handovers++; this.stats.moves++;
            this.nextFree[e] = enter + this.headway[e] * UNITS[this.vtype[car]] / 10;
            continue;
          }
        }
        const room = !this.isFull(f) && (this.waitHead[f] < 0 || granted === f);
        if (!room) {
          if (this.blocked[e] < 0) { this.blocked[e] = T; this._deadline(e, T + DETOUR_AFTER); this._wait(e, f); break; }
          if (stuck >= DETOUR_AFTER) {
            const g = this._alternative(car, node, f, W.erev[e], true);
            if (g >= 0 && g !== W.erev[e]) { this.stats.detours++; f = g; }
            else if (stuck >= SQUEEZE_AFTER) this.stats.forced++;
            else { this._deadline(e, this.blocked[e] + SQUEEZE_AFTER); this._wait(e, f); break; }
          } else { this._deadline(e, this.blocked[e] + DETOUR_AFTER); this._wait(e, f); break; }
        }
        if (granted === f) granted = -1;
        this._pop(e);
        this.nextFree[e] = enter + this.headway[e] * UNITS[this.vtype[car]] / 10;
        this.obs[e] += 0.3 * (enter - this.cEnter[car] - this.obs[e]);
        this.stats.moves++; this.stats.metres += W.eL[e];
        if (++this.cHops[car] > 3000) { this.stats.gaveUp++; this._release(car); continue; }
        this._push(car, f, enter);
        // one departure can leave room for several small vehicles: call the next approach too
        if (this.waitHead[f] >= 0) this._wake(f);
      }
      if (granted >= 0) this._wake(granted); // did not use the space we were given
    }

    _leave(e, at, why) {
      const car = this._pop(e), T = this.tick, enter = at > T - 1 ? at : T - 1;
      this.nextFree[e] = enter + this.headway[e] * UNITS[this.vtype[car]] / 10;
      this.obs[e] += 0.3 * (enter - this.cEnter[car] - this.obs[e]);
      this.stats[why]++; this.stats.metres += this.W.eL[e];
      this._release(car);
    }

    // ---------------- trips ----------------
    _spawn(city, initial) {
      if (!this.nFree) return false;
      const W = this.W, nodes = this.cityNodes[city];
      if (W.cities[city].outside) return this._spawnOutside(city, initial);
      if (!nodes.length) return false;
      let e = -1, node = 0;
      for (let tries = 0; tries < 6 && e < 0; tries++) {
        node = nodes[(this.rand() * nodes.length) | 0];
        const a = W.outStart[node], k = W.outStart[node + 1] - a;
        if (!k) continue;
        const f = W.outList[a + ((this.rand() * k) | 0)];
        if (!this.closed[f] && !this.micro[f] && this.waitHead[f] < 0 && this.used[f] + this.holes[f] + this.reserved[f] * 10 < this.room[f] * 0.8) e = f;
      }
      if (e < 0) return false;
      const car = this.freeCars[--this.nFree], oz = W.zoneOf[node], u = this.rand();
      let dz;
      if (u < this.localShare) dz = this.near[oz * 6 + ((this.rand() * 6) | 0)];
      else {
        let c = city;
        if (u >= 1 - this.interShare && this.C > 1 && (initial ? this.rand() < 0.25 : this.interTokens[city] >= 1)) { // another city, bigger ones more often
          if (!initial) this.interTokens[city]--;
          this.stats.interTrips++;
          let total = 0; for (let i = 0; i < this.C; i++) if (i !== city && this.cityZones[i].length) total += W.cities[i].target;
          let x = this.rand() * total;
          for (let i = 0; i < this.C; i++) if (i !== city && this.cityZones[i].length) { c = i; if ((x -= W.cities[i].target) <= 0) break; }
        }
        const zs = this.cityZones[c];
        dz = zs[(this.rand() * zs.length) | 0];
        if (dz === oz) dz = this.near[oz * 6];
      }
      const v = this.rand();
      let t = 0; while (t < this.mixCum.length - 1 && v >= this.mixCum[t]) t++;
      this.vtype[car] = t;
      this.cDest[car] = dz; this.cHome[car] = city; this.cVar[car] = (this.rand() * NV) | 0; this.cHops[car] = 0;
      this.live[city]++; this.count++; this.stats.spawned++;
      // cars already under way at fill() are part of the way along their first road
      const back = initial ? this.rand() * this.ff[e] : this.rand();
      this._push(car, e, this.t - back);
      return true;
    }

    // Traffic from another city enters over its highway at the rate that road brings (W.cities[].flow, vehicles an hour at full load).
    // Most of it is bound for the real city, the rest drives through to the other exits.
    _spawnOutside(city, initial) {
      if (!initial && this.interTokens[city] < 1) return false;
      const W = this.W, C = this.C, nodes = this.cityNodes[city];
      let c = 0;
      if (this.rand() < W.cities[city].through) {
        let sum = 0; for (let i = 0; i < C; i++) if (W.cities[i].outside && i !== city) sum += W.cities[i].flow;
        let x = this.rand() * sum;
        for (let i = 0; i < C; i++) if (W.cities[i].outside && i !== city) { c = i; if ((x -= W.cities[i].flow) <= 0) break; }
      }
      const zs = this.cityZones[c], dz = zs[(this.rand() * zs.length) | 0], cv = (this.rand() * NV) | 0;
      const e = this._lookup(dz, cv, nodes[nodes.length - 1 - ((this.rand() * Math.min(3, nodes.length)) | 0)]);
      if (e < 0 || this.closed[e] || this.micro[e] || this.waitHead[e] >= 0 || this.used[e] + this.holes[e] + this.reserved[e] * 10 >= this.room[e] * 0.8) return false;
      if (!initial) this.interTokens[city]--;
      const car = this.freeCars[--this.nFree], v = this.rand();
      let t = 0; while (t < this.mixCum.length - 1 && v >= this.mixCum[t]) t++;
      this.vtype[car] = t; this.cDest[car] = dz; this.cHome[car] = city; this.cVar[car] = cv; this.cHops[car] = 0;
      this.live[city]++; this.count++; this.stats.spawned++; this.stats.interTrips++;
      this._push(car, e, this.t - (initial ? this.rand() * this.ff[e] : this.rand()));
      return true;
    }

    setTarget(city, n) { this.target[city] = n; }

    // Vehicles already under way keep their type, so the traffic changes over as trips end.
    setMix(mix) {
      let sum = 0;
      for (let t = 0; t < this.mixCum.length; t++) sum += Math.max(0, +mix[t] || 0);
      if (!(sum > 0)) return false;
      for (let t = 0, a = 0; t < this.mixCum.length; t++) this.mixCum[t] = (a += Math.max(0, +mix[t] || 0) / sum);
      return true;
    }

    fill() {
      this.build();
      for (let c = 0; c < this.C; c++) {
        let misses = 0;
        while (this.live[c] < this.target[c] && this.nFree && misses < 200) if (this._spawn(c, true)) misses = 0; else misses++;
      }
    }

    _refresh() {
      const E = this.W.E, n = Math.ceil(E / 60);
      this._weights(this.wCursor, this.wCursor + n);
      this.wCursor = (this.wCursor + n) % E;
      let u = this.urgentPerTick;
      while (u > 0 && this.uLen > 0) {
        const id = this.urgent[this.uHead];
        this.uHead = (this.uHead + 1) % this.nTables; this.uLen--; this.inUrgent[id] = 0;
        this._buildTable(id); this.stats.tablesRebuilt++; u--;
      }
      const nz = NV * this.Z;
      for (let i = 0; i < this.refreshPerTick && nz; i++) {
        this._buildTable(this.rrZone); this.rrZone = (this.rrZone + 1) % nz; this.stats.tablesRebuilt++;
      }
      if (this.refreshPerTick && this.tick % 4 === 0) {
        this._buildTable(nz + this.rrGate); this.rrGate = (this.rrGate + 1) % (NV * this.C); this.stats.tablesRebuilt++;
      }
    }

    _tick() {
      const T = ++this.tick;
      this.t = T;
      const b = T & MASK;
      this._freeHoles(b);
      this._refresh();
      // stuck heads first: take them out of the waiting line and let them try something else
      let e = this.dH[b];
      this.dH[b] = -1;
      while (e >= 0) {
        const nx = this.dN[e];
        this.inDead[e] = 0;
        if (this.blocked[e] >= 0 && this.head[e] >= 0) {
          const age = T - this.blocked[e];
          if (age >= DETOUR_AFTER) { this._unwait(e); this._schedule(e, T); }
          else this._deadline(e, this.blocked[e] + DETOUR_AFTER);
        }
        e = nx;
      }
      while ((e = this.wH[b]) >= 0) {
        this.wH[b] = this.wN[e]; this.inWheel[e] = 0;
        this._process(e);
      }
      // replace parked cars
      for (let c = 0; c < this.C; c++) {
        this.interTokens[c] = Math.min(20, this.interTokens[c] + (this.W.cities[c].outside ? this.W.cities[c].flow / 3600 * this.target[c] / this.W.cities[c].target : this.interRate[c]));
        let want = this.target[c] - this.live[c], misses = 0;
        while (want > 0 && this.nFree && misses < 20) if (this._spawn(c, false)) want--; else misses++;
      }
    }

    step(dt) {
      this.build();
      const end = this.clock = (this.clock || 0) + dt;
      while (this.tick + 1 <= end + 1e-9) this._tick();
      this.t = end;
    }

    // ---------------- queries and control ----------------
    edgeSpeedRatio(e) {
      const h = this.head[e];
      if (h < 0) return 1;
      if (this.micro[e]) return this.crossT[e] > 0 ? Math.min(1, this.ff[e] / this.crossT[e]) : 1;
      let t = this.obs[e];
      if (this.blocked[e] >= 0) t = Math.max(t, this.t - this.cEnter[h]);
      return Math.max(0, Math.min(1, this.ff[e] / t));
    }

    forEachOnEdge(e, fn) {
      const L = this.W.eL[e], lanes = this.W.elanes[e];
      for (let car = this.head[e], ahead = 0; car >= 0; car = this.cLink[car]) {
        const p = (this.t - this.cEnter[car]) / (this.cExit[car] - this.cEnter[car]) * L;
        const u = UNITS[this.vtype[car]];
        fn(car, Math.max(0, Math.min(p, L - Math.floor(ahead / (lanes * u)) * u * 0.75))); // 7.5 m per PCU
        ahead += u;
      }
    }

    // Tables whose tree uses e are exactly those whose next hop at e's tail is e, so only those are rebuilt.
    closeEdge(e, shut = true) {
      shut = !!shut;
      if (!!this.closed[e] === shut) return;
      this.closed[e] = shut ? 1 : 0;
      const W = this.W, a = W.ea[e], k = this.outIdx[e], Z = this.Z, C = this.C;
      const push = id => {
        if (this.inUrgent[id]) return;
        this.urgent[(this.uHead + this.uLen++) % this.nTables] = id; this.inUrgent[id] = 1;
      };
      // gateway tables first: they are few and serve the long trips
      for (let v = 0; v < NV; v++) for (let c = 0; c < C; c++) {
        const near = !shut || this.gt[v][c * W.N + a] === k;
        if (near) push(NV * Z + v * C + c);
      }
      for (let v = 0; v < NV; v++) for (let z = 0; z < Z; z++) {
        const l = this.dom[W.zoneCity[z]].loc[a];
        if (l >= 0 && (!shut || this.zt[v][this.zoff[z] + l] === k)) push(v * Z + z);
      }
      if (shut) this._wakeAll(e); // whoever was queueing for it must rethink
      else this._wake(e);
    }

    setMicro(e, on = true) {
      this.micro[e] = on ? 1 : 0;
      if (this.head[e] < 0) this.used[e] = this.holes[e] = 0; // the detailed engine empties the queue itself
      this._wakeAll(e);
    }

    // The detailed engine gives a car back at the start of an edge.
    inject(car, edge) {
      if (this.cState[car] !== MICRO || this.closed[edge]) return false;
      if (this.isFull(edge) || this.waitHead[edge] >= 0) return false;
      this.inMicro--; this.stats.injected++;
      this._push(car, edge, this.t);
      return true;
    }

    finish(car) {
      if (this.cState[car] !== MICRO) return false;
      this.inMicro--; this.stats.arrived++; this._release(car);
      return true;
    }
  }
  Meso.UNITS = UNITS; Meso.MIX = MIX;
  return Meso;
})();
if (typeof module !== 'undefined') module.exports = Meso;
