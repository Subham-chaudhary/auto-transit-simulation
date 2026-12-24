// Parking and charging: car parks, roadside bays and charging stations run as one managed system.
// Parking.attach(H,{seed}) -> PK. H is the Hybrid (only H.meso is required). Nothing in the engines is edited.
//
// Vehicle accounting. A parked, charging or waiting vehicle keeps its queue-engine id (so its vehicle number lasts)
// but is off the road: it is NOT in meso.count. At all times:
//   meso.cap - meso.nFree === meso.count + PK.off        meso.count === sum(meso.onEdge) + meso.inMicro
// A vehicle looking for a parking space is extra traffic: it stays in meso.count but no longer in meso.live,
// so the queue engine starts a new trip in its place.
//
// Hooks on the queue engine: nextEdge, _leave, _alternative, _process, _push, _spawn, _release, finish, closeEdge, _tick.
// Hooks on the joining layer (when present): put, enter, V.stations; sim.cars, sim.me, sim.addStop, sim.reroute.
// All decisions happen on the queue engine's one-second tick or on road moves, so the step length does not matter.
const Parking = (() => {
  const MODES = ['none', 'live', 'booking'];
  const OFF = 3, NONE = 255, TRIES = 4;
  const PARK = 0, CHARGE = 1;
  const DEFAULTS = {
    mode: 'none',
    parkShare: [0.25, 0, 0, 0.10],      // share with no private space: car, auto, bus, truck
    evShare: [0.15, 0.35, 0, 0.03],     // electric share by type
    stay: [900, 600, 600, 600],         // mean parking time, seconds
    range: 45,                          // km on a full battery (as the detailed engine)
    low: 5,                             // km: always charge below this
    level: 0.8,                         // charge up to this
    fastKW: 150, normalKW: 50, kmPerKWh: 1.5,
    chargersPerVehicle: 0.006,          // of each city's full-load vehicle count
  };

  function attach(H, opts = {}) {
    const M = H.meso, W = M.W, cap = M.cap;
    const cfg = { ...DEFAULTS, ...opts };
    cfg.parkShare = cfg.parkShare.slice(); cfg.evShare = cfg.evShare.slice();
    let rs = (opts.seed || 1) >>> 0;
    const rand = () => {
      let s = rs = (rs + 0x6D2B79F5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    // ---------------- places ----------------
    const F = [];
    const dist = (x, y, f) => Math.hypot(f.x - x, f.y - y);
    const nearestZone = n => {
      if (W.zoneOf[n] >= 0) return W.zoneOf[n];
      let b = 0, m = Infinity;
      for (let z = 0; z < M.Z; z++) {
        const q = W.zoneNode[z], d = (W.nx[q] - W.nx[n]) ** 2 + (W.ny[q] - W.ny[n]) ** 2;
        if (d < m) { m = d; b = z; }
      }
      return b;
    };
    function facility(kind, name, node, x, y, city, bays, fast, normal) {
      const f = { id: F.length, kind, name, node, x, y, city, zone: nearestZone(node), open: true,
        bays, occupied: 0, held: 0,
        fast, normal, brokenFast: 0, brokenNormal: 0, busyFast: 0, busyNormal: 0,
        queue: [], coming: 0, comingSec: 0, booked: new Set(), users: new Map(),
        price: 20 + 5 * ((rand() * 7) | 0), energyPrice: 12 + ((rand() * 10) | 0),
        fastKW: 0, normalKW: 0, seenFree: bays, seenPlugs: fast + normal, seenQueue: 0,
        table: null, epoch: -1, dom: null };
      F.push(f);
      return f;
    }
    const placeAt = new Map();
    for (const p of W.places) if (p.kind === 'charge' || p.kind === 'parking' || p.kind === 'mall') placeAt.set(p.node + ':' + p.city, p);
    const street = n => {
      for (let i = W.outStart[n]; i < W.outStart[n + 1]; i++) if (W.ename[W.outList[i]] >= 0) return W.names[W.ename[W.outList[i]]];
      return null;
    };
    const used = new Set();
    for (const l of W.lots) {
      const key = l.node + ':' + l.city, p = used.has(key) ? null : placeAt.get(key);
      used.add(key);
      const nm = p ? p.name : W.cities[l.city].name + ' ' + (street(l.node) || 'street') + ' car park';
      if (p && p.kind === 'charge') facility('charging', nm, l.node, l.x, l.y, l.city, Math.floor(l.cap / 4), 4, 6);
      else facility('car park', nm, l.node, l.x, l.y, l.city, l.cap, 0, p && p.kind === 'mall' ? 4 : 0);
    }
    // charging places that have no lot, then parking and chargers near busy places
    for (const p of W.places) {
      const x = W.nx[p.node], y = W.ny[p.node], near = F.find(f => f.city === p.city && dist(x, y, f) < 200);
      if (p.kind === 'charge') { if (!F.some(f => f.node === p.node && f.fast)) facility('charging', p.name, p.node, x, y, p.city, 8, 4, 6); }
      else if (p.kind === 'mall' || p.kind === 'station' || p.kind === 'office' || p.kind === 'hospital') {
        const chargers = p.kind === 'office' ? 2 : 4;
        if (!near) facility('car park', p.name + ' parking', p.node, x, y, p.city, 40 + ((rand() * 50) | 0), p.kind === 'station' ? 2 : 0, chargers);
        else if (!near.fast && !near.normal) near.normal = chargers;
      } else if ((p.kind === 'market' || p.kind === 'food') && !near) facility('roadside', p.name + ' roadside bays', p.node, x, y, p.city, 12 + ((rand() * 20) | 0), 0, 0);
    }
    { // highway charging, one every 5 km or so
      const spots = [];
      let k = 0;
      for (let e = 0; e < W.E; e++) {
        const n = W.ea[e];
        if ((W.etier[e] !== 4 && W.etier[e] !== 5) || W.ncity[n] >= 0 || W.nz[n] !== 0) continue;
        if (spots.some(f => dist(W.nx[n], W.ny[n], f) < 5000)) continue;
        spots.push(facility('charging', 'Highway charging ' + (++k), n, W.nx[n], W.ny[n], -1, 10, 6, 2));
      }
    }
    // big cities need more chargers than the named places give: top each city up by its size
    for (const c of W.cities) {
      const at = F.filter(f => f.city === c.id && (f.fast || f.normal));
      let short = Math.round(c.target * cfg.chargersPerVehicle) - at.reduce((n, f) => n + f.fast + f.normal, 0);
      for (let i = 0; short > 0 && at.length; i++, short--) if (i % 5 < 2) at[i % at.length].fast++; else at[i % at.length].normal++;
    }
    for (const f of F) { f.fastKW = cfg.fastKW; f.normalKW = cfg.normalKW; f.seenPlugs = f.fast + f.normal; }
    const lists = [W.cities.map((c, i) => F.filter(f => f.bays && (f.city === i))), W.cities.map((c, i) => F.filter(f => (f.fast || f.normal) && (f.city === i || f.city < 0)))];
    const allCharge = F.filter(f => f.fast || f.normal);

    // ---------------- per vehicle ----------------
    const tgt = new Int16Array(cap).fill(-1), res = new Uint8Array(cap), need = new Uint8Array(cap), excl = new Uint8Array(cap);
    const back = new Uint8Array(cap);              // 1 = drives on to its own destination afterwards
    const orig = new Int16Array(cap), tries = new Uint8Array(cap), tried = new Int16Array(cap * TRIES).fill(-1);
    const t0 = new Float32Array(cap), at = new Int16Array(cap).fill(-1), atSince = new Uint32Array(cap), life = new Uint32Array(cap);
    const ev = new Uint8Array(cap), evR = new Float32Array(cap), bat = new Float32Array(cap);
    const exempt = new Uint8Array(cap), plug = new Uint8Array(cap); // plug: 1 fast, 2 normal
    const bookings = new Map(), orders = new Map(), searching = new Set();
    const wheel = new Map(), pending = [];
    let epoch = 0, userPlan = null;

    const blank = () => ({ seekers: 0, parked: 0, firstFull: 0, searchSeconds: 0, searchMetres: 0, gaveUp: 0, noSpace: 0,
      chargeSeekers: 0, chargeStarted: 0, chargeFirstFull: 0, chargeWaitSeconds: 0, chargeMetres: 0, chargeDone: 0,
      ranFlat: 0, booked: 0, expired: 0, cancelled: 0 });

    const PK = { cfg, facilities: F, off: 0, stats: blank() };

    const later = (tick, fn) => { let l = wheel.get(tick); if (!l) wheel.set(tick, l = []); l.push(fn); };
    const cls = m => (H.classOf ? H.classOf(m) : null);
    const service = m => { const c = cls(m); return c === 'taxi' || c === 'bus' || c === 'metro'; };

    function initCar(m, initial) {
      const v = M.vtype[m];
      tgt[m] = -1; at[m] = -1; excl[m] = 0; back[m] = 0; tries[m] = 0; exempt[m] = 0; plug[m] = 0; life[m]++;
      need[m] = rand() < cfg.parkShare[v] ? 1 : 0;
      evR[m] = rand(); ev[m] = evR[m] < cfg.evShare[v] ? 1 : 0;
      const u = rand();
      bat[m] = cfg.range * (1 - 0.92 * u * u);
    }
    for (let m = 0; m < cap; m++) if (M.cState[m]) initCar(m);

    // ---------------- availability ----------------
    const plugs = f => f.fast + f.normal - f.brokenFast - f.brokenNormal;
    const freePlugs = f => plugs(f) - f.busyFast - f.busyNormal;
    const freeBays = f => Math.max(0, f.bays - f.occupied - f.held);
    const perSec = kw => kw * cfg.kmPerKWh / 3600; // km of range per second
    const chargeSeconds = (f, fromKm, level) => Math.max(60, (level * cfg.range - fromKm) / perSec(f.fast ? f.fastKW : f.normalKW));
    const typicalWait = (f, ahead) => {
      const n = plugs(f);
      return n <= 0 ? 1e6 : ahead < 0 ? 0 : (ahead + 1) * chargeSeconds(f, cfg.low, cfg.level) / n;
    };
    // wait a vehicle can expect, given what the mode lets it know
    function expectedWait(f, r, mode) {
      if (mode === 'none') return 0;
      if (r === PARK) {
        const free = mode === 'live' ? f.seenFree : freeBays(f);
        return free > 0 ? 0 : cfg.stay[0] / Math.max(1, f.bays);
      }
      if (mode === 'live') return typicalWait(f, f.seenPlugs > 0 ? -1 : f.seenQueue);
      const ahead = f.queue.length + f.coming - freePlugs(f);
      return typicalWait(f, ahead);
    }
    const driveS = d => d * 1.3 / 7;

    // Best place for vehicle m standing at (x,y) wanting to end up at (dx,dy). Returns the facility or null.
    function choose(m, r, x, y, dx, dy, city, skip) {
      const mode = cfg.mode;
      let best = null, bs = Infinity;
      const list = city >= 0 ? lists[r][city] : allCharge;
      for (const f of list) {
        if (!f.open) continue;
        let s = driveS(dist(x, y, f));
        if (r === PARK) s += dist(dx, dy, f) / 1.3;                 // walk
        else s += driveS(dist(dx, dy, f)) * 0.7;                    // on the way
        if (s >= bs) continue;
        if (skip && skip(f.id)) continue;
        if (r === CHARGE) {
          if (dist(x, y, f) * 1.2 > bat[m] * 1000 + 500) s += 5000;
          if (plugs(f) <= 0) continue;
        }
        if (mode !== 'none') {
          const w = expectedWait(f, r, mode);
          if (r === PARK) { if (w > 0 || dist(dx, dy, f) > 2500) continue; s += f.price * 2; }
          else s += w + chargeSeconds(f, bat[m], cfg.level) * 0.5 + f.energyPrice * 8;
        }
        if (s < bs) { bs = s; best = f; }
      }
      return best;
    }

    // ---------------- bookings ----------------
    function cancel(m, why) {
      const b = bookings.get(m);
      if (!b) return false;
      bookings.delete(m);
      const f = F[b.fac];
      if (b.res === PARK) f.held--; else { f.coming--; f.comingSec -= b.sec; f.booked.delete(b); }
      if (why) PK.stats[why]++;
      return true;
    }
    function book(m, f, r, etaS) {
      cancel(m);
      if (!f.open) return null;
      if (r === PARK && freeBays(f) <= 0) return null;
      if (r === CHARGE && plugs(f) <= 0) return null;
      const b = { fac: f.id, res: r, eta: M.tick + Math.ceil(etaS), until: M.tick + Math.ceil(etaS * 1.5) + 300,
        sec: r === CHARGE ? chargeSeconds(f, bat[m], cfg.level) : 0 };
      if (r === PARK) f.held++; else { f.coming++; f.comingSec += b.sec; f.booked.add(b); }
      bookings.set(m, b);
      PK.stats.booked++;
      later(b.until, () => { if (bookings.get(m) === b) cancel(m, 'expired'); });
      return b;
    }

    // ---------------- routing to a facility ----------------
    function table(f) {
      if (f.epoch !== epoch) {
        const c = f.city >= 0 && M.dom[f.city].loc[f.node] >= 0 ? M.dom[f.city] : M.all;
        f.dom = c;
        if (!f.table) f.table = new Uint8Array(c.n);
        M.srcBuf[0] = c.loc[f.node];
        M._dijkstra(c, M.srcBuf, 1, 0, f.table, 0);
        f.epoch = epoch;
      }
      return f.table;
    }
    function hop(m, f, node) {
      if (node === f.node) return -1;
      const t = table(f), l = f.dom.loc[node];
      if (l >= 0 && t[l] !== NONE) return W.outList[W.outStart[node] + t[l]];
      return M._lookup(f.zone, M.cVar[m], node);
    }
    function retarget(m, f, r) {
      tgt[m] = f.id; res[m] = r; M.cDest[m] = f.zone; M.cTurn[m] = -1;
      if (r === PARK) searching.add(m);
      if (cfg.mode === 'booking') {
        const e = M.cEdge[m], n = e >= 0 ? W.eb[e] : f.node;
        book(m, f, r, driveS(dist(W.nx[n], W.ny[n], f)));
      }
    }
    const cityNear = n => {
      if (W.ncity[n] >= 0) return W.ncity[n];
      for (const c of W.cities) if ((W.nx[n] - c.x) ** 2 + (W.ny[n] - c.y) ** 2 < (c.r * 1.25) ** 2) return c.id;
      return -1;
    };

    function startSearch(m, node) {
      need[m] = 0;
      if (service(m) || exempt[m] || M.nFree < cap * 0.02) return;
      const city = cityNear(node);
      if (city < 0) return;
      const x = W.nx[node], y = W.ny[node];
      PK.stats.seekers++;
      const f = choose(m, PARK, x, y, x, y, city);
      if (!f) { PK.stats.noSpace++; return; }   // knows there is nothing: does not hunt
      orig[m] = M.cDest[m]; t0[m] = M.tick; tries[m] = 0; back[m] = 0;
      excl[m] = 1; M.live[M.cHome[m]]--;
      tgt[m] = f.id; res[m] = PARK; M.cDest[m] = f.zone; searching.add(m);
      if (cfg.mode === 'booking') book(m, f, PARK, driveS(dist(x, y, f)));
    }

    function needCharge(m, e) {
      const n = W.eb[e], dn = W.zoneNode[M.cDest[m]];
      const rest = Math.hypot(W.nx[dn] - W.nx[n], W.ny[dn] - W.ny[n]) * 1.3 / 1000;
      if (bat[m] >= Math.max(cfg.low, Math.min(rest + 3, cfg.range * 0.5))) return false;
      if (exempt[m] || service(m)) return false;
      const x = W.nx[n], y = W.ny[n];
      const f = choose(m, CHARGE, x, y, W.nx[dn], W.ny[dn], cityNear(n));
      if (!f) return false;
      PK.stats.chargeSeekers++;
      orig[m] = M.cDest[m]; tries[m] = 0; back[m] = 1; t0[m] = M.tick;
      retarget(m, f, CHARGE);
      return true;
    }

    // ---------------- off the road and back ----------------
    function goOff(m) {
      M.count--; if (!excl[m]) M.live[M.cHome[m]]--;
      M.cState[m] = OFF; PK.off++; searching.delete(m);
    }
    function goOn(m) {
      M.count++; if (!excl[m]) M.live[M.cHome[m]]++;
      PK.off--;
    }
    // end the life of a vehicle that is off the road
    function retire(m) {
      cancel(m); orders.delete(m); searching.delete(m);
      PK.off--; M.cState[m] = 0; M.cEdge[m] = -1; M.freeCars[M.nFree++] = m;
      tgt[m] = -1; at[m] = -1; excl[m] = 0; life[m]++;
    }
    // try to put an off-road vehicle back on a road out of node; false = no room yet
    function restart(m, node) {
      let e;
      if (tgt[m] >= 0) {
        const f = F[tgt[m]];
        if (f.node === node) { arrive(m); return true; }
        e = hop(m, f, node);
      } else e = M.nextEdge(m, node);
      if (tgt[m] >= 0 && F[tgt[m]].node === node) { arrive(m); return true; }
      if (e < 0 || M.closed[e]) e = M._alternative(m, node, e, -1, true);
      if (e < 0) {
        if (tgt[m] < 0 && W.zoneOf[node] === M.cDest[m]) { M.stats.arrived++; retire(m); return true; }
        return false;
      }
      if (M.micro[e]) {
        if (!M.onHandover) return false;
        goOn(m); M.cState[m] = 2; M.cEdge[m] = e; M.inMicro++;
        if (M.onHandover(m, e) === false) { M.inMicro--; goOff(m); return false; }
      } else {
        if (M.onEdge[e] + M.reserved[e] >= M.store[e] || M.waitHead[e] >= 0) return false;
        goOn(m); M._push(m, e, M.tick);
      }
      if (tgt[m] >= 0 && res[m] === PARK) searching.add(m);
      return true;
    }
    const sendOut = (m, node) => { if (!restart(m, node)) pending.push([m, node, life[m]]); };

    function resume(m) {
      const f = F[at[m]], node = f.node;
      at[m] = -1; tgt[m] = -1; M.cDest[m] = orig[m]; M.cTurn[m] = -1; need[m] = 0; orders.delete(m);
      sendOut(m, node);
    }

    function occupy(m, f) {
      f.occupied++; at[m] = f.id; atSince[m] = M.tick; f.users.set(m, PARK);
      const s = PK.stats;
      s.parked++; s.searchSeconds += M.tick - t0[m];
      const o = orders.get(m);
      const secs = o && o.minutes ? o.minutes * 60 : Math.max(120, -Math.log(1 - rand()) * cfg.stay[M.vtype[m]]);
      const stamp = life[m], since = atSince[m];
      later(M.tick + Math.ceil(secs), () => { if (life[m] === stamp && atSince[m] === since && at[m] === f.id) leavePark(m); });
    }
    function leavePark(m) {
      const f = F[at[m]];
      f.occupied--; f.users.delete(m);
      if (back[m]) resume(m); else retire(m);
    }

    function startCharge(m, f) {
      const fast = f.fast - f.brokenFast - f.busyFast > 0;
      if (fast) f.busyFast++; else f.busyNormal++;
      plug[m] = fast ? 1 : 2; f.users.set(m, CHARGE); atSince[m] = M.tick;
      PK.stats.chargeStarted++; PK.stats.chargeWaitSeconds += M.tick - t0[m];
      const o = orders.get(m), level = o && o.level || cfg.level, rate = perSec(fast ? f.fastKW : f.normalKW);
      let secs = Math.max(30, (level * cfg.range - bat[m]) / rate);
      if (o && o.minutes) secs = Math.min(secs, o.minutes * 60);
      const stamp = life[m], since = atSince[m];
      later(M.tick + Math.ceil(secs), () => {
        if (life[m] !== stamp || atSince[m] !== since || at[m] !== f.id || !plug[m]) return;
        bat[m] = Math.min(cfg.range * level, Math.max(bat[m], bat[m] + secs * rate));
        unplug(m, f); PK.stats.chargeDone++; resume(m); feed(f);
      });
    }
    function unplug(m, f) {
      if (plug[m] === 1) f.busyFast--; else f.busyNormal--;
      plug[m] = 0; f.users.delete(m); atSince[m] = 0;
    }
    function feed(f) { while (f.queue.length && f.open && freePlugs(f) > 0) startCharge(f.queue.shift(), f); }

    // the vehicle is off the road at the entrance of its target
    function arrive(m) {
      const f = F[tgt[m]], r = res[m], b = bookings.get(m), mine = b && b.fac === f.id && b.res === r;
      searching.delete(m);
      if (mine) cancel(m);
      if (r === PARK) {
        if (f.open && (mine ? f.occupied < f.bays : freeBays(f) > 0)) { tgt[m] = -1; excl[m] = 0; occupy(m, f); return; }
      } else if (f.open && plugs(f) > 0) {
        let due = 0;
        if (!mine && f.coming) for (const x of f.booked) if (x.eta <= M.tick + 120) due++;
        const now = freePlugs(f) > due && (mine || !f.queue.length);
        const forced = tries[m] >= TRIES;
        if (now || mine || forced || f.queue.length < 2 * plugs(f)) {
          tgt[m] = -1; at[m] = f.id;
          if (now) startCharge(m, f);
          else {
            if (!tries[m]) PK.stats.chargeFirstFull++;
            if (mine) f.queue.unshift(m); else f.queue.push(m);
            if (freePlugs(f) > 0) feed(f);
          }
          return;
        }
      }
      // full or shut: drive on to another
      if (!tries[m]) { if (r === PARK) PK.stats.firstFull++; else PK.stats.chargeFirstFull++; }
      if (tries[m] < TRIES) tried[m * TRIES + tries[m]] = f.id;
      tries[m]++;
      const skip = id => { for (let i = 0; i < Math.min(tries[m], TRIES); i++) if (tried[m * TRIES + i] === id) return true; return false; };
      const dn = r === CHARGE ? W.zoneNode[orig[m]] : f.node;
      const g = tries[m] <= TRIES ? choose(m, r, f.x, f.y, W.nx[dn], W.ny[dn], r === PARK ? f.city : cityNear(f.node), skip) : null;
      if (g) { retarget(m, g, r); sendOut(m, f.node); return; }
      if (r === PARK) { PK.stats.gaveUp++; retire(m); return; }
      if (f.open && plugs(f) > 0) { tries[m] = TRIES; tgt[m] = -1; at[m] = f.id; f.queue.push(m); feed(f); return; }
      const h = choose(m, r, f.x, f.y, W.nx[dn], W.ny[dn], -1, id => id === f.id);
      if (h) { retarget(m, h, r); sendOut(m, f.node); } else { tgt[m] = -1; M.cDest[m] = orig[m]; sendOut(m, f.node); }
    }

    // ---------------- hooks ----------------
    const wrap = (obj, name, make) => { const old = obj[name]; obj[name] = make(old.bind(obj)); };

    wrap(M, 'nextEdge', next => (m, node) => {
      let t = tgt[m];
      if (t < 0) {
        const r = next(m, node), z = M.cDest[m];
        if (r >= 0 || !need[m] || W.zoneOf[node] !== z) return r;
        // the same test the queue engine uses to decide the trip ends here
        let h = Math.imul(m + 1, 73856093) ^ Math.imul(node + 7, 19349663);
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        if (node !== W.zoneNode[z] && ((h ^ (h >>> 16)) >>> 0) / 4294967296 >= 0.3) return r;
        startSearch(m, node);
        t = tgt[m];
        if (t < 0) return r;
      }
      return hop(m, F[t], node);
    });
    wrap(M, '_alternative', alt => (m, node, avoid, bk, room) => (tgt[m] >= 0 && F[tgt[m]].node === node ? -1 : alt(m, node, avoid, bk, room)));
    wrap(M, '_leave', leave => (e, when, why) => {
      const m = M.head[e];
      if (why !== 'arrived' || tgt[m] < 0) return leave(e, when, why);
      M._pop(e);
      const enter = when > M.tick - 1 ? when : M.tick - 1;
      M.nextFree[e] = enter + M.headway[e];
      M.obs[e] += 0.3 * (enter - M.cEnter[m] - M.obs[e]);
      M.stats.metres += W.eL[e];
      goOff(m); arrive(m);
    });
    { // cars heading for a place turn in at its entrance
      const process = M._process;
      M._process = function (e) {
        process.call(this, e);
        for (;;) {
          const m = this.head[e];
          if (m < 0 || tgt[m] < 0 || F[tgt[m]].node !== W.eb[e]) return;
          const when = Math.max(this.cExit[m], this.nextFree[e]);
          if (when > this.tick) return;
          this._leave(e, when, 'arrived');
          process.call(this, e);
        }
      };
    }
    wrap(M, '_push', push => (m, e, enter) => {
      push(m, e, enter);
      const t = tgt[m];
      if (t >= 0) { if (res[m] === PARK) PK.stats.searchMetres += W.eL[e]; else PK.stats.chargeMetres += W.eL[e]; }
      if (ev[m]) {
        bat[m] -= W.eL[e] / 1000;
        if (bat[m] <= 0) { PK.stats.ranFlat++; bat[m] = cfg.range * 0.25; } // counted, then given a top-up at the roadside
        else if (t < 0 && bat[m] < cfg.range * 0.5 && (M.cHops[m] & 3) === 0 && !M.micro[e]) needCharge(m, e);
      }
    });
    wrap(M, '_spawn', spawn => (city, initial) => {
      const m = M.nFree ? M.freeCars[M.nFree - 1] : -1;
      if (m < 0) return spawn(city, initial);
      // clear the old vehicle first: the new one's first road move must not see its state
      tgt[m] = -1; ev[m] = 0; need[m] = 0;
      const ok = spawn(city, initial);
      if (ok) { initCar(m); if (ev[m]) bat[m] -= W.eL[M.cEdge[m]] / 1000; }
      return ok;
    });
    wrap(M, '_release', release => m => {
      cancel(m); orders.delete(m); searching.delete(m);
      if (excl[m]) M.live[M.cHome[m]]++;
      tgt[m] = -1; at[m] = -1; excl[m] = 0; need[m] = 0; life[m]++;
      release(m);
    });
    wrap(M, 'finish', finish => m => {
      if (tgt[m] < 0 || M.cState[m] !== 2) return finish(m);
      M.inMicro--; goOff(m); arrive(m);
      return true;
    });
    wrap(M, 'closeEdge', close => (e, shut) => { close(e, shut); epoch++; });

    if (H.put) {
      let entering = false;
      wrap(H, 'enter', enter => (m, k) => { entering = true; try { return enter(m, k); } finally { entering = false; } });
      wrap(H, 'put', put => (m, k, lane, s, v) => {
        const c = put(m, k, lane, s, v);
        // a road the vehicle was already queueing on has been paid for
        c.pkd = entering && M.cEdge[m] !== k ? 0 : W.eL[k] - s;
        c.bat = ev[m] ? bat[m] / cfg.range : 1;
        return c;
      });
    }
    if (H.V) H.V.stations = allCharge.map(f => ({ node: f.node, name: f.name, kind: 'charge', city: f.city, get bays() { return f.open ? Math.max(1, plugs(f)) : 1; } }));

    function drainDetailed() {
      const s = H.sim;
      if (!s) return;
      for (const c of s.cars) {
        const m = c.m;
        if (!(m >= 0)) continue;
        const d = c.dist - (c.pkd || 0);
        if (d <= 0) continue;
        c.pkd = c.dist;
        if (!ev[m]) continue;
        bat[m] -= d / 1000; c.bat = Math.max(0, bat[m] / cfg.range);
        if (bat[m] <= 0) { PK.stats.ranFlat++; bat[m] = cfg.range * 0.25; }
        else if (tgt[m] < 0 && bat[m] < cfg.range * 0.5 && needCharge(m, c.e) && s.reroute) s.reroute(c);
      }
    }

    // the user's own car lives only in the detailed engine
    function userTick() {
      const p = userPlan;
      if (!p) return;
      const s = H.sim, c = s && s.me, f = F[p.fac];
      if (c !== p.car) { endUser(); return; }
      if (!p.here) {
        if (c.parked && c.stops[0] === f.node) {
          const full = p.res === PARK ? (p.held ? f.occupied >= f.bays : freeBays(f) <= 0) : freePlugs(f) <= 0;
          if (p.held) { f.held--; p.held = false; }
          if (full || !f.open) { p.waiting = true; return; }
          p.here = true; p.waiting = false; p.since = M.tick;
          if (p.res === PARK) f.occupied++; else { p.fast = f.fast - f.brokenFast - f.busyFast > 0; if (p.fast) f.busyFast++; else f.busyNormal++; }
        } else if (!c.stops.includes(f.node)) endUser();
        return;
      }
      let done = p.minutes && M.tick - p.since >= p.minutes * 60;
      if (p.res === CHARGE) {
        c.bat = Math.min(1, c.bat + perSec(p.fast ? f.fastKW : f.normalKW) / cfg.range);
        if (c.bat >= p.level) done = true;
      }
      if (done) { c.stay = 0.001; endUser(); }
    }
    function endUser() {
      const p = userPlan;
      if (!p) return;
      const f = F[p.fac];
      if (p.held) f.held--;
      if (p.here) { if (p.res === PARK) f.occupied--; else if (p.fast) f.busyFast--; else f.busyNormal--; }
      userPlan = null;
    }

    wrap(M, '_tick', tick => () => {
      tick();
      const T = M.tick;
      for (let i = 0, n = pending.length; i < n; i++) {
        const p = pending.shift();
        if (life[p[0]] === p[2] && M.cState[p[0]] === OFF && !restart(p[0], p[1])) pending.push(p);
      }
      const due = wheel.get(T);
      if (due) { wheel.delete(T); for (const fn of due) fn(); }
      drainDetailed();
      userTick();
      if (T % 10 === 0) { // towers broadcast
        for (const f of F) { f.seenFree = freeBays(f); f.seenPlugs = freePlugs(f); f.seenQueue = f.queue.length; }
        if (cfg.mode === 'live') for (const m of searching) {
          const f = F[tgt[m]];
          if (f.seenFree > 0 && f.open) continue;
          const e = M.cEdge[m], n = W.eb[e], g = choose(m, PARK, W.nx[n], W.ny[n], f.x, f.y, f.city);
          if (g) retarget(m, g, PARK);
        }
      }
    });

    // ---------------- for the user's car and a watched vehicle ----------------
    const carOf = ref => (typeof ref === 'number' ? { m: ref, c: null } : ref);
    const isUser = ref => !!(ref.c && H.sim && ref.c === H.sim.me);
    function where(ref) {
      if (ref.c) {
        const c = ref.c, last = c.m >= 0 ? W.zoneNode[tgt[c.m] >= 0 ? orig[c.m] : M.cDest[c.m]] : c.stops[c.stops.length - 1];
        return { x: c.x, y: c.y, dx: W.nx[last], dy: W.ny[last] };
      }
      const m = ref.m;
      const n = at[m] >= 0 ? F[at[m]].node : W.eb[M.cEdge[m]], z = tgt[m] >= 0 || at[m] >= 0 ? orig[m] : M.cDest[m];
      const dn = W.zoneNode[z];
      return { x: W.nx[n], y: W.ny[n], dx: W.nx[dn], dy: W.ny[dn] };
    }
    // options(ref,{charge,near:'car'|'destination',n}) best places, with what the driver would want to know
    PK.options = (ref, o = {}) => {
      ref = carOf(ref);
      const p = where(ref), r = o.charge ? CHARGE : PARK, near = o.near === 'destination' ? [p.dx, p.dy] : [p.x, p.y];
      const km = ref.c ? (ref.c.bat * cfg.range) : bat[ref.m];
      return F.filter(f => f.open && (r === PARK ? f.bays : plugs(f) > 0))
        .map(f => {
          const extra = Math.max(0, dist(p.x, p.y, f) + dist(p.dx, p.dy, f) - Math.hypot(p.dx - p.x, p.dy - p.y));
          const ahead = f.queue.length + f.coming - freePlugs(f);
          return { id: f.id, name: f.name, kind: f.kind, x: f.x, y: f.y, distance: dist(near[0], near[1], f),
            detourSeconds: Math.round(driveS(extra)),
            free: r === PARK ? freeBays(f) : Math.max(0, freePlugs(f) - f.coming),
            expectedWait: Math.round(r === PARK ? (freeBays(f) ? 0 : cfg.stay[0] / f.bays) : typicalWait(f, ahead)),
            price: r === PARK ? f.price : f.energyPrice,
            fast: r === CHARGE && f.fast - f.brokenFast > 0,
            reachable: r === PARK || dist(p.x, p.y, f) * 1.2 <= km * 1000 };
        })
        .sort((a, b) => (b.reachable - a.reachable) || (a.distance / 5 + a.detourSeconds + a.expectedWait + a.price) - (b.distance / 5 + b.detourSeconds + b.expectedWait + b.price))
        .slice(0, o.n || 5);
    };
    PK.book = (ref, id, o = {}) => {
      ref = carOf(ref);
      const f = F[id], r = o.charge ? CHARGE : PARK, p = where(ref), eta = driveS(Math.hypot(f.x - p.x, f.y - p.y));
      if (isUser(ref)) {
        if (!f.open || (r === PARK ? freeBays(f) <= 0 : plugs(f) <= 0)) return false;
        endUser();
        userPlan = { car: ref.c, fac: id, res: r, held: r === PARK, level: cfg.level, minutes: 0 };
        if (r === PARK) f.held++;
        return true;
      }
      return !!book(ref.c ? ref.c.m : ref.m, f, r, eta);
    };
    PK.cancel = ref => {
      ref = carOf(ref);
      if (isUser(ref)) {
        if (!userPlan) return false;
        const node = F[userPlan.fac].node, c = ref.c;
        endUser();
        if (c.parked && c.stops[0] === node) c.stay = 0.001;
        else if (c.stops.length > 1 && c.stops.includes(node)) { c.stops.splice(c.stops.indexOf(node), 1); H.sim.reroute(c); }
        return true;
      }
      const m = ref.c ? ref.c.m : ref.m;
      orders.delete(m);
      return cancel(m, 'cancelled');
    };
    // driveTo(ref,id,{charge,minutes,level}) go there, stay or charge, then carry on
    PK.driveTo = (ref, id, o = {}) => {
      ref = carOf(ref);
      const f = F[id], r = o.charge ? CHARGE : PARK;
      if (!f.open || (r === CHARGE && plugs(f) <= 0)) return false;
      if (isUser(ref)) {
        const c = ref.c, had = userPlan && userPlan.fac === id && userPlan.res === r && userPlan.held;
        if (!had) endUser();
        if (!H.sim.addStop(c, f.node)) return false;
        c.stay = 1e9;
        userPlan = { car: c, fac: id, res: r, held: !!had, level: o.level || cfg.level, minutes: o.minutes || (r === PARK ? 10 : 0) };
        return true;
      }
      const m = ref.c ? ref.c.m : ref.m;
      if (!(m >= 0) || (M.cState[m] !== 1 && M.cState[m] !== 2)) return false;
      if (tgt[m] < 0) { orig[m] = M.cDest[m]; t0[m] = M.tick; }
      if (excl[m]) { excl[m] = 0; M.live[M.cHome[m]]++; }
      orders.set(m, { minutes: o.minutes || 0, level: o.level || 0 });
      back[m] = 1; need[m] = 0; tries[m] = 0; searching.delete(m);
      const had = bookings.get(m), keep = had && had.fac === id && had.res === r;
      if (!keep) cancel(m);
      tgt[m] = id; res[m] = r; M.cDest[m] = f.zone; M.cTurn[m] = -1;
      if (!keep && cfg.mode === 'booking') { const p = where(ref); book(m, f, r, driveS(Math.hypot(f.x - p.x, f.y - p.y))); }
      if (ref.c) H.sim.reroute(ref.c);
      return true;
    };
    PK.leave = ref => {
      ref = carOf(ref);
      if (isUser(ref)) {
        if (!userPlan || !(userPlan.here || userPlan.waiting)) return false;
        ref.c.stay = 0.001; endUser();
        return true;
      }
      const m = ref.m;
      if (at[m] < 0) return false;
      const f = F[at[m]];
      back[m] = 1;
      if (f.users.get(m) === PARK) leavePark(m);
      else {
        if (plug[m]) unplug(m, f); else { const i = f.queue.indexOf(m); if (i >= 0) f.queue.splice(i, 1); }
        resume(m); feed(f);
      }
      return true;
    };
    PK.status = ref => {
      ref = carOf(ref);
      if (isUser(ref)) {
        const p = userPlan;
        return { battery: ref.c.bat, electric: true, place: p ? F[p.fac].name : null,
          state: !p ? 'driving' : p.here ? (p.res ? 'charging' : 'parked') : p.waiting ? 'waiting' : 'on the way' };
      }
      const m = ref.c ? ref.c.m : ref.m, b = bookings.get(m), id = at[m] >= 0 ? at[m] : tgt[m];
      return { battery: ev[m] ? bat[m] / cfg.range : null, electric: !!ev[m], place: id >= 0 ? F[id].name : null,
        booked: b ? F[b.fac].name : null,
        state: at[m] >= 0 ? (plug[m] ? 'charging' : F[at[m]].users.has(m) ? 'parked' : 'waiting') : tgt[m] >= 0 ? (res[m] ? 'going to charge' : 'looking for parking') : 'driving' };
    };
    PK.battery = m => (ev[m] ? bat[m] : null);
    PK.setBattery = (m, km) => { ev[m] = 1; bat[m] = km; };
    PK.exempt = (m, on = true) => { exempt[m] = on ? 1 : 0; };
    PK.bookingOf = m => bookings.get(m) || null;

    // ---------------- management ----------------
    PK.setMode = mode => {
      if (!MODES.includes(mode)) throw new Error('unknown mode ' + mode);
      cfg.mode = mode;
      if (mode !== 'booking') for (const m of [...bookings.keys()]) cancel(m, 'cancelled');
    };
    // vehicles waiting at a shut or broken station go elsewhere
    function sendAway(f) {
      for (const m of f.queue.splice(0)) { at[m] = -1; tgt[m] = f.id; res[m] = CHARGE; arrive(m); }
    }
    PK.setOpen = (id, open) => {
      const f = F[id];
      f.open = !!open;
      if (!f.open) { for (const [m, b] of [...bookings]) if (b.fac === id) cancel(m, 'cancelled'); sendAway(f); } else feed(f);
    };
    PK.addBays = (id, n) => {
      const f = F[id];
      f.bays = Math.max(f.occupied + f.held, f.bays + n);
      if (!lists[PARK][f.city]?.includes(f) && f.city >= 0 && f.bays) lists[PARK][f.city].push(f);
    };
    PK.addChargers = (id, fast = 0, normal = 0) => {
      const f = F[id], had = f.fast + f.normal;
      f.fast += fast; f.normal += normal;
      if (!had && f.fast + f.normal) { allCharge.push(f); for (let c = 0; c < lists[CHARGE].length; c++) if (f.city === c || f.city < 0) lists[CHARGE][c].push(f); }
      feed(f);
    };
    PK.breakCharger = (id, n = 1) => {
      const f = F[id];
      for (let i = 0; i < n; i++) {
        const fast = f.fast - f.brokenFast > 0;
        if (!fast && f.normal - f.brokenNormal <= 0) return;
        const busy = fast ? f.busyFast : f.busyNormal, working = fast ? f.fast - f.brokenFast : f.normal - f.brokenNormal;
        if (busy >= working) for (const [m, r] of f.users) if (r === CHARGE && plug[m] === (fast ? 1 : 2)) {
          bat[m] += (M.tick - atSince[m]) * perSec(fast ? f.fastKW : f.normalKW);
          unplug(m, f); f.queue.unshift(m); break;
        }
        if (fast) f.brokenFast++; else f.brokenNormal++;
      }
      if (plugs(f) <= 0) sendAway(f); else feed(f);
    };
    PK.repair = id => { const f = F[id]; f.brokenFast = f.brokenNormal = 0; feed(f); };
    PK.setPrice = (id, { park, energy } = {}) => { if (park != null) F[id].price = park; if (energy != null) F[id].energyPrice = energy; };
    // applies to charging sessions that start from now on
    PK.setPower = (fastKW, normalKW, id) => { for (const f of id == null ? F : [F[id]]) { if (fastKW) f.fastKW = fastKW; if (normalKW) f.normalKW = normalKW; } };
    PK.setElectricShare = (type, share) => {
      cfg.evShare[type] = share;
      for (let m = 0; m < cap; m++) if (M.cState[m] && M.vtype[m] === type) ev[m] = evR[m] < share ? 1 : 0;
    };

    // for drawing and lists
    PK.list = () => F.map(f => ({ id: f.id, name: f.name, kind: f.kind, x: f.x, y: f.y, node: f.node, city: f.city, open: f.open,
      bays: f.bays, occupied: f.occupied, booked: f.held, chargers: f.fast + f.normal, fast: f.fast,
      charging: f.busyFast + f.busyNormal, queued: f.queue.length, broken: f.brokenFast + f.brokenNormal,
      price: f.price, energyPrice: f.energyPrice }));
    PK.overview = () => {
      const s = PK.stats, use = F.filter(f => f.bays && f.open).map(f => ({ id: f.id, name: f.name, full: (f.occupied + f.held) / f.bays }));
      use.sort((a, b) => b.full - a.full || a.id - b.id);
      let bays = 0, occupied = 0, chargers = 0, charging = 0, queued = 0, broken = 0;
      for (const f of F) { bays += f.bays; occupied += f.occupied; chargers += f.fast + f.normal; charging += f.busyFast + f.busyNormal; queued += f.queue.length; broken += f.brokenFast + f.brokenNormal; }
      return { mode: cfg.mode, bays, occupied, chargers, charging, queued, broken, bookings: bookings.size, searching: searching.size,
        busiest: use.slice(0, 5), emptiest: use.slice(-5).reverse(),
        averageSearchSeconds: s.parked ? s.searchSeconds / s.parked : 0,
        averageChargeWaitSeconds: s.chargeStarted ? s.chargeWaitSeconds / s.chargeStarted : 0,
        searchVehicleKm: s.searchMetres / 1000, ranFlat: s.ranFlat, ...s };
    };
    PK.resetStats = () => { PK.stats = blank(); };
    PK._internal = { bookings, at, tgt, plug, pending };
    return PK;
  }
  return { attach, MODES };
})();
if (typeof module !== 'undefined') module.exports = Parking;
