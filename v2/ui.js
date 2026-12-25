// Shared pieces of the interface: line icons, the "i" tips, the two-times text and the phone sheet. No page state.
const UI = (() => {
  // ---------- icons: 24 by 24 line drawings, painted in the current text colour
  const P = {
    car: 'M5 11l1.6-4.4A2 2 0 0 1 8.5 5h7a2 2 0 0 1 1.9 1.6L19 11M4 11h16v6H4zM7 17v2M17 17v2M7.5 14h.01M16.5 14h.01',
    auto: 'M4 17V9a4 4 0 0 1 4-4h6l6 8v4M4 13h15M9 5v8M7 19a1.5 1.5 0 1 0 .01 0M17 19a1.5 1.5 0 1 0 .01 0',
    bus: 'M5 4h14v13H5zM5 11h14M8 17v3M16 17v3M8 14h.01M16 14h.01',
    truck: 'M3 6h11v11H3zM14 10h4l3 3v4h-7M7 19a1.5 1.5 0 1 0 .01 0M17 19a1.5 1.5 0 1 0 .01 0',
    bike: 'M5.5 19a3 3 0 1 0 .01 0M18.5 19a3 3 0 1 0 .01 0M5.5 16l4-6h5l4 6M13 6h3l2 9',
    radio: 'M12 12h.01M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8',
    road: 'M8 3L4 21M16 3l4 18M12 4v3M12 11v3M12 18v3',
    city: 'M3 21h18M5 21V9h6v12M11 21V3h8v18M8 13h.01M15 7h.01M15 11h.01M15 15h.01',
    route: 'M6 19a2 2 0 1 0 .01 0M18 5a2 2 0 1 0 .01 0M8 19h8a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h8',
    walk: 'M13 4h.01M10 21l2-6 3 3v3M12 15l1-6-4 2v3M13 9l3 4h2',
    replay: 'M4 12a8 8 0 1 0 2.4-5.7M4 4v5h5M10 9l5 3-5 3z',
    plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', close: 'M6 6l12 12M18 6L6 18',
    swap: 'M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4',
    all: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
    follow: 'M12 8a4 4 0 1 0 .01 0M12 2v3M12 19v3M2 12h3M19 12h3',
    layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
    pause: 'M8 5v14M16 5v14', play: 'M7 4l13 8-13 8z', send: 'M4 12h15M13 6l6 6-6 6',
    wheel: 'M12 3a9 9 0 1 0 .01 0M12 10a2 2 0 1 0 .01 0M3.5 10.5L10 12M20.5 10.5L14 12M12 14v7',
    bolt: 'M13 2L4 14h7l-1 8 9-12h-7z', food: 'M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-3 2-4 6-3 10h3',
    park: 'M5 4h14v16H5zM10 16V8h3a2.5 2.5 0 0 1 0 5h-3',
    pin: 'M12 21c-5-6-7-9-7-12a7 7 0 0 1 14 0c0 3-2 6-7 12zM12 9h.01',
    flag: 'M5 21V4h13l-3 4 3 4H5', skip: 'M5 5l9 7-9 7zM18 5v14', turn: 'M8 20V9a4 4 0 0 1 8 0v7M12 13l4 4 4-4',
    side: 'M4 3v18M10 12h10M14 8l-4 4 4 4', hurry: 'M4 6l7 6-7 6M13 6l7 6-7 6',
    record: 'M12 5a7 7 0 1 0 .01 0M12 10a2 2 0 1 0 .01 0', save: 'M5 4h12l2 2v14H5zM8 4v5h7V4M8 20v-6h8v6',
    block: 'M12 3a9 9 0 1 0 .01 0M5.6 5.6l12.8 12.8', lane: 'M4 9h16v6H4zM7 9l4 6M13 9l4 6',
    broom: 'M19 4l-8 8M8 11l5 5-4 5-6-6z', chart: 'M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-7',
    search: 'M11 4a7 7 0 1 0 .01 0M16 16l5 5', undo: 'M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10'
  };
  const css = document.createElement('style');
  css.textContent = '[data-ic]::before{content:"";display:inline-block;width:18px;height:18px;flex:none;background:currentColor;-webkit-mask:var(--ic) center/contain no-repeat;mask:var(--ic) center/contain no-repeat}' +
    Object.entries(P).map(([k, d]) => `[data-ic=${k}]{--ic:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='${d.replace(/ /g, '%20')}'/%3E%3C/svg%3E")}`).join('');
  document.head.append(css);

  // ---------- tips. One floating box; each button points at its own hidden text for screen readers.
  const make = (tag, props) => Object.assign(document.createElement(tag), props);
  const store = make('div', { id: 'tipstore', hidden: true }), box = make('div', { id: 'tipbox', hidden: true });
  box.setAttribute('aria-hidden', 'true');
  document.body.append(store, box);
  const ids = new Map(), attr = s => String(s).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
  function idFor(text) {
    let id = ids.get(text);
    if (!id) { id = 'tip' + ids.size; ids.set(text, id); const d = make('div', { id, textContent: text }); d.setAttribute('role', 'tooltip'); store.append(d); }
    return id;
  }
  const tip = (text, about) => `<button type="button" class="tipb" aria-label="About ${attr(about || 'this')}" aria-expanded="false" aria-describedby="${idFor(text)}"></button>`;
  function upgrade(root = document) {
    for (const el of root.querySelectorAll('[data-tip]')) el.outerHTML = tip(el.dataset.tip, el.dataset.about);
  }
  let open = null, pinned = false, timer = 0;
  function show(b) {
    clearTimeout(timer);
    if (open && open !== b) open.setAttribute('aria-expanded', 'false');
    open = b; b.setAttribute('aria-expanded', 'true');
    box.textContent = document.getElementById(b.getAttribute('aria-describedby')).textContent; box.hidden = false;
    box.style.left = box.style.top = '0px';
    const r = b.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, W = document.documentElement.clientWidth, H = innerHeight;
    const below = r.bottom - 6 + h <= H - 8;
    box.style.left = Math.max(8, Math.min(W - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    box.style.top = Math.max(8, below ? r.bottom - 6 : r.top + 6 - h) + 'px';
  }
  function hide() { clearTimeout(timer); if (!open) return; open.setAttribute('aria-expanded', 'false'); open = null; pinned = false; box.hidden = true; }
  const later = () => { clearTimeout(timer); if (!pinned) timer = setTimeout(hide, 150); };
  const of = e => e.target.closest?.('.tipb');
  document.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse') return; const b = of(e); if (b) show(b); else if (e.target === box) clearTimeout(timer); });
  document.addEventListener('pointerout', e => { if (e.pointerType === 'mouse' && (of(e) || e.target === box)) later(); });
  document.addEventListener('focusin', e => { const b = of(e); if (b && b.matches(':focus-visible')) show(b); });
  document.addEventListener('focusout', e => { if (of(e) && of(e) === open) hide(); });
  document.addEventListener('click', e => {
    const b = of(e); if (!b) { if (e.target !== box) hide(); return; }
    e.preventDefault(); e.stopPropagation();
    if (open === b && pinned) hide(); else { show(b); pinned = true; }
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && open) { e.stopPropagation(); hide(); } }, true);
  // a tip stays with its button: close it when that button moves or goes
  document.addEventListener('scroll', hide, true); addEventListener('resize', hide);
  setInterval(() => { if (open && !open.offsetParent) hide(); }, 500);

  // ---------- how long the viewer really waits for something that takes `sec` in the simulation
  // rate: simulated seconds per real second (0 when paused); format: seconds to words
  function wait(sec, rate, format) {
    if (!(sec > 0) || !isFinite(sec)) return '';
    if (!rate) return 'paused';
    if (Math.abs(rate - 1) < .1 || sec / rate < 1) return '';
    return 'about ' + format(sec / rate) + ' at ' + (rate < 10 ? +rate.toFixed(1) : Math.round(rate)) + '×';
  }

  // ---------- phone sheet: peek, half, full. Dragged by the grabber, or stepped with a click or the arrow keys.
  const app = document.getElementById('app'), grab = document.getElementById('grab'), STATES = ['peek', 'half', 'full'];
  const NAMES = { peek: 'small', half: 'half', full: 'tall' };
  let state = 'half';
  function sheet(s) {
    if (!s) return state;
    state = s; app.style.removeProperty('--sheet'); app.dataset.sheet = s;
    grab.setAttribute('aria-label', 'Panel height: ' + NAMES[s] + '. Change');
    if (s === 'peek') app.querySelector('aside').scrollTop = 0;
  }
  const next = () => sheet(state === 'half' ? 'full' : state === 'full' ? 'peek' : 'half');
  let drag = null, dragged = false;
  grab.addEventListener('pointerdown', e => { dragged = false; drag = { y: e.clientY, h: app.querySelector('aside').offsetHeight, at: 0 }; grab.setPointerCapture(e.pointerId); });
  grab.addEventListener('pointermove', e => {
    if (!drag || Math.abs(e.clientY - drag.y) < 6 && !dragged) return;
    dragged = true; drag.at = Math.max(100, Math.min(app.offsetHeight - 132, drag.h + drag.y - e.clientY));
    app.style.setProperty('--sheet', drag.at + 'px');
  });
  const drop = () => {
    if (drag && dragged) {
      const H = app.offsetHeight, at = { peek: 150, half: H * .52, full: H - 132 };
      sheet(STATES.reduce((a, b) => Math.abs(at[b] - drag.at) < Math.abs(at[a] - drag.at) ? b : a));
    }
    drag = null;
  };
  grab.addEventListener('pointerup', drop); grab.addEventListener('pointercancel', drop);
  grab.addEventListener('click', () => { if (dragged) dragged = false; else next(); });
  grab.addEventListener('keydown', e => {
    const d = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0; if (!d) return;
    e.preventDefault(); sheet(STATES[Math.max(0, Math.min(2, STATES.indexOf(state) + d))]);
  });
  sheet('half');

  // ---------- "More" buttons under long lists: the list shows its first rows until asked
  document.addEventListener('click', e => {
    const b = e.target.closest?.('button[data-more]'); if (!b) return;
    const list = document.getElementById(b.dataset.more), all = list.classList.toggle('all');
    b.textContent = all ? 'Less' : 'More'; b.setAttribute('aria-expanded', all);
  });

  upgrade();
  return { tip, upgrade, wait, sheet };
})();
