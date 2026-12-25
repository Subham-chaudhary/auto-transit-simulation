// Supervisor dashboard over a Stats object. Plain DOM and SVG, no libraries.
// const D = Dash.mount(element, ST, {city, onPick, every})  ->  {update(), setCity(id|'all'), destroy()}
// onPick({x,y,edge?|node?,ref?}) when a place is clicked; ref is a vehicle number when the row names one.
const Dash = (() => {
  const CSS = `
.tdash{--d-panel:var(--panel,light-dark(#fff,#18201c));--d-ink:var(--ink,light-dark(#14201a,#eaf1ec));--d-mute:var(--mute,light-dark(#55645b,#a3b3a9));
 --d-line:var(--line,light-dark(#d5ddd7,#33403a));--d-grid:light-dark(#e6ebe7,#27312c);--d-soft:var(--soft,light-dark(#eef3ef,#222d27));--d-sign:var(--sign,#0b5a3a);
 --d-blue:light-dark(#1c6fd0,#3987e5);--d-red:light-dark(#d03b3b,#e66767);--d-amber:light-dark(#b07d00,#c98500);--d-violet:light-dark(#8a4fd0,#9b7ae0);
 --d-good:light-dark(#006c10,#53c556);--d-bad:var(--bad,light-dark(#b3261e,#ff9a90));
 background:var(--d-panel);color:var(--d-ink);font:15px/1.4 Overpass,system-ui,sans-serif;padding:12px;container-type:inline-size;position:relative;min-width:0}
.tdash *{box-sizing:border-box;min-width:0}
.tdash h2{font-size:16px;font-weight:800;margin:0}.tdash h3{font-size:14px;font-weight:600;color:var(--d-mute);margin:10px 0 2px}
.tdash p{margin:4px 0}.tdash .note{font-size:13px;color:var(--d-mute)}
.tdash button,.tdash select,.tdash input{font:600 14px/1.2 Overpass,system-ui,sans-serif;color:var(--d-ink);background:var(--d-soft);border:1px solid var(--d-line);border-radius:8px;min-height:40px;padding:6px 10px}
.tdash button,.tdash select{cursor:pointer}.tdash input{font-weight:400}
.tdash :focus-visible{outline:3px solid var(--d-blue);outline-offset:1px}
.tdash button[aria-pressed=true]{background:var(--d-sign);border-color:var(--d-sign);color:#fff}
.tdash .bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.tdash .head{margin-bottom:8px}.tdash .head h2{font-size:20px;flex:1 1 100%}
.tdash .head select{flex:1 1 130px}
.tdash .cover{background:var(--d-soft);border-radius:8px;padding:8px 10px;font-size:13px;margin:0 0 10px}
.tdash .kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.tdash .kpi{border:1px solid var(--d-line);border-radius:10px;padding:8px 10px}
.tdash .kpi dt{font-size:13px;color:var(--d-mute)}.tdash .kpi dd{margin:0}
.tdash .kpi .v{font-size:26px;font-weight:800;line-height:1.2}.tdash .kpi .u{font-size:13px;font-weight:600;color:var(--d-mute);margin-left:4px}
.tdash .kpi .c{font-size:12.5px;color:var(--d-mute)}.tdash .better{color:var(--d-good);font-weight:600}.tdash .worse{color:var(--d-bad);font-weight:600}
.tdash .grid{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;margin-top:12px}
.tdash section{border:1px solid var(--d-line);border-radius:10px;padding:12px}
.tdash .sh{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;justify-content:space-between;margin-bottom:6px}
.tdash .seg{display:flex;gap:4px}.tdash .seg button{min-height:32px;font-size:13px;padding:4px 8px}
.tdash svg{display:block;width:100%;overflow:visible;font:12px Overpass,system-ui,sans-serif;font-variant-numeric:tabular-nums}
.tdash svg text{fill:var(--d-mute)}.tdash svg text.lab{fill:var(--d-ink);font-weight:600}
.tdash .plot{touch-action:pan-y;border-radius:4px}
.tdash .legend{display:flex;flex-wrap:wrap;gap:2px 14px;font-size:13px;color:var(--d-mute);margin-top:4px}
.tdash .legend span{display:inline-flex;align-items:center;gap:5px}.tdash .legend svg{width:12px;height:12px;flex:none}
.tdash .empty{color:var(--d-mute);background:var(--d-soft);border-radius:8px;padding:18px 12px;text-align:center;font-size:14px}
.tdash .rows{list-style:none;margin:0;padding:0}.tdash .rows li+li{border-top:1px solid var(--d-grid)}
.tdash .rows button{display:block;width:100%;text-align:left;background:none;border:0;border-radius:6px;padding:8px 4px;font-weight:400}
.tdash .rows button:hover,.tdash .ev button:hover{background:var(--d-soft)}
.tdash .rows b{display:block;font-weight:600;overflow-wrap:anywhere}.tdash .rows small{display:block;font-size:13px;color:var(--d-mute)}
.tdash .rows button[aria-current=true]{background:var(--d-soft);box-shadow:inset 3px 0 var(--d-sign)}
.tdash .rk{display:flex;align-items:center;gap:8px;margin:3px 0}.tdash .rk i{height:8px;border-radius:0 4px 4px 0;background:var(--d-blue);flex:none}
.tdash .rk em{font-style:normal;font-size:13px;white-space:nowrap}
.tdash table{width:100%;border-collapse:collapse;font-size:13.5px;font-variant-numeric:tabular-nums}
.tdash th{font-weight:600;color:var(--d-mute);text-align:right;padding:4px 4px;border-bottom:1px solid var(--d-line);vertical-align:bottom;font-size:12.5px}
.tdash td{text-align:right;padding:6px 4px;border-bottom:1px solid var(--d-grid)}.tdash th:first-child,.tdash td:first-child{text-align:left}
.tdash td button{background:none;border:0;padding:0;min-height:28px;text-align:left;text-decoration:underline;text-underline-offset:3px}
.tdash tr[aria-current=true] td{background:var(--d-soft)}
.tdash .wide{display:none}.tdash .slim{display:block;font-size:11.5px}
.tdash .sbar{display:block;height:4px;border-radius:2px;background:var(--d-blue);margin:2px 0 0 auto}
.tdash .filters{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:6px}.tdash .filters select{flex:0 1 190px}.tdash .filters input{flex:1 1 160px}
.tdash .ev{list-style:none;margin:0;padding:0}.tdash .ev li{border-bottom:1px solid var(--d-grid)}
.tdash .ev button{display:grid;grid-template-columns:14px minmax(0,1fr);gap:0 8px;width:100%;text-align:left;background:none;border:0;border-radius:6px;padding:7px 2px;font-weight:400;font-size:14px}
.tdash .ev svg{width:12px;height:12px;margin-top:4px;grid-row:span 2}.tdash .ev small{color:var(--d-mute);font-size:12.5px}
.tdash .more{margin-top:8px}.tdash details>summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-weight:800}.tdash .cover{display:flex;align-items:center;justify-content:space-between;gap:6px}
.tdash .tip{position:absolute;z-index:5;pointer-events:none;background:var(--d-panel);border:1px solid var(--d-line);border-radius:8px;box-shadow:0 4px 16px #0004;padding:7px 10px;font-size:13px;max-width:240px}
.tdash .tip b{font-weight:800}.tdash .tip div{white-space:nowrap}.tdash .tip .t{color:var(--d-mute)}
@container (min-width:560px){.tdash .kpis{grid-template-columns:repeat(3,minmax(0,1fr))}.tdash .head h2{flex:1 1 auto}.tdash .head select{flex:0 0 auto}.tdash .wide{display:table-cell}.tdash .slim{display:none}
 .tdash .ev button{grid-template-columns:14px 170px minmax(0,1fr)}.tdash .ev svg{grid-row:auto}.tdash .ev small{grid-column:2;grid-row:1;margin-top:1px}.tdash .ev span{grid-column:3;grid-row:1}}
@container (min-width:860px){.tdash .kpis{grid-template-columns:repeat(6,minmax(0,1fr))}.tdash .grid{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.tdash .full{grid-column:1/-1}}
`;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v, d = 0) => v == null || !isFinite(v) ? '-' : v.toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d });
  const short = v => v >= 1e5 ? num(v / 1e5, 1) + ' lakh' : v >= 1e4 ? num(v / 1e3, 0) + 'k' : num(v, v < 10 && v % 1 ? 1 : 0);
  const hm = t => (t / 3600 | 0) + ':' + String((t / 60 | 0) % 60).padStart(2, '0');
  const clock = t => { t = Math.max(0, Math.round(t)); const h = t / 3600 | 0, mm = (t / 60 | 0) % 60; return h + ':' + String(mm).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
  const ago = s => s < 90 ? Math.round(s) + ' s' : s < 5400 ? Math.round(s / 60) + ' min' : num(s / 3600, 1) + ' h';
  // event kinds: shape and colour together, so colour is never the only signal
  const KIND = {
    crash: { label: 'Crashes', one: 'Crash', color: 'var(--d-red)', shape: 'cross', types: ['crash'] },
    road: { label: 'Closures and blocked lanes', one: 'Closure', color: 'var(--d-blue)', shape: 'square', types: ['closure', 'lane blocked'] },
    jam: { label: 'Jams started', one: 'Jam', color: 'var(--d-amber)', shape: 'diamond', types: ['jam start'] },
    stop: { label: 'Stuck or flat battery', one: 'Stuck', color: 'var(--d-violet)', shape: 'circle', types: ['stuck', 'flat battery'] },
    change: { label: 'Your changes', one: 'Change', color: 'var(--d-ink)', shape: 'triangle', types: ['change'] },
    other: { label: 'Cleared and reopened', one: 'Cleared', color: 'var(--d-mute)', shape: 'ring', types: ['reopened', 'cleared', 'jam end', 'jam merged'] }
  };
  const kindOf = type => Object.keys(KIND).find(k => KIND[k].types.includes(type)) || 'other';
  function mark(shape, x, y, color, r = 4.5) {
    const s = `fill="${color}"`;
    if (shape === 'cross') return `<path d="M${x - r} ${y - r}L${x + r} ${y + r}M${x + r} ${y - r}L${x - r} ${y + r}" stroke="${color}" stroke-width="2.4" fill="none"/>`;
    if (shape === 'square') return `<rect x="${x - r + .5}" y="${y - r + .5}" width="${2 * r - 1}" height="${2 * r - 1}" ${s}/>`;
    if (shape === 'diamond') return `<path d="M${x} ${y - r - 1}L${x + r + 1} ${y}L${x} ${y + r + 1}L${x - r - 1} ${y}Z" ${s}/>`;
    if (shape === 'triangle') return `<path d="M${x} ${y - r - .5}L${x + r + .5} ${y + r}L${x - r - .5} ${y + r}Z" ${s}/>`;
    if (shape === 'ring') return `<circle cx="${x}" cy="${y}" r="${r - 1}" fill="none" stroke="${color}" stroke-width="2"/>`;
    return `<circle cx="${x}" cy="${y}" r="${r}" ${s}/>`;
  }
  const icon = k => `<svg viewBox="0 0 12 12" aria-hidden="true">${mark(KIND[k].shape, 6, 6, KIND[k].color, 4)}</svg>`;
  function niceMax(v) { if (!(v > 0)) return 1; const p = 10 ** Math.floor(Math.log10(v)); for (const k of [1, 2, 2.5, 4, 5, 8, 10]) if (k * p >= v) return k * p; return 10 * p; }
  function yAxis(max, top, h, left, right, fmt, n = 2) {
    let s = '';
    for (let i = 0; i <= n; i++) {
      const v = max * i / n, y = top + h - h * i / n;
      s += `<line x1="${left}" x2="${right}" y1="${y}" y2="${y}" stroke="var(--d-grid)"/><text x="${left - 6}" y="${y + 4}" text-anchor="end">${fmt(v)}</text>`;
    }
    return s;
  }

  const tip = (text, about) => typeof UI !== 'undefined' ? UI.tip(text, about) : '';

  function mount(root, ST, opt = {}) {
    const doc = root.ownerDocument;
    if (!doc.getElementById('tdash-css')) { const st = doc.createElement('style'); st.id = 'tdash-css'; st.textContent = CSS; doc.head.appendChild(st); }
    const S = { city: opt.city ?? 'all', period: 900, step: 0, road: null, chosen: false, filter: '', text: '', shown: 8, hover: null };
    const el = doc.createElement('div'); el.className = 'tdash'; root.appendChild(el);
    const cityOpts = '<option value="all">All cities</option>' + ST.cities.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('') + '<option value="-1">Highways between cities</option>';
    el.innerHTML = `
<div class="bar head"><h2>Traffic overview</h2>
 <select data-r="city" aria-label="City">${cityOpts}</select>
 <select data-r="period" aria-label="Period"><option value="300">Last 5 minutes</option><option value="900" selected>Last 15 minutes</option><option value="3600">Last hour</option><option value="0">Since the start</option></select>
 <button data-a="csv">Download CSV</button></div>
<div class="cover"><span data-r="cover"></span>${tip('Crashes are only seen where vehicles are simulated in detail: around a followed vehicle or a close view. Elsewhere they are unknown, not zero.', 'crash counting')}</div>
<dl class="kpis" data-r="kpis" style="margin:0"></dl>
<div class="grid">
 <section class="full"><div class="sh"><h2>Speed and vehicles over time</h2><span class="note" data-r="mainnote"></span></div>
  <div class="plot" tabindex="0" role="group" aria-label="Speed and vehicles over time. Use left and right arrow keys to read values." data-c="main"></div><div class="legend" data-r="mainleg"></div></section>
 <section><div class="sh"><h2>Jams now</h2><span class="note" data-r="jamnote"></span></div><div data-r="jams"></div></section>
 <section><div class="sh"><h2>Worst roads</h2>${tip('Ranked by vehicle hours lost in the last 7 to 15 minutes.', 'worst roads')}</div><div data-r="worst"></div></section>
 <details class="full" data-r="rest"><summary>More charts and events</summary><div class="grid">
 <section class="full"><div class="sh"><h2 data-r="evtitle">Events over time</h2><div class="seg" role="group" aria-label="Column width"><button data-a="step" data-v="0" aria-pressed="true">Auto</button><button data-a="step" data-v="300">5 min</button><button data-a="step" data-v="900">15 min</button><button data-a="step" data-v="3600">Hour</button></div></div>
  <div class="plot" tabindex="0" role="group" aria-label="Events in each time step. Use left and right arrow keys to read values." data-c="cols"></div><div class="legend" data-r="colleg"></div></section>
 <section><div class="sh"><h2>Density against flow</h2>${tip('One point per minute for each section of the road. Vehicles are counted in car equivalents: a motorcycle is 0.3.', 'this chart')}</div><select data-r="road" aria-label="Road for the diagram" style="width:100%"></select>
  <div class="plot" tabindex="0" role="group" aria-label="Density against flow. Use arrow keys to step through points." data-c="fd"></div><div class="legend" data-r="fdleg"></div><p class="note" data-r="fdnote"></p></section>
 <section><div class="sh"><h2>Cities compared</h2><span class="note" data-r="cmpnote"></span></div><div data-r="cities" style="overflow-x:auto"></div></section>
 <section class="full" data-r="changebox" hidden><div class="sh"><h2>Before and after your last change</h2><span class="note" data-r="changename"></span></div><div data-r="change"></div></section>
 <section class="full"><div class="sh"><h2>Events</h2><span class="note" data-r="evnote"></span></div>
  <div class="filters"><select data-r="filter" aria-label="Kind of event"><option value="">All kinds</option>${Object.entries(KIND).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select>
   <input type="search" data-r="search" placeholder="Search road, city or vehicle" aria-label="Search events"></div>
  <div data-r="events"></div></section>
</div></details>
</div><div class="tip" data-r="tip" hidden></div>`;
    const R = {}; el.querySelectorAll('[data-r]').forEach(n => R[n.dataset.r] = n);
    const plots = {}; el.querySelectorAll('[data-c]').forEach(n => plots[n.dataset.c] = n);
    R.city.value = String(S.city);
    const cityArg = () => S.city === 'all' ? 'all' : +S.city;
    const windowArg = () => S.period || { from: 0, to: ST.t + 60 };

    // replace content only when it differs, and keep keyboard focus on the same row
    let soft = false, pressed = 0;
    function put(node, html) {
      if (node._h === html) return;
      // a list under the pointer holds still for a few seconds, so the row being tapped does not move away
      if (soft && node.matches(':hover') && node.querySelector('button') && Date.now() - (node._at || 0) < 5000) return;
      node._at = Date.now();
      const f = doc.activeElement, key = f && node.contains(f) ? f.dataset.k : null;
      node.innerHTML = node._h = html;
      if (key != null) node.querySelector(`[data-k="${CSS_ESC(key)}"]`)?.focus({ preventScroll: true });
    }
    const CSS_ESC = s => String(s).replace(/["\\]/g, '\\$&');
    const empty = msg => `<div class="empty">${msg}</div>`;
    const places = new Map();                        // key -> what onPick gets
    const pickKey = (prefix, id, o) => { const k = prefix + id; places.set(k, o); return k; };

    // ---------------- headline figures ----------------
    function tile(label, value, unit, cur, prev, o = {}) {
      let change = o.sub || '';
      if (o.compare !== false) {
        let c;
        if (prev == null || cur == null) c = '';
        else {
          const d = cur - prev, small = Math.abs(d) < (o.eps ?? Math.abs(prev) * .02 + 1e-9);
          if (small) c = 'Same as before';
          else {
            const word = o.good ? (d > 0 === (o.good > 0) ? 'better' : 'worse') : '';
            c = `<span class="${word}">${d > 0 ? '&#9650; up ' : '&#9660; down '}${Math.abs(d) >= 1e4 ? short(Math.abs(d)) : num(Math.abs(d), o.d || 0)}${word ? ', ' + word : ''}</span> ${o.than || 'on the period before'}`;
          }
        }
        change = change && c ? change + '<br>' + c : change || c;
      }
      return `<div class="kpi"><dt>${label}</dt><dd class="v">${value}${unit ? `<span class="u">${unit}</span>` : ''}</dd><dd class="c">${change}</dd></div>`;
    }
    function kpis(s) {
      const p = S.period ? s.previous : null, perH = (f, k) => f && f.seconds ? f[k] * 3600 / f.seconds : null;
      const rate = s.crashRate;
      put(R.kpis,
        tile('Vehicles', short(s.now.vehicles), '', s.vehicles, p && p.vehicles, {}) +
        tile('Average speed', num(s.speed), 'km/h', s.speed, p && p.speed, { good: 1, d: 1, eps: .5 }) +
        tile('Delay per km', num(s.delay), 's', s.delay, p && p.delay, { good: -1, eps: 1 }) +
        tile('Trips per hour', short(perH(s, 'trips') || 0), '', perH(s, 'trips'), p && perH(p, 'trips'), { good: 1 }) +
        tile('Jams now', num(s.now.jams), '', s.jams, p && p.jams, { good: -1, d: 1, eps: .5, than: 'on the average before' }) +
        tile('Crashes seen', s.detailedKm > 0 ? num(s.crashes) : '-', '', perH(s, 'crashes'), p && p.detailedKm > 0 ? perH(p, 'crashes') : null,
          { compare: false, sub: s.detailedKm > 0 ? (s.detailedKm >= 20 ? `${num(rate, rate < 10 ? 1 : 0)} per 1,000 km` : 'Too few km for a rate') : 'Not watched' }));
      const share = s.detailedShare * 100;
      put(R.cover, `<b>Crashes: detail areas only</b>, ${share > 0 && share < .1 ? 'under 0.1' : num(share, share < 10 ? 1 : 0)}% of distance`);
    }

    // ---------------- main chart: two panels on one time axis ----------------
    let main = null;
    function mainChart() {
      const box = plots.main, w = Math.max(240, box.clientWidth), L = 44, Rm = 8;
      const span = !S.period ? ST.t + 60 : Math.max(S.period, 1800), size = span > 4 * 3600 ? 900 : 60;
      const win = !S.period ? { from: 0, to: ST.t + 60 } : span;
      const sp = ST.series('speed', cityArg(), win, size).filter(p => p.seconds >= Math.min(20, size / 3));
      const vh = ST.series('vehicles', cityArg(), win, size).filter(p => p.seconds >= Math.min(20, size / 3));
      put(R.mainnote, size > 60 ? 'Every 15 min' : '');
      if (sp.length < 2) { main = null; put(box, empty(`Collecting data. Lines appear after two minutes of simulated time (now ${clock(ST.t)}).`)); put(R.mainleg, ''); return; }
      const t0 = sp[0].t, t1 = sp[sp.length - 1].t, x = t => L + (w - L - Rm) * (t - t0) / Math.max(1, t1 - t0);
      const vmax = niceMax(Math.max(...sp.map(p => p.v || 0)) * 1.05), nmax = niceMax(Math.max(...vh.map(p => p.v || 0)) * 1.05);
      const H1 = 110, H2 = 66, top1 = 46, top2 = top1 + H1 + 38, H = top2 + H2 + 22;
      const line = (d, max, top, h) => d.map((p, i) => (i ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + (top + h - h * (p.v || 0) / max).toFixed(1)).join('');
      let s = `<svg height="${H}" viewBox="0 0 ${w} ${H}" role="img" aria-label="Average speed ${num(sp[sp.length - 1].v)} km/h and ${num(vh[vh.length - 1]?.v)} vehicles at the latest point">`;
      s += `<text class="lab" x="0" y="11">Average speed, km/h</text><text class="lab" x="0" y="${top2 - 14}">Vehicles on the road</text>`;
      s += yAxis(vmax, top1, H1, L, w - Rm, v => num(v)) + yAxis(nmax, top2, H2, L, w - Rm, short);
      s += `<path d="${line(vh, nmax, top2, H2)}L${x(t1)} ${top2 + H2}L${x(t0)} ${top2 + H2}Z" fill="var(--d-blue)" opacity=".12"/>`;
      s += `<path d="${line(vh, nmax, top2, H2)}" fill="none" stroke="var(--d-blue)" stroke-width="2" stroke-linejoin="round"/>`;
      s += `<path d="${line(sp, vmax, top1, H1)}" fill="none" stroke="var(--d-blue)" stroke-width="2" stroke-linejoin="round"/>`;
      // events: one symbol per kind in each slot about 12 px wide, on their own strip above the plot
      const slot = Math.max(size, (t1 - t0) * 14 / Math.max(1, w - L - Rm)), marks = new Map();
      const c = cityArg();
      const list = ST.events({ since: t0, until: t1 + size, limit: 5000, type: ['crash', 'closure', 'lane blocked', 'change'] })
        .filter(e => c === 'all' || e.type === 'change' || e.city === c);
      for (const e of list) { const k = kindOf(e.type), id = k + ':' + Math.floor((e.t - t0) / slot); const m = marks.get(id); if (m) m.n++; else marks.set(id, { k, t: t0 + (Math.floor((e.t - t0) / slot) + .5) * slot, n: 1 }); }
      for (const m of marks.values()) {
        const row = m.k === 'change' ? 0 : m.k === 'road' ? 1 : 2, X = Math.min(w - Rm - 5, x(m.t)), at = top1 - [26, 16, 6][row];
        if (row < 2) s += `<line x1="${X}" x2="${X}" y1="${at}" y2="${top2 + H2}" stroke="${KIND[m.k].color}" stroke-width="1" stroke-dasharray="${row ? '2 3' : '5 3'}" opacity=".7"/>`;
        s += mark(KIND[m.k].shape, X, at, KIND[m.k].color, 4);
      }
      const step = [60, 120, 300, 600, 900, 1800, 3600, 7200, 14400, 43200].find(v => (t1 - t0) / v <= (w < 420 ? 4 : 7)) || 86400;
      for (let t = Math.ceil(t0 / step) * step; t <= t1; t += step) s += `<text x="${x(t)}" y="${H - 4}" text-anchor="${x(t) - L < 14 ? 'start' : w - Rm - x(t) < 14 ? 'end' : 'middle'}">${hm(t)}</text>`;
      s += `<g class="cur"></g></svg>`;
      put(box, s);
      main = { n: sp.length, x: i => x(sp[i].t), height: H,
        near: px => { let b = 0; for (let i = 1; i < sp.length; i++) if (Math.abs(x(sp[i].t) - px) < Math.abs(x(sp[b].t) - px)) b = i; return b; },
        cursor: i => `<line x1="${x(sp[i].t)}" x2="${x(sp[i].t)}" y1="${top1}" y2="${top2 + H2}" stroke="var(--d-mute)"/><circle cx="${x(sp[i].t)}" cy="${top1 + H1 - H1 * sp[i].v / vmax}" r="4.5" fill="var(--d-blue)" stroke="var(--d-panel)" stroke-width="2"/>`,
        tip: i => {
          const near = list.filter(e => e.t >= sp[i].t && e.t < sp[i].t + size), n = k => near.filter(e => kindOf(e.type) === k).length;
          const ch = near.filter(e => e.type === 'change').map(e => `<div>${esc(e.text)}</div>`).join('');
          return `<div class="t">${clock(sp[i].t)}${sp[i].partial ? ', still filling' : ''}</div><div><b>${num(sp[i].v, 1)}</b> km/h average</div><div><b>${num(vh[i]?.v)}</b> vehicles</div>` +
            (n('crash') ? `<div><b>${n('crash')}</b> crashes seen</div>` : '') + (n('road') ? `<div><b>${n('road')}</b> closures or blocked lanes</div>` : '') + ch;
        } };
      const present = new Set([...marks.values()].map(m => m.k));
      put(R.mainleg, ['crash', 'road', 'change'].filter(k => present.has(k)).map(k => `<span>${icon(k)}${KIND[k].one === 'Crash' ? 'Crash seen' : k === 'road' ? 'Closure or blocked lane' : 'Your change'}</span>`).join(''));
    }

    // ---------------- events per time step, stacked columns ----------------
    let cols = null;
    function colChart() {
      const box = plots.cols, w = Math.max(240, box.clientWidth), L = 36, Rm = 4;
      const span = !S.period ? ST.t + 60 : Math.max(S.period, 3600);
      let size = S.step || (ST.t <= 5400 ? 300 : ST.t <= 6 * 3600 ? 900 : 3600);
      if (span / size > (w - L) / 6) size = 3600;
      put(R.evtitle, 'Events per ' + (size === 3600 ? 'hour' : size / 60 + ' minutes'));
      const data = ST.eventCounts(cityArg(), !S.period ? { from: 0, to: ST.t + 60 } : span, size);
      const keys = ['crash', 'road', 'jam', 'stop'];
      const rows = data.map(d => ({ t: d.t, v: keys.map(k => KIND[k].types.reduce((s, ty) => s + (d.counts[ty] || 0), 0)) }));
      const max = Math.max(0, ...rows.map(r => r.v.reduce((a, b) => a + b, 0)));
      if (!max) { cols = null; put(box, empty(ST.t < 60 ? 'Nothing to show yet.' : 'No crashes, closures, jams or stuck vehicles recorded in this period.')); put(R.colleg, ''); return; }
      const top = 8, H1 = 130, H = top + H1 + 22, nmax = niceMax(max), N = Math.max(rows.length, Math.min(12, Math.floor((w - L) / 40))), bw = (w - L - Rm) / N;
      const cw = Math.min(28, Math.max(2, bw - 3));
      let s = `<svg height="${H}" viewBox="0 0 ${w} ${H}" role="img" aria-label="Stacked columns of events">` + yAxis(nmax, top, H1, L, w - Rm, v => short(Math.round(v)), nmax < 2 ? 1 : 2);
      rows.forEach((r, i) => {
        const x = L + bw * i + (bw - cw) / 2;
        let y = top + H1;
        const lastK = r.v.reduce((l, v, k) => v ? k : l, -1);
        r.v.forEach((v, k) => {
          if (!v) return;
          const h = Math.max(2, H1 * v / nmax), gap = y < top + H1 ? 2 : 0, hh = Math.max(1, h - gap), yy = y - h, rr = k === lastK ? Math.min(4, cw / 2, hh) : 0;
          s += `<path d="M${x} ${yy + hh}V${yy + rr}q0 ${-rr} ${rr} ${-rr}h${cw - 2 * rr}q${rr} 0 ${rr} ${rr}V${yy + hh}Z" fill="${KIND[keys[k]].color}"/>`;
          y = yy;
        });
      });
      const every = Math.max(1, Math.ceil(56 / bw));
      rows.forEach((r, i) => { if (i % every === 0) s += `<text x="${L + bw * i + bw / 2}" y="${H - 4}" text-anchor="middle">${hm(r.t)}</text>`; });
      s += '<g class="cur"></g></svg>';
      put(box, s);
      cols = { n: rows.length, x: i => L + bw * i + bw / 2, height: H,
        near: px => Math.max(0, Math.min(rows.length - 1, Math.floor((px - L) / bw))),
        cursor: i => `<rect x="${L + bw * i}" y="${top}" width="${bw}" height="${H1}" fill="var(--d-ink)" opacity=".07"/>`,
        tip: i => `<div class="t">${clock(rows[i].t)} to ${clock(rows[i].t + size)}${rows[i].t + size > ST.t ? ', still filling' : ''}</div>` +
          keys.map((k, j) => `<div><b>${rows[i].v[j]}</b> ${KIND[k].label.toLowerCase()}</div>`).join('') };
      put(R.colleg, keys.map(k => `<span>${icon(k)}${KIND[k].label}${k === 'crash' ? ' seen' : ''}</span>`).join(''));
    }

    // ---------------- jams and worst roads ----------------
    function jams() {
      const all = ST.jams(cityArg()), list = all.slice(0, 6);
      put(R.jamnote, all.length ? `${all.length} now, longest first` : '');
      put(R.jams, !list.length ? empty('No jams now. A jam is a road under 35% of free speed and more than 60% full for a minute.')
        : '<ul class="rows">' + list.map(j => {
          const k = pickKey('j', j.id, { x: j.x, y: j.y, edge: j.edge });
          return `<li><button data-a="pick" data-k="${k}"><b>${esc(j.road)}</b><small>${esc(j.cityName)}. ${ago(j.age)} old, ${num(j.metres)} m of road, ${j.worstSpeedShare < .015 ? 'slowest part at a standstill' : 'slowest part at ' + num(j.worstSpeedShare * 100) + '% of free speed'}</small></button></li>`;
        }).join('') + '</ul>' + (all.length > list.length ? `<p class="note">${all.length - list.length} smaller jams not listed.</p>` : ''));
    }
    let worst = [];
    function worstList() {
      worst = ST.worstRoads(6, cityArg());
      if (!worst.length) { put(R.worst, empty('No delay measured yet.')); return; }
      const max = worst[0].lostHours || 1;
      put(R.worst, '<ul class="rows">' + worst.map((r, i) => {
        const k = pickKey('w', r.edge, { x: r.x, y: r.y, edge: r.edge });
        return `<li><button data-a="road" data-k="${k}" data-e="${r.edge}" aria-current="${S.road === r.edge}"><b>${i + 1}. ${esc(r.road)}</b><span class="rk"><i style="width:${Math.max(2, 58 * r.lostHours / max)}%"></i><em>${num(r.lostHours, r.lostHours < 10 ? 1 : 0)} h</em></span><small>${S.city === 'all' ? esc(r.cityName) + '. ' : ''}${num(r.speed)} km/h where free is ${num(r.free)}</small></button></li>`;
      }).join('') + '</ul>');
    }

    // ---------------- density against flow ----------------
    let fd = null;
    function fdChart() {
      // until a road is chosen, show the worst road that is slowest against its free speed: the one most likely to show a breakdown
      if (worst.length && (S.road == null || !S.chosen && !worst.some(r => r.edge === S.road))) S.road = worst.reduce((a, b) => b.speed / b.free < a.speed / a.free ? b : a).edge;
      const box = plots.fd;
      if (S.road == null) { fd = null; put(R.road, '<option>No road yet</option>'); put(box, empty('The diagram appears once there is traffic to measure.')); put(R.fdnote, ''); put(R.fdleg, ''); return; }
      const r = ST.road(S.road);
      const opts = worst.map(o => [o.edge, o.road + ' (' + o.cityName + ')']);
      if (!opts.some(o => o[0] === S.road)) opts.unshift([S.road, r.road + ' (' + r.cityName + ')']);
      if (doc.activeElement !== R.road) { put(R.road, opts.map(o => `<option value="${o[0]}">${esc(o[1])}</option>`).join('')); R.road.value = String(S.road); }
      const P = r.points;
      put(R.fdnote, '');
      if (!P.length) { fd = null; put(box, empty('Collecting points for this road. The first ones appear after one minute of simulated time.')); put(R.fdleg, ''); return; }
      const w = Math.max(240, box.clientWidth), L = 44, Rm = 10, top = 22, H1 = 190, H = top + H1 + 36;
      const xmax = niceMax(Math.max(100, ...P.map(p => p.density)) * 1.02), ymax = niceMax(Math.max(100, ...P.map(p => p.flow)) * 1.08);
      const x = v => L + (w - L - Rm) * v / xmax, y = v => top + H1 - H1 * v / ymax;
      let s = `<svg height="${H}" viewBox="0 0 ${w} ${H}" role="img" aria-label="Scatter of flow against density, ${P.length} points">`;
      s += `<rect x="${x(r.crowdedDensity)}" y="${top}" width="${x(xmax) - x(r.crowdedDensity)}" height="${H1}" fill="var(--d-red)" opacity=".1"/><line x1="${x(r.crowdedDensity)}" x2="${x(r.crowdedDensity)}" y1="${top}" y2="${top + H1}" stroke="var(--d-red)" stroke-dasharray="4 3"/>`;
      s += `<text class="lab" x="${x(r.crowdedDensity) + 5}" y="${top + 12}">Over 60% full</text>`;
      s += yAxis(ymax, top, H1, L, w - Rm, short, 4) + `<text class="lab" x="0" y="11">Flow, cars per hour per lane</text>`;
      for (let i = 0; i <= 4; i++) s += `<text x="${x(xmax * i / 4)}" y="${top + H1 + 15}" text-anchor="${i === 4 ? 'end' : 'middle'}">${num(xmax * i / 4)}</text>`;
      s += `<text class="lab" x="${w - Rm}" y="${H - 4}" text-anchor="end">Density, cars per km per lane</text>`;
      for (const p of P) s += p.broken ? mark('triangle', Math.round(x(p.density) * 10) / 10, Math.round(y(p.flow) * 10) / 10, 'var(--d-red)', 4) : `<circle cx="${x(p.density).toFixed(1)}" cy="${y(p.flow).toFixed(1)}" r="3.5" fill="var(--d-blue)" opacity=".6"/>`;
      s += '<g class="cur"></g></svg>';
      put(box, s);
      const order = P.map((_, i) => i).sort((a, b) => P[a].density - P[b].density || P[a].flow - P[b].flow);
      fd = { n: order.length, x: i => x(P[order[i]].density), y: i => y(P[order[i]].flow), height: H,
        near: (px, py) => { let b = 0, bd = 1e9; order.forEach((j, i) => { const d = (x(P[j].density) - px) ** 2 + (y(P[j].flow) - py) ** 2; if (d < bd) { bd = d; b = i; } }); return b; },
        cursor: i => { const p = P[order[i]]; return `<circle cx="${x(p.density)}" cy="${y(p.flow)}" r="8" fill="none" stroke="var(--d-ink)" stroke-width="2"/>`; },
        tip: i => { const p = P[order[i]]; return `<div class="t">${clock(p.t)}, ${p.broken ? 'broken down' : 'moving'}</div><div><b>${num(p.density)}</b> cars per km per lane</div><div><b>${num(p.flow)}</b> cars per hour per lane</div><div><b>${num(p.speed)}</b> km/h</div>`; } };
      const best = P.reduce((a, p) => p.flow > a.flow ? p : a, P[0]), broke = P.filter(p => p.broken).length;
      put(R.fdleg, `<span><svg viewBox="0 0 12 12"><circle cx="6" cy="6" r="4" fill="var(--d-blue)"/></svg>Moving</span><span><svg viewBox="0 0 12 12">${mark('triangle', 6, 6, 'var(--d-red)', 4)}</svg>Broken down, under 35% of free speed (${broke})</span><span>Best flow ${num(best.flow)} at density ${num(best.density)}</span>`);
    }

    // ---------------- cities and changes ----------------
    function cities() {
      const win = windowArg();
      const rows = [...ST.cities.map(c => ({ id: c.id, name: c.name })), { id: -1, name: 'Between cities' }].map(c => ({ ...c, s: ST.summary(c.id, win) }));
      const vmax = Math.max(1, ...rows.map(r => r.s.speed || 0));
      put(R.cmpnote, '');
      put(R.cities, `<table><thead><tr><th scope="col">City</th><th scope="col" class="wide">Vehicles</th><th scope="col">Speed km/h</th><th scope="col">Delay s/km</th><th scope="col">Jams</th><th scope="col">Crashes seen</th><th scope="col" class="wide">Per 1,000 watched km</th></tr></thead><tbody>` +
        rows.map(({ id, name, s }) => `<tr aria-current="${String(S.city) === String(id)}"><td><button data-a="city" data-k="c${id}" data-v="${id}">${esc(name)}</button></td><td class="wide">${short(s.vehicles || 0)}</td><td>${num(s.speed)}<i class="sbar" style="width:${36 * (s.speed || 0) / vmax}px"></i></td><td>${num(s.delay)}</td><td>${num(s.now.jams)}</td><td>${s.detailedKm > 0 ? num(s.crashes) : '<span class="note">not seen</span>'}${s.detailedKm >= 20 ? `<span class="slim note">${num(s.crashRate, s.crashRate < 10 ? 1 : 0)} per 1,000 km</span>` : ''}</td><td class="wide">${s.detailedKm >= 20 ? num(s.crashRate, s.crashRate < 10 ? 1 : 0) : '<span class="note">-</span>'}</td></tr>`).join('') + '</tbody></table>');
    }
    function changes() {
      const m = ST.marks[ST.marks.length - 1];
      R.changebox.hidden = !m;
      if (!m) return;
      put(R.changename, `${esc(m.name)}, at ${clock(m.t)}`);
      const c = ST.compare(m, cityArg());
      if (!c.enough) { put(R.change, empty('Waiting for at least a minute after the change.')); return; }
      const row = (label, k, d, good) => {
        if (k === 'crashRate' && (c.a.detailedKm < 20 || c.b.detailedKm < 20)) return `<tr><td>${label}</td><td colspan="3"><span class="note">Too few watched km to compare</span></td></tr>`;
        const x = c.diff[k], p = x.pct;
        const word = x.change == null || Math.abs(p ?? 0) < 2 ? 'about the same' : good ? (x.change > 0 === good > 0 ? 'better' : 'worse') : x.change > 0 ? 'higher' : 'lower';
        return `<tr><td>${label}</td><td>${num(x.a, d)}</td><td>${num(x.b, d)}</td><td><span class="${word === 'better' || word === 'worse' ? word : ''}">${p == null ? '-' : (p > 0 ? '+' : '') + num(p) + '%'} ${word}</span></td></tr>`;
      };
      put(R.change, `<table><thead><tr><th scope="col">Measure</th><th scope="col">Before</th><th scope="col">After</th><th scope="col">Change</th></tr></thead><tbody>` +
        row('Average speed, km/h', 'speed', 1, 1) + row('Delay, s per km', 'delay', 0, -1) + row('Jams at a time', 'jams', 1, -1) + row('Trips finished per hour', 'trips', 0, 1) + row('Crashes per 1,000 watched km', 'crashRate', 0, -1) +
        `</tbody></table><p class="note">${ago(c.a.seconds)} before against ${ago(c.b.seconds)} after. Other things change over time too, so this does not prove the change caused it.</p>`);
    }

    // ---------------- event table ----------------
    function events() {
      const f = { limit: S.shown + 1, text: S.text };
      if (S.filter) f.type = KIND[S.filter].types;
      if (S.city !== 'all') f.city = +S.city;
      const list = ST.events(f), more = list.length > S.shown;
      const d = ST.dropped;
      put(R.evnote, d.events ? `Newest first. ${num(d.events)} older events were dropped to save memory.` : 'Newest first, times since the start');
      put(R.events, !list.length ? empty(S.text || S.filter ? 'No event matches this search.' : 'No events yet.')
        : '<ul class="ev">' + list.slice(0, S.shown).map(e => {
          const k = kindOf(e.type);
          const key = pickKey('e', e.id, e.x == null ? null : { x: e.x, y: e.y, ...(e.node != null ? { node: e.node } : { edge: e.edge }), ...(e.vehicles && e.vehicles[0] ? { ref: e.vehicles[0] } : {}) });
          return `<li><button data-a="pick" data-k="${key}">${icon(k)}<span>${esc(e.text)}</span><small>${clock(e.t)}, ${esc(e.city < 0 && e.type !== 'change' ? 'Between cities' : e.cityName)}</small></button></li>`;
        }).join('') + '</ul>' + (more ? '<button class="more" data-a="more" data-k="more">Show more</button>' : ''));
    }

    // ---------------- reading values ----------------
    const charts = { main: () => main, cols: () => cols, fd: () => fd };
    function showTip(name, i, px, py) {
      const c = charts[name](); if (!c) return hideTip();
      i = Math.max(0, Math.min(c.n - 1, i));
      const box = plots[name], g = box.querySelector('.cur'); if (g) g.innerHTML = c.cursor(i);
      const html = c.tip(i); if (R.tip._h !== html) R.tip.innerHTML = R.tip._h = html;
      R.tip.hidden = false;
      const a = box.getBoundingClientRect(), b = el.getBoundingClientRect();
      const X = a.left - b.left + c.x(i), Y = a.top - b.top + (c.y ? c.y(i) : 30);
      let left = X + 12; if (left + R.tip.offsetWidth > el.clientWidth - 4) left = X - 12 - R.tip.offsetWidth;
      R.tip.style.left = Math.max(4, left) + 'px'; R.tip.style.top = Math.max(0, Y - 10) + 'px';
      S.hover = { name, i };
    }
    function hideTip() {
      R.tip.hidden = true; if (S.hover) { const g = plots[S.hover.name].querySelector('.cur'); if (g) g.innerHTML = ''; } S.hover = null;
    }
    for (const [name, box] of Object.entries(plots)) {
      const move = ev => { const c = charts[name](); if (!c) return; const a = box.getBoundingClientRect(); showTip(name, c.near(ev.clientX - a.left, ev.clientY - a.top)); };
      box.addEventListener('pointermove', move); box.addEventListener('pointerdown', move);
      box.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hideTip(); });
      box.addEventListener('focus', () => { const c = charts[name](); if (c && box.matches(':focus-visible')) showTip(name, c.n - 1); });
      box.addEventListener('blur', hideTip);
      box.addEventListener('keydown', ev => {
        const c = charts[name](); if (!c) return;
        const i = S.hover && S.hover.name === name ? S.hover.i : c.n - 1;
        const to = ev.key === 'ArrowLeft' || ev.key === 'ArrowDown' ? i - 1 : ev.key === 'ArrowRight' || ev.key === 'ArrowUp' ? i + 1 : ev.key === 'Home' ? 0 : ev.key === 'End' ? c.n - 1 : null;
        if (ev.key === 'Escape') return hideTip();
        if (to == null) return;
        ev.preventDefault(); showTip(name, to);
      });
    }

    function update() {
      if (!el.clientWidth) return;                    // hidden: nothing to draw
      places.clear();
      const s = ST.summary(cityArg(), windowArg());
      kpis(s); mainChart(); colChart(); jams(); worstList(); fdChart(); cities(); changes(); events();
      if (S.hover) showTip(S.hover.name, S.hover.i);
    }
    el.addEventListener('click', ev => {
      const b = ev.target.closest('[data-a]'); if (!b) return;
      const a = b.dataset.a;
      if (a === 'pick' || a === 'road') {
        if (a === 'road') { S.road = +b.dataset.e; S.chosen = true; }
        const p = places.get(b.dataset.k);
        if (a === 'pick' && p && p.edge != null) { S.road = p.edge; S.chosen = true; }
        if (p) opt.onPick?.(p);
        update();
      } else if (a === 'city') { S.city = b.dataset.v; R.city.value = S.city; S.road = null; S.chosen = false; update(); }
      else if (a === 'more') { S.shown += 17; update(); }
      else if (a === 'step') { S.step = +b.dataset.v; el.querySelectorAll('[data-a=step]').forEach(x => x.setAttribute('aria-pressed', x === b)); update(); }
      else if (a === 'csv') download();
    });
    function download() {
      const q = v => /[",\n]/.test(v = String(v)) ? '"' + v.replace(/"/g, '""') + '"' : v;
      for (const kind of ['minutes', 'events']) {
        const url = URL.createObjectURL(new Blob([ST.exportRows(kind).map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' }));
        const a = doc.createElement('a'); a.href = url; a.download = `traffic-${kind}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    }
    R.city.onchange = () => { S.city = R.city.value; S.road = null; S.chosen = false; hideTip(); update(); };
    R.period.onchange = () => { S.period = +R.period.value; hideTip(); update(); };
    R.road.onchange = () => { S.road = +R.road.value; S.chosen = true; R.road.blur(); R.road.focus(); update(); };
    R.rest.addEventListener('toggle', () => update());
    R.filter.onchange = () => { S.filter = R.filter.value; S.shown = 8; update(); };
    R.search.oninput = () => { S.text = R.search.value; S.shown = 8; events(); };

    let width = 0;
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (el.clientWidth !== width) { width = el.clientWidth; update(); } }) : null;
    ro?.observe(el);
    el.addEventListener('pointerdown', () => { pressed = Date.now(); });
    for (const k of ['pointerup', 'pointercancel']) doc.addEventListener(k, () => { setTimeout(() => { pressed = 0; }, 80); });
    const timer = setInterval(() => { if (Date.now() - pressed < 3000) return; soft = true; try { update(); } finally { soft = false; } }, opt.every || 1000);
    update();
    return { update, el, setCity(c) { S.city = String(c); R.city.value = S.city; S.road = null; S.chosen = false; update(); },
      destroy() { clearInterval(timer); ro?.disconnect(); el.remove(); } };
  }
  return { mount };
})();
if (typeof module !== 'undefined') module.exports = Dash;
