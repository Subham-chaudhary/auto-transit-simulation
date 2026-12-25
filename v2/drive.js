// Driving your own vehicle by hand, held to the lanes.  const D = Drive.attach(H)
// D.start() / D.stop()        take the wheel, or give it back to the car (it carries on to the destination)
// D.press(name, down)         'go' | 'brake' while held
// D.lane(-1|1)                one lane to the left or right (traffic keeps left: lane 0 is next to the kerb)
// D.turn('left'|'right'|null) indicator for the next junction. Without one you go straight on, or follow the road.
// D.safe                      true: the car still brakes for vehicles, people and junctions it has no booking for. false: everything is up to you.
// D.status()                  what a driver wants to see
const Drive = (() => {
  const node = typeof require === 'function', KMH = 1 / 3.6;
  const M = () => node ? require('./micro2.js') : { path };
  function attach(H) {
    const { path } = M();
    const V = H.V, E = V.edges, N = V.nodes, sim = H.sim, W = H.W;
    const D = { safe: true, blink: null, msg: '', onEvent: null, keys: { go: false, brake: false } };
    let car = null, nav = [], navEdge = -1, lastE = -1;
    const say = t => { D.msg = t; D.msgAt = sim.t; D.onEvent?.(t); };
    const shut = e => sim.haz.some(h => h.shut && !h.car && sim.blocks(h, e));
    const side = (e, f) => { const x = e.dx * f.dy - e.dy * f.dx, d = e.dx * f.dx + e.dy * f.dy; return d < -.7 && Math.abs(x) < .5 ? 'back' : x > .5 ? 'right' : x < -.5 ? 'left' : 'straight'; };
    // the ways out of the junction ahead
    function options(c) {
      const e = E[c.e], out = {};
      for (const k of N[e.b].out) { if (k === e.rev) continue; const f = E[k], s = side(e, f), d = e.dx * f.dx + e.dy * f.dy; if (out[s] === undefined || d > e.dx * E[out[s]].dx + e.dy * E[out[s]].dy) out[s] = k; }
      if (out.back !== undefined && out.right === undefined) out.right = out.back;
      return out;
    }
    const laneFor = (e, dir) => dir === 'left' ? 0 : dir === 'right' ? e.lanes - 1 : -1;
    function choose(c) {
      const e = E[c.e], o = options(c), all = N[e.b].out.filter(k => k !== e.rev);
      if (!all.length) return e.rev;
      if (all.length === 1) return all[0];
      if (D.blink && o[D.blink] !== undefined) return o[D.blink];
      if (o.straight !== undefined) return o.straight;
      return all.includes(nav[0]) ? nav[0] : o.left ?? o.right ?? all[0];
    }
    function guide(c) { // the way the map would take from the next junction
      const e = E[c.e]; navEdge = c.e;
      const to = c.stops[0]; nav = to === undefined || e.b === to ? [] : path(V, e.b, to, { vmax: c.k.vmax * KMH, ban: e.rev, bad: shut, pen: sim.live ? x => sim.live(x) : undefined }) || path(V, e.b, to, { vmax: c.k.vmax * KMH }) || [];
    }
    function follow(c, k) { // put the chosen road in the car's own plan, with guidance after it
      if (k === undefined || k < 0) return;
      if (c.r[c.i + 1] === k) return;
      const f = E[k], rest = k === nav[0] ? nav.slice(1) : path(V, f.b, c.stops[0], { vmax: c.k.vmax * KMH, ban: f.rev, bad: shut }) || [];
      const n = N[E[c.e].b]; if (n.claims.has(c)) { n.claims.delete(c); c.cl.delete(n); }
      c.r = [c.e, k, ...rest]; c.i = 0; H.follow(1800);
    }
    function steer(c) {
      const e = E[c.e], n = N[e.b], d = e.L - c.s;
      if (c.e !== lastE) { if (lastE >= 0 && D.blink && D.blinkAt === lastE) { D.blink = null; } lastE = c.e; if (D.blink) D.blinkAt = c.e; }
      if (navEdge !== c.e) guide(c);
      if (d > n.sb + .5 || c.r[c.i + 1] === undefined) follow(c, choose(c));
      if (c.stops[0] === e.b && d < 45 && c.v < 1.2) { say('You are there. The car parks itself.'); D.stop(true); }
      else if (c.stops[0] === e.b && d < 6 && !c.passed) { c.passed = true; say('You drove past your stop. The map finds a way back.'); }
      else if (c.stops[0] !== e.b) c.passed = false;
    }
    // the person's foot, inside what the road allows
    sim.drive = function (c, auto, L) {
      const e = E[c.e], end = e.L - c.s, top = c.k.vmax * KMH;
      let a = D.keys.brake ? (c.v > .05 ? -6.5 : 0) : D.keys.go ? c.k.a * 1.5 * (1 - (c.v / top) ** 4) : c.v > .1 ? -.5 : 0;
      if (c.uturn || c.hold) return Math.min(a, -2.5);
      const nx = E[c.r[c.i + 1]];
      if (nx) { const dot = e.dx * nx.dx + e.dy * nx.dy, vt = dot > .9 ? nx.v * 1.4 : dot > .5 ? 10 : dot > -.5 ? 7 : 3.5, lim = Math.sqrt(vt * vt + 2 * 3 * Math.max(0, end - 2)); if (c.v > lim) a = Math.min(a, -Math.min(6, (c.v - lim) * 3 + 1)); }
      if (L && (L.o.haz || !L.o.kind)) a = Math.min(a, this.idm(c, top, L.gap, 0)); // a barrier is a barrier
      if (D.safe && (D.keys.go || auto < 0)) a = Math.min(a, auto);
      return a;
    };
    const want0 = sim.want;
    sim.want = function (c, e) { return c.man ? c.k.vmax * KMH : want0.call(this, c, e); };
    // Everyone else hears where you are going. If you can no longer stop, your way through the junction counts as taken, booked or not.
    const junctions0 = sim.junctions;
    sim.junctions = function (dt) {
      const c = car; if (c && c.man && !c.parked && !c.dead) steer(c);
      junctions0.call(this, dt);
      if (!c || !c.man || c.parked || c.dead) return;
      const e = E[c.e], n = N[e.b], nx = c.r[c.i + 1], d = e.L - c.s;
      if (nx === undefined || n.deg < 3 || n.kind || n.claims.has(c) || c.v < .5 || d - n.sb > c.v * c.v / 9 + .5 || d < 0) return;
      if (D.safe && c.halt && d > n.sb + .5) return;
      const m = { i: c.e, o: nx, l: c.lane, ol: Math.min(c.lane, E[nx].lanes - 1) }, old = [...n.claims]; let near = 0;
      n.claims.clear(); n.claims.set(c, m); c.cl.add(n);
      for (const [k, q] of old) { n.claims.set(k, q); if (q.i !== m.i && this.crosses(n, m, q) && !this.meets(m, q)) { near++; this.risks.push({ a: c, b: k, t: this.t + 8, near: 1, n }); } }
      if (near) { D.forced = (D.forced || 0) + 1; say(near > 1 ? near + ' cars had booked this junction. They are told to give way to you.' : 'Another car had booked this junction. It is told to give way to you.'); }
    };
    D.start = () => {
      const c = sim.me; if (!c) return { ok: false, reason: 'Start a trip first.' }; if (c.dead) return { ok: false, reason: 'The vehicle cannot move.' }; if (c.parked) return { ok: false, reason: 'It is standing at a stop. Continue the journey first.' };
      car = c; c.man = true; c.halt = false; c.hold = false; if (c.charge) c.charge = false; D.keys.go = D.keys.brake = false; D.blink = null; navEdge = lastE = -1; D.forced = 0; D.msg = ''; guide(c); return { ok: true };
    };
    D.stop = quiet => {
      const c = car; car = null; if (!c) return; c.man = false; D.keys.go = D.keys.brake = false; D.blink = null;
      if (sim.me === c && !c.dead && !(quiet && E[c.e].b === c.stops[0])) sim.reroute(c);
      D.onStop?.();
    };
    D.press = (k, down) => { if (k in D.keys) D.keys[k] = !!down; };
    D.turn = dir => { D.blink = D.blink === dir ? null : dir; if (car) D.blinkAt = car.e; return D.blink; };
    D.lane = dir => {
      const c = car; if (!c || c.parked || c.dead) return false;
      const e = E[c.e], to = c.lane + dir, n = N[e.b];
      if (to < 0 || to >= e.lanes) { say(dir < 0 ? 'You are in the left lane already.' : e.lanes < 2 ? 'This road has one lane.' : 'You are in the right lane already.'); return false; }
      if (e.L - c.s < n.sb || c.s < 1) return false;
      let ahead = 1e3, behind = 1e3, vb = 0;
      for (const o of sim.cars) { if (o === c || o.e !== c.e || o.lane !== to || o.parked) continue; if (o.s >= c.s) ahead = Math.min(ahead, o.s - o.k.len - c.s); else { const g = c.s - c.k.len - o.s; if (g < behind) { behind = g; vb = o.v; } } }
      const need = D.safe ? 1.5 + Math.max(0, vb - c.v) * 1.6 : .4;
      if (ahead < (D.safe ? 1.5 : .4) || behind < need) { say('There is a vehicle beside you.'); return false; }
      c.lane = to; if (n.claims.has(c)) { n.claims.delete(c); c.cl.delete(n); }
      return true;
    };
    D.uturn = () => { const c = car; if (!c) return false; if (E[c.e].rev < 0) { say('This is a one-way road. You cannot turn around here.'); return false; } c.uturn = !c.uturn; say(c.uturn ? 'Turning around as soon as the other side is clear.' : 'Carrying on.'); return true; };
    Object.defineProperty(D, 'active', { get: () => !!(car && car.man && sim.me === car) });
    D.status = () => {
      const c = car; if (!c || sim.me !== c) return null;
      const e = E[c.e], n = N[e.b], d = Math.max(0, e.L - c.s - n.sb), o = options(c), nx = E[c.r[c.i + 1]];
      // the next place where guidance differs from just driving on
      let g = null, dist = d, at = e; const way = navEdge === c.e ? nav : [];
      for (const k of way) { const f = E[k], m = N[at.b], many = m.out.filter(q => q !== at.rev).length > 1; const s = side(at, f); if (many && s !== 'straight') { g = { dir: s === 'back' ? 'right' : s, dist, name: f.name || '' }; break; } dist += f.L; if (dist > 4000) break; }
      const q = n.claims.get(c); let clear = null;
      if (n.deg > 2 && !n.kind && nx && d < 90) clear = !!q || ![...n.claims].some(([k, x]) => k !== c && x.i !== c.e && sim.crosses(n, { i: c.e, o: nx.id, l: c.lane, ol: Math.min(c.lane, nx.lanes - 1) }, x));
      const dir = nx && n.out.length > 1 ? side(e, nx) : null, need = dir === 'left' || dir === 'right' ? laneFor(e, dir) : -1;
      return { kmh: c.v * 3.6, limit: Math.round(e.v * 3.6), over: c.v * 3.6 > e.v * 3.6 + 4, name: e.name || '', lane: c.lane, lanes: e.lanes, options: o, junction: n.deg > 2 && n.out.filter(k => k !== e.rev).length > 1 ? d : null,
        blink: D.blink, going: dir, clear, guide: g, wrongLane: need >= 0 && need !== c.lane && e.lanes > 1 && d < 160 ? (need > c.lane ? 'right' : 'left') : null, left: way.reduce((t, k) => t + E[k].L, e.L - c.s), uturn: !!c.uturn, dead: !!c.dead, safe: D.safe };
    };
    return D;
  }
  return { attach };
})();
if (typeof module !== 'undefined') module.exports = Drive;
