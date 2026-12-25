/* Smooth curves for drawing only. Nothing here changes the engine: it reads car and road state and never writes it.
   The engine moves a car along straight lane pieces, in steps of 0.1 or 0.2 s. This file says where to DRAW it:
   - a cubic curve from its lane on one road, through the node, onto its lane on the next;
   - two points on that path (near the front and rear axles) give centre and heading, so long vehicles follow their rear;
   - between two steps the position is interpolated along the same path (one step behind at most);
   - a jump the engine really makes (turning round mid-road, a lane snap, a new route) is eased out over 1.2 s.
   Also used for route ribbons, the driving arrow and walking lines.
   S = Smooth.attach(H); S.before() before every H.step; S.frame(alpha, step) once per drawn frame; S.pose(car) -> {x,y,h,dx,dy}
   Smooth.chain(segments, gap) -> [x,y,h,...];  Smooth.round(points, r) -> points */
const Smooth = (() => {
  const LW = 3.5, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

  // A segment is one straight lane: start (x,y), unit direction, length, heights at both ends.
  const seg = () => ({ x: 0, y: 0, dx: 1, dy: 0, L: 1, z0: 0, z1: 0, off0: 0, off1: 0 });
  // road from node (ax,ay) going (dx,dy), shifted to the left of travel (the screen's y points down): off0 metres at
  // the start, off1 at the end. Point s of the segment is exactly node + d*s + (dy,-dx)*offset(s), as in Sim.pos.
  function setSeg(g, ax, ay, dx, dy, L, z0, z1, off0, off1) {
    if (off1 === undefined) off1 = off0;
    const k = (off1 - off0) / L;
    g.x = ax + dy * off0; g.y = ay - dx * off0; g.dx = dx + dy * k; g.dy = dy - dx * k; g.L = L; g.z0 = z0; g.z1 = z1; g.off0 = off0; g.off1 = off1; return g;
  }

  // The curve joining the end of A to the start of B: it leaves A at A.L-Da and meets B at Db.
  const K = { x0: 0, y0: 0, x1: 0, y1: 0, x2: 0, y2: 0, x3: 0, y3: 0, Da: 0, Db: 0 };
  function corner(A, B, gap) {
    const dot = A.dx * B.dx + A.dy * B.dy;
    if (dot > .99995 && Math.abs(A.off1 - B.off0) < .02) return false; // straight on
    const D = clamp(Math.max(Math.abs(A.off1), Math.abs(B.off0)) + (gap || 5), 6, 16);
    const Da = K.Da = Math.min(D, A.L * .48), Db = K.Db = Math.min(D, B.L * .48);
    const x0 = A.x + A.dx * (A.L - Da), y0 = A.y + A.dy * (A.L - Da), x3 = B.x + B.dx * Db, y3 = B.y + B.dy * Db;
    const px = x3 - x0, py = y3 - y0, dist = Math.hypot(px, py), cr = A.dx * B.dy - A.dy * B.dx;
    let k1 = -1, k2 = -1;
    if (Math.abs(cr) > .2) { // aim both handles at where the two lanes would meet
      const t = (px * B.dy - py * B.dx) / cr, u = (A.dx * py - A.dy * px) / cr;
      if (t > 1 && u > 1 && t < 3 * D && u < 3 * D) { k1 = t * .6; k2 = u * .6; }
    }
    if (k1 < 0) k1 = k2 = dot < -.5 ? Math.max(dist * .9, 4) : dist * .39;
    K.x0 = x0; K.y0 = y0; K.x1 = x0 + A.dx * k1; K.y1 = y0 + A.dy * k1;
    K.x2 = x3 - B.dx * k2; K.y2 = y3 - B.dy * k2; K.x3 = x3; K.y3 = y3;
    return true;
  }
  const P = { x: 0, y: 0, h: 0 };
  function bez(u) {
    const v = 1 - u, a = v * v * v, b = 3 * v * v * u, c = 3 * v * u * u, d = u * u * u;
    P.x = a * K.x0 + b * K.x1 + c * K.x2 + d * K.x3; P.y = a * K.y0 + b * K.y1 + c * K.y2 + d * K.y3;
  }
  const straight = (g, s) => { P.x = g.x + g.dx * s; P.y = g.y + g.dy * s; };
  const height = (g, s) => g.z0 + (g.z1 - g.z0) * clamp(s / g.L, 0, 1);

  // Whole path along a list of segments as [x,y,h,...], corners rounded. For ribbons and arrows.
  function chain(segs, gap, from, to) {
    const out = [], n = segs.length; if (!n) return out;
    let s = from || 0;
    for (let i = 0; i < n; i++) {
      const A = segs[i], end = i === n - 1 && to !== undefined ? to : A.L, curve = i + 1 < n && corner(A, segs[i + 1], gap);
      const stop = curve ? A.L - K.Da : end;
      straight(A, s); out.push(P.x, P.y, height(A, s));
      if (stop > s + .05) { straight(A, stop); out.push(P.x, P.y, height(A, stop)); }
      s = 0;
      if (curve) {
        const B = segs[i + 1], Da = K.Da, Db = K.Db, m = 12;
        for (let j = 1; j < m; j++) { const u = j / m, d = u * (Da + Db); bez(u); out.push(P.x, P.y, d < Da ? height(A, A.L - Da + d) : height(B, d - Da)); }
        s = Db;
      }
    }
    return out;
  }
  // a polyline [[x,y],...] with its corners rounded off (quadratic, at most r metres either side)
  function round(pts, r) {
    if (pts.length < 3) return pts;
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1], b = pts[i], c = pts[i + 1], la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
      if (la < .01 || lc < .01) continue;
      const ka = Math.min(r, la * .48) / la, kc = Math.min(r, lc * .48) / lc, px = b[0] + (a[0] - b[0]) * ka, py = b[1] + (a[1] - b[1]) * ka, qx = b[0] + (c[0] - b[0]) * kc, qy = b[1] + (c[1] - b[1]) * kc;
      for (let j = 0; j <= 6; j++) { const u = j / 6, v = 1 - u; out.push([v * v * px + 2 * v * u * b[0] + u * u * qx, v * v * py + 2 * v * u * b[1] + u * u * qy]); }
    }
    out.push(pts[pts.length - 1]); return out;
  }

  function attach(H) {
    const sim = H.sim, V = H.V, E = V.edges, N = V.nodes, state = new WeakMap(), A = seg(), B = seg();
    const TRAIL = 3, BLEND = 1.2;
    let steps = 0, frame = 0, alpha = 1, stepLen = .1, drawT = 0;

    const lane = (g, k, lat, half) => { // the same offset as Sim.pos
      const e = E[k], n = N[e.a], l = Math.min(lat, e.lanes - 1);
      const o = e.rev < 0 ? ((e.lanes - 1) / 2 - l) * LW : (e.lanes - 1 - l + .5) * LW + (half >= 0 ? half * 1.7 - .85 : 0);
      return setSeg(g, n.x, n.y, e.dx, e.dy, e.L, e.z0, e.z1, o + (e.o0 || 0), o + (e.o1 || 0)); // o0, o1: sideways offset of a one-way road
    };
    function get(c) {
      let o = state.get(c);
      if (!o) state.set(c, o = { te: c.e, tl: c.lat, trail: [-1, -1, -1], tlat: [0, 0, 0], step: -1, pe: 0, ps: 0, pd: 0, plat: 0, frame: -9, t: 0, lean: 0, rx: 0, ry: 0, ra: 0, odo: 0, ox: 0, oy: 0, oa: 0, bt: -1e9, x: 0, y: 0, h: 0, dx: 1, dy: 0 });
      return o;
    }
    // remember the roads just left, so that the rear of a vehicle can stay on them
    function track(o, c) {
      if (o.te === c.e) { o.tl = c.lat; return; }
      const a = E[o.te], b = E[c.e];
      const push = (k, l) => { for (let i = TRAIL - 1; i > 0; i--) { o.trail[i] = o.trail[i - 1]; o.tlat[i] = o.tlat[i - 1]; } o.trail[0] = k; o.tlat[0] = l; };
      if (a.rev === c.e && c.s > 4 + c.v * .3) o.trail.fill(-1); // turned round in the middle of the road
      else if (a.b === b.a) push(o.te, o.tl);
      else {
        const p = c.r[c.i - 1];
        if (p !== undefined && E[p].b === b.a && a.b === E[p].a) { push(o.te, o.tl); push(p, c.lat); } // a short road passed within one step
        else o.trail.fill(-1);
      }
      o.te = c.e; o.tl = c.lat;
    }
    function before() {
      steps++;
      for (const c of sim.cars) {
        if (c.parked) continue;
        const o = get(c); track(o, c);
        o.step = steps; o.pe = c.e; o.ps = c.s; o.pd = c.dist; o.plat = c.lat;
      }
    }
    // a = how far the screen is between the step before and the latest one, 0..1
    function newFrame(a, step) { frame++; alpha = clamp(a, 0, 1); if (step) stepLen = step; drawT = sim.t - (1 - alpha) * stepLen; }

    // the point d metres along the car's path, counted from the start of the road it is on
    function point(o, c, d, lat, ahead) {
      let j = 0, k = c.e, l = lat;
      while (d < 0 && j < TRAIL && o.trail[j] >= 0) { k = o.trail[j]; l = o.tlat[j]; d += E[k].L; j++; }
      // join with the road before
      if (j < TRAIL && o.trail[j] >= 0 && d < 16) {
        lane(A, o.trail[j], o.tlat[j], c.half); lane(B, k, l, c.half);
        if (corner(A, B) && d < K.Db) { const u = (d + K.Da) / (K.Da + K.Db); if (u >= 0) { bez(u); P.h = d >= 0 ? height(B, d) : height(A, A.L + d); return; } }
      }
      lane(A, k, l, c.half);
      const next = j === 0 ? ahead : j === 1 ? c.e : o.trail[j - 2];
      if (next >= 0 && A.L - d < 16) {
        lane(B, next, j === 1 ? lat : j === 0 ? lat : o.tlat[j - 2], c.half);
        if (corner(A, B) && d > A.L - K.Da) { const Da = K.Da, Db = K.Db, u = (d - A.L + Da) / (Da + Db); bez(u); P.h = height(A, d); return; }
      }
      straight(A, d); P.h = height(A, d);
    }

    function pose(c) {
      const o = get(c); if (o.frame === frame) return o;
      track(o, c);
      let back = 0, lat = c.lat;
      if (o.step === steps && !c.parked) {
        let ds = c.e === o.pe ? c.s - o.ps : c.dist - o.pd;
        if (Math.abs(ds) > c.v * stepLen * 1.5 + 3) ds = 0;
        back = (1 - alpha) * ds;
        if (c.e === o.pe && Math.abs(c.lat - o.plat) < .5) lat = o.plat + (c.lat - o.plat) * alpha;
      }
      const s = c.s - back, len = c.k.len, axle = Math.min(len * .18, 2);
      let ahead = c.r[c.i + 1];
      if (ahead === undefined || E[ahead].a !== E[c.e].b || sim.atStop(c) && (c.mine || c.stops.length > 1)) ahead = -1;
      point(o, c, s - axle, lat, ahead); const fx = P.x, fy = P.y, fh = P.h;
      point(o, c, s - len + axle, lat, ahead);
      const x = (fx + P.x) / 2, y = (fy + P.y) / 2, h = (fh + P.h) / 2;
      let ang = Math.atan2(fy - P.y, fx - P.x);
      // lean a little into a lane change
      const gap = c.lane - c.lat, want = Math.sign(gap) * Math.min(1, Math.abs(gap) * 3) * Math.min(1, c.v / 4) * Math.atan(2.2 / Math.max(c.v, 9)) * .7;
      const dt = o.frame === frame - 1 ? clamp(drawT - o.t, 0, 1) : 0;
      o.lean = dt || o.frame === frame - 1 ? o.lean + clamp(want - o.lean, -dt * .5, dt * .5) : want;
      ang -= o.lean; // a higher lane number is to the right of travel, which is a smaller offset
      // ease out a jump that the engine really made
      const odo = c.dist - back;
      if (o.frame === frame - 1) {
        const jx = o.rx - x, jy = o.ry - y, travel = Math.abs(odo - o.odo);
        let ja = o.ra - ang; ja = Math.atan2(Math.sin(ja), Math.cos(ja));
        if (Math.hypot(jx, jy) > travel * 1.8 + .6 && Math.hypot(jx, jy) < 30) {
          const w = 1 - ease((drawT - o.bt) / BLEND);
          o.ox = o.ox * w + jx; o.oy = o.oy * w + jy; o.oa = o.oa * w + ja; o.bt = drawT;
        }
      } else o.bt = -1e9;
      o.rx = x; o.ry = y; o.ra = ang; o.odo = odo; o.t = drawT; o.frame = frame;
      const u = (drawT - o.bt) / BLEND;
      let px = x, py = y;
      if (u < 1) {
        const w = 1 - ease(u); px += o.ox * w; py += o.oy * w; ang += o.oa * w;
        if (Math.abs(o.oa) > 2.5) { const bulge = Math.sin(Math.PI * clamp(u, 0, 1)) * 2.5; px += Math.cos(ang) * bulge; py += Math.sin(ang) * bulge; } // a U-turn goes round, not sideways
      }
      o.x = px; o.y = py; o.h = h; o.dx = Math.cos(ang); o.dy = Math.sin(ang);
      return o;
    }
    return { before, frame: newFrame, pose, get alpha() { return alpha; } };
  }
  return { attach, chain, round, seg, setSeg };
})();
if (typeof window !== 'undefined') window.Smooth = Smooth;
if (typeof module !== 'undefined') module.exports = Smooth;
