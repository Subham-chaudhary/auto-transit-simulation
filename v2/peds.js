// People on foot who cross the road.  const P = Peds.attach(H)   after Streetlife.attach(H)
// They turn up at random on city streets where vehicles are simulated in detail. With a zebra within 70 m they walk to it; with none they
// cross where they are. They look, wait for a gap or for vehicles to stop, and cross in small groups.
// Vehicles see them with cameras (about 90 m, not through a vehicle standing in the way). A vehicle that sees them tells everyone in its
// bubble, so the ones behind, and beside it, know before they can see anything.
// P.level 0 none, 1 a few, 2 many, 3 crowds;  P.tell false: vehicles keep it to themselves;  P.each(f) f(x,y,h,state,dx,dy,id);  P.stats
// P.waitingFor(c) -> {people, told, d} while vehicle c is holding back for people
const Peds = (() => {
  const SIGHT = 90, WALK = 1.3, STEP = 1.2, RATE = [0, 1.2, 3.5, 9]; // groups per km of street and minute
  function attach(H, opt = {}) {
    const W = H.W, V = H.V, E = V.edges, N = V.nodes, sim = H.sim, Z = W.zebra;
    let seed = (opt.seed || 7) >>> 0; const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const hash = (a, b) => { let h = Math.imul(a + 17, 73856093) ^ Math.imul(b + 5, 19349663); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
    const P = { level: opt.level ?? 1, tell: true, groups: [], onEvent: null, stats: null };
    P.reset = () => { P.stats = { crossed: 0, waited: 0, yields: 0, told: 0, hits: 0, sudden: 0, from: sim.t }; }; P.reset();
    const at = new Map(), rest = new Map(); let nid = 1, streets = [], streetsAt = -9, km = 0, clock = -1;
    const canon = k => E[k].rev >= 0 && E[k].rev < k ? E[k].rev : k;
    const busyPlace = new Map(); for (const p of V.places) if (/market|station|school|college|mall|hospital/.test(p.kind)) for (const k of N[p.node].out) busyPlace.set(canon(k), 3);
    // half widths of the road either side of the middle line, seen along road e
    const wide = e => e.rev < 0 ? [e.lanes * 1.75, e.lanes * 1.75] : [e.lanes * 3.5, E[e.rev].lanes * 3.5];
    const laneQ = (c, e, g) => { const l = e.rev < 0 ? ((e.lanes - 1) / 2 - c.lat) * 3.5 : (e.lanes - 1 - c.lat + .5) * 3.5 + (c.half >= 0 ? c.half * 1.7 - .85 : 0); return c.e === g.e || e.id === g.e ? l : -l; };
    const place = (k, g) => k === g.e ? g.s : E[k].L - g.s;

    function findStreets() {
      streetsAt = sim.t; streets = []; km = 0;
      for (const k of sim.active) { const e = E[k]; if (canon(k) !== k || W.etier[k] > 2 || e.z0 || e.z1 || W.ecity[k] < 0 || e.L < 45 || e.ring || e.bay) continue; if (e.lanes + (e.rev >= 0 ? E[e.rev].lanes : 0) > 6) continue; const w = e.L / 1000 * (busyPlace.get(k) || 1); km += w; streets.push([k, w]); }
    }
    function appear() {
      let k = -1; const me = sim.me || null;
      if (me && rnd() < .45) { const near = me.r.slice(me.i, me.i + 9).map(canon).filter(x => streets.some(q => q[0] === x)); if (near.length) k = near[rnd() * near.length | 0]; }
      if (k < 0) { let u = rnd() * km; for (const [x, w] of streets) if ((u -= w) <= 0) { k = x; break; } }
      if (k < 0) return;
      const e = E[k], a = N[e.a].sb + 5, b = e.L - N[e.b].sb - 5; if (b - a < 12) return;
      const s0 = a + rnd() * (b - a); let s = s0, zi = -1, best = 70;
      if (Z) for (let q = Z.start[k]; q < Z.start[k + 1]; q++) { const m = (Z.s0[q] + Z.s1[q]) / 2, d = Math.abs(m - s0); if (d < best) { best = d; s = m; zi = q; } }
      const key = k + ':' + (zi >= 0 ? zi : 'x' + Math.round(s / 25)); if ((rest.get(key) || 0) > sim.t || P.groups.some(g => g.key === key)) return;
      const [f, r] = wide(e), dir = rnd() < .5 ? 1 : -1, n = 1 + (rnd() * 3.4 | 0), depth = zi >= 0 ? (Z.s1[zi] - Z.s0[zi]) / 2 : 1;
      const near = zi >= 0 && !Z.mid[zi] ? (s < e.L / 2 ? e.a : e.b) : -1;
      const g = { id: nid++, key, e: k, s, f, r, dir, zebra: zi >= 0, node: near, depth, state: 'come', wait: 0, people: [], seers: [], toldTo: new Set(), t: sim.t };
      const start = s + Math.max(-22, Math.min(22, s0 - s)) + (zi < 0 ? (rnd() < .5 ? -9 : 9) : 0);
      for (let i = 0; i < n; i++) g.people.push({ q: dir > 0 ? -(r + 1.1 + rnd() * .7) : f + 1.1 + rnd() * .7, s: start + (i - n / 2) * .8, to: s + (n > 1 ? (i / (n - 1) - .5) * Math.min(2.4, depth * 1.6) : 0), v: WALK * (.85 + rnd() * .35), lag: i * .35, done: false, id: nid * 8 + i });
      P.groups.push(g);
    }
    const roads = g => { const e = E[g.e]; return e.rev >= 0 ? [g.e, e.rev] : [g.e]; };
    // vehicles that matter to a group: on the road itself, or about to turn into it.  f(c, metres from its front to the crossing, its lateral place)
    function near(g, f) {
      for (const k of roads(g)) { const e = E[k], S = place(k, g); if (!sim.active.has(k)) continue;
        for (const c of sim.cars) { if (c.parked || c.dead) continue; if (c.e === k) f(c, S - c.s, laneQ(c, e, g), k); else if (S < 70 && c.r[c.i + 1] === k) f(c, S + E[c.e].L - c.s, (k === g.e ? 1 : -1) * (e.rev < 0 ? 0 : (e.lanes - 1 - Math.min(c.lane, e.lanes - 1) + .5) * 3.5), k); } }
    }
    // is the road clear enough to set off?
    function clear(g) {
      let ok = true; const from = g.people[0].q, hurry = g.wait > 40 ? .6 : 1;
      near(g, (c, d, q) => {
        if (!ok || d < -c.k.len - 1 || d > 110) return;
        const reachIt = Math.abs(q - from) / WALK + 1.8 / WALK + .6, gone = Math.max(0, (Math.abs(q - from) - 2) / WALK), v = Math.max(c.v, .1);
        if (d < 1.5) { if (c.v < 1 && d < -.5) { ok = false; return; } if ((d + c.k.len + 1) / Math.max(c.v, .5) > gone) ok = false; return; } // standing on it, or just going through
        if (c.pg === g && (c.v < 1.2 || c.v * c.v / 5 < d - g.depth - 1)) return; // it is stopping for us
        if (c.v < .3 && c.halt) return;
        if (d / v > reachIt * hurry + 1) return; ok = false; });
      if (ok && g.node >= 0) { const n = N[g.node], mine = roads(g); for (const [c, q] of n.claims) if (mine.includes(q.i) || mine.includes(q.o)) { ok = false; break; } }
      return ok;
    }
    // can this vehicle see anyone of the group, or does something standing beside it hide them?
    function sees(c, g, d, q, k) {
      if (!(c.human || (c.eff || sim.cfg).cameras) || d > SIGHT) return false;
      if (d < 7) return true;
      const S = place(k, g);
      for (const lane of E[k].q || []) for (const o of lane || []) { if (o === c || o.haz || !o.kind || o.k.len < 3.4 || o.e !== k || o.s > S + 1 || S - o.s > 7 || S - o.s > d) continue; const oq = laneQ(o, E[k], g); if (Math.abs(oq - q) < 1.7) return false; // behind another vehicle: it stops first anyway
        if (g.people.every(p => p.done || (oq - q) * (p.q - oq) > -1.4 * Math.abs(oq - q))) return false; }
      return true;
    }
    const w0 = sim.want, j0 = sim.junctions, s0 = sim.step;
    function check(c, g, d, k) { // distance to stop within, or null
      if (d < -.2 || d > 320) return null; const e = E[k], q = c.e === k ? laneQ(c, e, g) : (k === g.e ? 1 : -1) * (e.rev < 0 ? 0 : (e.lanes - 1 - Math.min(c.lane, e.lanes - 1) + .5) * 3.5);
      const seen = sees(c, g, d, q, k); let told = false;
      if (!seen) { if (c.human || !P.tell || !g.seers.some(o => o !== c && !o.human && sim.link(c, o))) return null; told = true; }
      const stop = d - g.depth - .9; let must = false;
      if (g.state === 'cross') { for (const p of g.people) { if (p.done) continue; const rem = (q - p.q) * g.dir; if (rem < -(c.k.w / 2 + .9)) continue; const mineClear = (d + c.k.len + 1.5) / Math.max(c.v, 2); if (rem > c.k.w / 2 + 1 && (rem - c.k.w / 2 - 1) / WALK > mineClear + 1 && c.v > 3) continue; must = true; break; } }
      else if (g.state === 'wait' && g.node < 0) must = c.v * c.v / 6 < stop && (!c.human || hash(c.id, g.id) < (g.zebra ? .4 : .12)) && !(c.pg !== g && g.wait < .4);
      if (!must) return null;
      if (told && !g.toldTo.has(c)) { g.toldTo.add(c); P.stats.told++; if (c.mine || c === P.watch) P.onEvent?.('A vehicle ahead says people are crossing in ' + Math.round(d) + ' m. Slowing before they can be seen.', c); }
      return { stop, told, seen, d };
    }
    sim.want = function (c, e) {
      const v = w0.call(this, c, e); c.pd = undefined; const was = c.pg; c.pg = null; c.pt0 = false;
      if (!at.size) return v;
      const look = (k, base) => { for (const g of at.get(canon(k)) || []) { const S = place(k, g); const h = check(c, g, base + S - (base ? 0 : c.s), k); if (h && (c.pd === undefined || h.stop < c.pd)) { c.pd = h.stop; c.pg = g; c.pt0 = h.told; c.pdist = h.d; if (h.seen && !g.seers.includes(c)) g.seers.push(c); } } };
      look(c.e, 0); const nx = c.r[c.i + 1], left = e.L - c.s; if (nx !== undefined && left < 90 && !this.atStop(c)) look(nx, left);
      if (c.pg && c.pg !== was) { P.stats.yields++; if (c.pd < c.v * c.v / 8) P.stats.sudden++; if (c.mine) P.onEvent?.('People are crossing. Your car gives way' + (P.tell ? ' and tells the cars around it.' : '.'), c); }
      return v;
    };
    // at a junction, people who have waited get a phase of their own: nobody books across their zebra
    if (j0) sim.junctions = function (dt) {
      j0.call(this, dt);
      for (const g of P.groups) { if (g.node < 0 || !(g.state === 'cross' || g.state === 'wait' && g.wait > 4)) continue;
        const n = N[g.node], arm = roads(g);
        for (const [c, q] of [...n.claims]) { if (c.man || c.e !== q.i || !(arm.includes(q.i) || arm.includes(q.o))) continue; const d = E[c.e].L - c.s; if (d - n.sb <= c.v * c.v / 7) continue; n.claims.delete(c); c.cl.delete(n); c.halt = true; c.byWhy = 'people'; c.wait = Math.max(0, c.wait - .1); } } };
    function hit(g, p, c) {
      p.done = true; P.stats.hits++; c.dead = true; c.hit = true; c.v = 0; c.towAt = c.mine ? 0 : sim.t + 90;
      const t = c.mine ? 'You hit a person who was crossing. The car has stopped.' : 'A vehicle hit a person who was crossing.'; sim.log?.(t, c.mine ? 'bad' : 'net'); P.onHit?.(c, g);
    }
    function walk(dt) {
      for (let i = P.groups.length - 1; i >= 0; i--) {
        const g = P.groups[i];
        if (!sim.active.has(g.e) || sim.t - g.t > 240) { drop(g, i); continue; }
        if (g.state === 'come') { let there = true; for (const p of g.people) { const d = p.to - p.s; if (Math.abs(d) > .1) { p.s += Math.sign(d) * Math.min(Math.abs(d), p.v * dt); there = false; } } if (there) { g.state = 'wait'; g.next = 0; } }
        else if (g.state === 'wait') { g.wait += dt; if (g.wait > .6 && sim.t >= g.next) { g.next = sim.t + .4; if (clear(g)) { g.state = 'cross'; g.t0 = sim.t; P.stats.waited += g.wait; } } }
        else if (g.state === 'cross') { let all = true;
          for (const p of g.people) { if (p.done) continue; if (sim.t - g.t0 < p.lag) { all = false; continue; }
            const old = p.q; p.q += g.dir * p.v * STEP * dt; let stand = false;
            near(g, (c, d, q) => { if (p.done || stand) return; const S = d, w = c.k.w / 2 + .3, inside = S < .35 && S > -c.k.len - .35; // S: from its front to the person
              if (inside && Math.abs(p.q - q) < w) { if (c.v > 1.2 && S > -(c.v * dt + .45)) hit(g, p, c); else stand = Math.abs(old - q) >= w; }
              else if (!inside && S > 0 && (q - p.q) * g.dir > w && (q - p.q) * g.dir < w + 2.2 && S / Math.max(c.v, .1) < 1.9 && c.v > 1.5 && !(c.pg === g && c.v * c.v / 7 < S - .5)) stand = true; }); // it is not going to stop: wait in the gap between lanes
            if (stand) p.q = old;
            if (g.dir > 0 ? p.q > g.f + 1 : p.q < -(g.r + 1)) { p.done = true; P.stats.crossed++; } else all = false; }
          if (all) { g.state = 'gone'; g.t1 = sim.t; unlist(g); rest.set(g.key, sim.t + 18 + rnd() * 15); } }
        else { for (const p of g.people) p.s += p.v * dt * (p.id % 2 ? 1 : -1); if (sim.t - g.t1 > 7) P.groups.splice(i, 1); }
      }
    }
    const list = g => { const l = at.get(g.e); if (l) { if (!l.includes(g)) l.push(g); } else at.set(g.e, [g]); }, unlist = g => { const l = at.get(g.e); if (!l) return; const i = l.indexOf(g); if (i >= 0) l.splice(i, 1); if (!l.length) at.delete(g.e); };
    const drop = (g, i) => { unlist(g); P.groups.splice(i, 1); };
    sim.step = function (dt) {
      if (dt <= .2 + 1e-9 && (P.level || P.groups.length)) {
        walk(dt); for (const g of P.groups) { if (g.state === 'wait' || g.state === 'cross') list(g); g.seers = g.seers.filter(c => c.pg === g && !c.dead); }
        const s = Math.floor(sim.t); if (s !== clock) { clock = s; if (sim.t - streetsAt > 5) findStreets(); let want = RATE[P.level] * km / 60; if (P.groups.length < 40 + 40 * P.level) for (want += rnd(); want >= 1; want--) appear(); if (rest.size > 500) for (const [k, t] of rest) if (t < sim.t) rest.delete(k); }
      }
      return s0.call(this, dt);
    };
    P.each = f => { for (const g of P.groups) { const e = E[g.e], a = N[e.a]; for (const p of g.people) { if (p.done && g.state === 'cross' && (p.q < g.f && p.q > -g.r)) continue; const x = a.x + e.dx * p.s + e.dy * p.q, y = a.y + e.dy * p.s - e.dx * p.q; const m = g.state === 'cross' && !p.done; f(x, y, e.z0, g.state, m ? e.dy * g.dir : e.dx, m ? -e.dx * g.dir : e.dy, p.id); } } };
    P.waitingFor = c => c && c.pg ? { people: c.pg.people.filter(p => !p.done).length, told: !!c.pt0, d: Math.max(0, c.pdist || 0), zebra: c.pg.zebra } : null;
    P.clear = () => { P.groups.length = 0; at.clear(); for (const c of sim.cars) { c.pg = null; c.pd = undefined; } };
    P.setLevel = n => { P.level = n; if (!n) P.clear(); P.reset(); };
    return P;
  }
  return { attach };
})();
if (typeof module !== 'undefined') module.exports = Peds;
