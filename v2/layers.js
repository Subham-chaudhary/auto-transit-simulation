// Settings by network level: city, road or junction, bubble, car. The closest level wins. API in CONTRACT3.md.
// const L = Layers.attach(H, {focus: () => ref of the followed vehicle ({m,c}) or null})
const Layers = (() => {
  const ALL = ['car', 'bubble', 'road', 'city'], num = (id, name, help, unit, min, max, step, levels = ALL) => ({ id, name, help, unit, type: 'range', min, max, step, levels }),
    sw = (id, name, help, levels = ALL) => ({ id, name, help, type: 'switch', levels });
  const SETTINGS = [
    num('speed', 'Speed limit factor', 'Multiplies the limit of the road. 1 is the posted limit.', '×', .3, 1.3, .05),
    num('headway', 'Gap to a car it hears', 'Time gap kept to the car in front while its radio is heard.', 's', .4, 2.5, .1),
    num('alone', 'Gap to a car it only sees', 'Time gap kept when the car in front is silent. People keep about 1.6 s.', 's', .8, 3, .1),
    num('hear', 'Radio range', 'How far cars hear each other. 0 switches the radio off.', 'm', 0, 600, 10),
    num('loss', 'Messages lost', 'Share of radio links that are silent at any moment.', '%', 0, 1, .05),
    num('burst', 'Length of a dropout', 'How long a link stays silent once it drops.', 's', 1, 20, 1),
    num('lag', 'Age of messages', 'How old a message is when it is used.', 's', 0, 2, .1),
    num('gps', 'Position error', 'Typical error of the position a car reports.', 'm', 0, 12, .5),
    sw('cameras', 'Cameras', 'The car also sees about 90 m without any radio.'),
    sw('aeb', 'Emergency braking', 'Adds automatic full braking. Off means ordinary brakes only.'),
    sw('memory', 'Remember silent cars', 'Keeps track of a car after its last message.'),
    sw('tie', 'Shared rule for the same gap', 'Two cars that want one gap both work out who goes first.'),
    sw('together', 'Pull away together', 'A queue that hears itself starts as one.'),
    { id: 'junction', name: 'How cars cross', help: 'Agree by radio, bookings kept by a roadside box, or fixed-time lights.', type: 'choice', options: [['agree', 'Cars agree'], ['box', 'Roadside box'], ['signals', 'Traffic lights']], levels: ['road', 'city'] },
    sw('fallback', 'Go back to the lights when in doubt', 'If radio, clock or position cannot be trusted, cars obey the lights, or stop and look.', ['road', 'city']),
    num('turn', 'Longest turn for one road', 'How long one road may keep a junction while others wait, per lane.', 's', 5, 90, 5, ['road', 'city']),
    sw('group', 'Turning cars go as a group', 'Cars turning across the facing road go together, not one by one.', ['road', 'city']),
    num('cycle', 'Full round of the lights', 'Length of one full round when lights are in use.', 's', 30, 150, 2, ['road', 'city'])];
  const byId = Object.fromEntries(SETTINGS.map(s => [s.id, s]));
  function valid(s, v) {
    if (v === null) return true;
    return s.type === 'range' ? typeof v === 'number' && v >= s.min - 1e-9 && v <= s.max + 1e-9 : s.type === 'switch' ? typeof v === 'boolean' : s.options.some(o => o[0] === v);
  }
  function attach(H, opt = {}) {
    const W = H.W, V = H.V, E = V.edges, sim = H.sim, meso = H.meso, L = { SETTINGS };
    const city = new Map(), road = new Map(), junc = new Map(), car = new Map(), base = {}; let bubble = {}, clock = -9, dirty = true, members = null;
    for (const s of SETTINGS) base[s.id] = sim.cfg[s.id];
    const focus = () => { const r = opt.focus ? opt.focus() : sim.me ? { m: -1, c: sim.me } : null; return obj(r); };
    function obj(r) { if (!r) return null; if (r.c && sim.cars.includes(r.c)) return r.c; return r.m >= 0 ? sim.cars.find(c => c.m === r.m) || null : sim.me; }
    const carKey = r => r.m >= 0 ? r.m : r.c && r.c.m >= 0 ? r.c.m : 'mine';
    const roadKey = k => W.ename[k] >= 0 ? 'n' + W.ename[k] : 'e' + Math.min(k, W.erev[k] >= 0 ? W.erev[k] : k);
    const put = (map, k, patch) => { const o = { ...(map.get(k) || {}) }; for (const id in patch) if (patch[id] === null) delete o[id]; else o[id] = patch[id]; if (Object.keys(o).length) map.set(k, o); else map.delete(k); };
    const cityOf = k => W.ncity[W.ea[k]];
    const some = () => city.size || road.size || junc.size || car.size || Object.keys(bubble).length > 0;
    // free speed of far-away roads follows the speed factor of their city and road
    const free = Float32Array.from(meso.ff);
    function speeds() { for (let k = 0; k < W.E; k++) { const r = road.get(roadKey(k)), c = city.get(cityOf(k)), f = r?.speed ?? c?.speed ?? sim.cfg.speed; meso.ff[k] = free[k] / f; } }
    L.set = (level, key, patch) => {
      for (const id in patch) { const s = byId[id]; if (!s || !s.levels.includes(level)) return { ok: false, reason: 'That setting does not exist at this level.' }; if (!valid(s, patch[id])) return { ok: false, reason: s.name + ' cannot take that value.' }; }
      if (level === 'city') { if (key === 'all' || key == null) for (const id in patch) sim.cfg[id] = patch[id] === null ? base[id] : patch[id]; else put(city, +key, patch); }
      else if (level === 'road') { if (key.node >= 0) put(junc, key.node, patch); else put(road, roadKey(key.edge), patch); }
      else if (level === 'bubble') { const m = new Map([[0, bubble]]); put(m, 0, patch); bubble = m.get(0) || {}; }
      else if (level === 'car') { if (!key) return { ok: false, reason: 'No vehicle is chosen.' }; put(car, carKey(key), patch); }
      else return { ok: false, reason: 'Unknown level.' };
      if ('speed' in patch && (level === 'city' || level === 'road')) speeds();
      dirty = true; L.apply(); return { ok: true };
    };
    L.own = (level, key) => ({ ...(level === 'city' ? key === 'all' || key == null ? Object.fromEntries(SETTINGS.filter(s => sim.cfg[s.id] !== base[s.id]).map(s => [s.id, sim.cfg[s.id]])) : city.get(+key)
      : level === 'road' ? key.node >= 0 ? junc.get(key.node) : road.get(roadKey(key.edge)) : level === 'bubble' ? bubble : key ? car.get(carKey(key)) : {}) });
    // the levels above a thing, from the widest to the closest
    function chain(level, key) {
      const out = [['default', base], ['everywhere', sim.cfg]]; let e = -1, n = -1, c = null;
      if (level === 'city') { if (key !== 'all' && key != null) out.push(['city', city.get(+key)]); return out; }
      if (level === 'road') { n = key.node >= 0 ? key.node : -1; e = n >= 0 ? -1 : key.edge; }
      else { c = level === 'car' ? obj(key) : focus(); if (c) e = c.e; else if (level === 'car' && key && key.m >= 0) e = meso.cEdge[key.m]; }
      const ci = n >= 0 ? W.ncity[n] : e >= 0 ? cityOf(e) : -1; if (ci >= 0) out.push(['city', city.get(ci)]);
      if (n >= 0) out.push(['road', junc.get(n)]); else if (e >= 0) out.push(['road', road.get(roadKey(e))]);
      if (level === 'bubble' || (level === 'car' && c && members && members.has(c))) out.push(['bubble', bubble]);
      if (level === 'car' && key) out.push(['car', car.get(carKey(key))]);
      return out;
    }
    L.effective = (level, key) => { const c = chain(level, key), out = {}; for (const s of SETTINGS) { if (!s.levels.includes(level)) continue; let r = { value: base[s.id], from: 'default' }; for (const [from, o] of c) if (o && o[s.id] !== undefined && !(from === 'everywhere' && o[s.id] === base[s.id])) r = { value: o[s.id], from: from === 'everywhere' ? 'city' : from }; out[s.id] = r; } return out; };
    L.clear = (level, key) => { const own = L.own(level, key), p = {}; for (const id in own) p[id] = null; return L.set(level, key, p); };
    L.clearAll = () => { city.clear(); road.clear(); junc.clear(); car.clear(); bubble = {}; Object.assign(sim.cfg, base); speeds(); dirty = true; L.apply(); };
    L.changed = () => { const o = [], add = (level, key, name, s) => o.push({ level, key, name, settings: { ...s } }), all = L.own('city', 'all'); if (Object.keys(all).length) add('city', 'all', 'All cities', all);
      for (const [k, s] of city) add('city', k, W.cities[k].name, s); for (const [k, s] of road) { const i = +k.slice(1), edge = k[0] === 'e' ? i : W.ename.indexOf(i); add('road', { edge }, k[0] === 'n' ? W.names[i] : 'A side road', s); }
      for (const [k, s] of junc) add('road', { node: k }, 'A junction', s); if (Object.keys(bubble).length) add('bubble', null, 'The bubble', bubble); for (const [k, s] of car) add('car', k === 'mine' ? { m: -1, c: sim.me } : { m: k }, k === 'mine' ? 'Your vehicle' : 'A vehicle', s); return o; };
    // work out what each detailed car and junction uses now
    L.apply = () => {
      const on = sim.scoped = !!some(); if (!on && !dirty) return;
      const cache = new Map(), f = Object.keys(bubble).length ? focus() : null; members = f ? new Set([f, ...sim.bubble(f)]) : null;
      for (const c of sim.cars) { if (!on) { c.eff = null; continue; }
        let r = cache.get(c.e); if (r === undefined) { const a = city.get(cityOf(c.e)), b = road.get(roadKey(c.e)); cache.set(c.e, r = a || b ? { ...sim.cfg, ...a, ...b } : null); }
        const own = car.get(c.m >= 0 ? c.m : c.mine ? 'mine' : -9), bub = members && members.has(c) ? bubble : null; c.eff = own || bub ? { ...(r || sim.cfg), ...bub, ...own } : r; }
      if (dirty) for (const n of V.nodes) { const a = city.get(W.ncity[n.id]), b = junc.get(n.id); let r = null; if (on && road.size) for (const k of n.inn) { const x = road.get(roadKey(k)); if (x) r = { ...r, ...x }; } n.eff = on && (a || b || r) ? { ...sim.cfg, ...a, ...r, ...b } : null; }
      dirty = false;
    };
    const step = sim.step, release = meso._release;
    sim.step = function (dt) { if (this.t - clock >= 1 || this.t < clock) { clock = this.t; L.apply(); } return step.call(this, dt); };
    // a page toggle that changes sim.cfg directly must also reach cars and junctions with their own settings
    L.refresh = () => { dirty = true; speeds(); L.apply(); };
    meso._release = function (c, ...a) { car.delete(c); return release.call(this, c, ...a); }; // ids are used again
    return L;
  }
  return { attach, SETTINGS };
})();
if (typeof module !== 'undefined') module.exports = Layers;
