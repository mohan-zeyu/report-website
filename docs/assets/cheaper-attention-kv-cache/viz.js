/* Cheaper Attention on KV Cache: interactive figures.
   Each figure is a <div class="viz" data-viz="name">; VIZ[name](fig) draws it. */
(() => {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- helpers ---------- */
  function h(tag, attrs = {}, text) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function s(parent, tag, attrs = {}) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'text') e.textContent = v; else e.setAttribute(k, v);
    }
    if (parent) parent.appendChild(e);
    return e;
  }
  const txt = (p, x, y, str, cls = 't', anchor = 'start') => s(p, 'text', { x, y, class: cls, 'text-anchor': anchor, text: str });
  function canvas(stage, w, hgt, label) {
    const e = s(null, 'svg', { viewBox: `0 0 ${w} ${hgt}`, role: 'img', 'aria-label': label || '' });
    stage.appendChild(e);
    return e;
  }
  function rng(seed) {                       // mulberry32: a small seeded generator
    return () => {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  const ease = p => p < .5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
  /* animate numeric attributes of an element to new values */
  function tween(el, to, ms = 420) {
    const from = {};
    for (const k in to) from[k] = parseFloat(el.getAttribute(k)) || 0;
    cancelAnimationFrame(el._tw);
    if (REDUCED) { for (const k in to) el.setAttribute(k, to[k]); return; }
    const t0 = performance.now();
    const step = now => {
      const p = ease(Math.min(1, (now - t0) / ms));
      for (const k in to) el.setAttribute(k, from[k] + (to[k] - from[k]) * p);
      if (p < 1) el._tw = requestAnimationFrame(step);
    };
    el._tw = requestAnimationFrame(step);
  }
  function setCls(el, cls) { if (el.getAttribute('class') !== cls) el.setAttribute('class', cls); }

  /* a figure frame: header with number, title and controls; stage; status; caption */
  function frame(el) {
    const caption = [...el.children];
    el.textContent = '';
    const head = h('div', { class: 'viz-head' });
    const titles = h('div', { class: 'viz-titles' });
    if (el.dataset.num) titles.append(h('span', { class: 'viz-num' }, 'Figure ' + el.dataset.num));
    titles.append(h('span', { class: 'viz-title' }, el.dataset.title || ''));
    const ctr = h('div', { class: 'viz-controls' });
    head.append(titles, ctr);
    const stage = h('div', { class: 'viz-stage' });
    const status = h('div', { class: 'viz-status', 'aria-live': 'polite' });
    el.append(head, stage, status);
    if (caption.length) {
      const cap = h('div', { class: 'viz-caption' });
      caption.forEach(c => cap.append(c));
      el.append(cap);
    }
    return { el, ctr, stage, status: html => { status.innerHTML = html; } };
  }
  function btn(ctr, label, fn, cls = '') {
    const b = h('button', { type: 'button', class: 'btn ' + cls }, label);
    b.addEventListener('click', fn);
    ctr.append(b);
    return b;
  }
  function seg(ctr, opts, value, fn, label) {
    const g = h('div', { class: 'seg', role: 'group', 'aria-label': label || '' });
    const bs = opts.map(([v, l]) => {
      const b = h('button', { type: 'button', class: 'btn' }, l);
      b.addEventListener('click', () => { set(v); fn(v); });
      g.append(b);
      return [v, b];
    });
    function set(v) { bs.forEach(([bv, b]) => { b.classList.toggle('on', bv === v); b.setAttribute('aria-pressed', bv === v); }); }
    set(value);
    ctr.append(g);
    return { set };
  }
  function slider(ctr, { label, min, max, step = 1, value, fmt = String, oninput }) {
    const wrap = h('label', { class: 'slider' });
    const inp = h('input', { type: 'range', min, max, step, value });
    const out = h('span', { class: 'slider-val' }, fmt(value));
    inp.addEventListener('input', () => { out.textContent = fmt(+inp.value); oninput(+inp.value); });
    wrap.append(h('span', {}, label), inp, out);
    ctr.append(wrap);
    return inp;
  }
  /* a stepping loop that runs only while the figure is on screen */
  function looper(root, stepFn, ms) {
    let id = null;
    const api = {
      playing: false, userPaused: REDUCED, onchange: null,
      play() { if (id) return; id = setInterval(() => { if (stepFn() === false) api.pause(); }, ms); api.playing = true; api.onchange && api.onchange(); },
      pause() { clearInterval(id); id = null; api.playing = false; api.onchange && api.onchange(); },
    };
    new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { if (!api.userPaused) api.play(); } else api.pause();
    }), { threshold: .3 }).observe(root);
    return api;
  }
  function playButtons(ctr, loop, { step, reset } = {}) {
    const p = btn(ctr, 'Play', () => {
      if (loop.playing) { loop.userPaused = true; loop.pause(); } else { loop.userPaused = false; loop.play(); }
    }, 'primary');
    loop.onchange = () => { p.textContent = loop.playing ? 'Pause' : 'Play'; };
    if (step) btn(ctr, 'Step', () => { loop.userPaused = true; loop.pause(); step(); });
    if (reset) btn(ctr, 'Reset', reset);
  }
  const fmtTokens = n => n >= 1048576 ? (n / 1048576) + 'M' : n >= 1024 ? (n / 1024) + 'K' : String(n);
  function fmtBytes(b) {
    const u = [['TiB', 2 ** 40], ['GiB', 2 ** 30], ['MiB', 2 ** 20], ['KiB', 2 ** 10]];
    for (const [name, size] of u) if (b >= size) { const v = b / size; return (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)) + ' ' + name; }
    return Math.round(b) + ' B';
  }
  function fmtFlop(f) {
    const u = [['EFLOP', 1e18], ['PFLOP', 1e15], ['TFLOP', 1e12], ['GFLOP', 1e9]];
    for (const [name, size] of u) if (f >= size) { const v = f / size; return (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)) + ' ' + name; }
    return f.toExponential(1) + ' FLOP';
  }
  const pct = x => (x * 100 >= 10 ? (x * 100).toFixed(0) : (x * 100).toFixed(1)) + '%';

  const VIZ = {};

  /* ---------- the formula: factors and the methods that shrink them ---------- */
  const tex = t => window.katex ? katex.renderToString(t, { throwOnError: false }) : t;
  const FACTORS = {
    Nread: { sym: 'N_{\\text{read}}', label: 'records read', scope: 'read bill only', sec: 'reads' },
    N: { sym: 'N', label: 'records kept', scope: 'both bills', sec: 'keep' },
    L: { sym: 'L_{\\text{cache}}', label: 'layers with a cache', scope: 'both bills', sec: 'layers' },
    w: { sym: 'w', label: 'record width', scope: 'both bills', sec: 'width' },
    s: { sym: 's', label: 'bytes per number', scope: 'both bills', sec: 'bytes' },
  };
  const METHODS = {
    Nread: [['SWA', 2023, 'only the last W tokens', 'stores ≤ W'], ['MoBA', 2025, 'blocks scored by their mean key', '18.75% at 8K'],
            ['NSA', 2025, 'compressed + selected + window', '8.6% at 64K'], ['DSA', 2025, 'an indexer picks single tokens', '1.6% at 128K'],
            ['MSA', 2026, 'indexer + blocks, max score', '28× less compute']],
    N: [['H2O', 2023, 'heavy hitters + recent tokens', '20% kept'], ['SnapKV', 2024, 'the prompt tail votes once', '6.25% kept'],
        ['KVzip', 2025, 'scored by repeating the context', '3–4× smaller'], ['CSA', 2026, '4 tokens → 1 entry, top-k', 'N ÷ 4'],
        ['HCA', 2026, '128 tokens → 1 entry', 'N ÷ 128']],
    L: [['CLA', 2024, 'pairs of layers share a cache', 'L ÷ 2'], ['YOCO', 2024, 'one global cache for the upper half', '≈ 80× less KV'],
        ['Gemma 3n', 2025, 'upper layers reuse two owners', '20 of 35 own']],
    w: [['MQA', 2019, 'one KV head for all queries', 'w ÷ H_q'], ['GQA', 2023, 'one KV head per group', 'w ÷ G'],
        ['MLA', 2024, 'one latent, rebuilt per head', '576 vs 40,960'], ['K=V', 2026, 'one vector is key and value', '−37.5%']],
    s: [['FP8', 2025, 'tiny floats + group scales', 's ÷ 2'], ['FP4', 2026, 'the same in 4 bits', 's ÷ 4'],
        ['KIVI', 2024, 'keys per channel, values per token', '2 bits'], ['KVQuant', 2024, 'quantize keys before RoPE', '3 bits']],
  };
  /* the two bills as a grid of factor boxes; first column differs, the rest are shared */
  function equations(compact) {
    const g = h('div', { class: 'fm-eqs' + (compact ? ' fm-compact' : '') });
    const box = key => {
      const F = FACTORS[key], b = h('button', { type: 'button', class: 'fm-f', 'data-f': key, 'aria-label': F.label });
      b.innerHTML = `<span class="fm-sym">${tex(F.sym)}</span>` + (compact ? '' : `<span class="fm-lab">${F.label}</span>`);
      return b;
    };
    [['stored', 'N'], ['read per step', 'Nread']].forEach(([name, first]) => {
      g.append(h('span', { class: 'fm-lhs' }, name), h('span', { class: 'fm-op' }, '≈'));
      [first, 'L', 'w', 's'].forEach((k, i) => { if (i) g.append(h('span', { class: 'fm-op' }, '×')); g.append(box(k)); });
    });
    return g;
  }

  VIZ.formula = f => {
    const root = h('div', { class: 'fm' });
    root.append(equations(false));
    const lanes = h('div', { class: 'fm-lanes' });
    const chips = [];
    for (const key of ['Nread', 'N', 'L', 'w', 's']) {
      const F = FACTORS[key], lane = h('div', { class: 'fm-lane', 'data-f': key });
      const head = h('button', { type: 'button', class: 'fm-lane-h', 'data-f': key });
      head.innerHTML = `<span class="fm-sym">${tex(F.sym)}</span><span>${F.label}</span>`;
      const list = h('ol', { class: 'fm-list' });
      METHODS[key].forEach(([name, yr, what, cut], i) => {
        const li = h('li', { class: 'fm-m', tabindex: 0, 'data-f': key });
        li.style.transitionDelay = (i * 70) + 'ms';
        li.innerHTML = `<span class="fm-m-name">${name}</span><span class="fm-m-yr">${yr}</span><span class="fm-m-cut">${cut}</span>`;
        li.dataset.what = what;
        list.append(li);
        chips.push(li);
      });
      lane.append(head, list, h('div', { class: 'fm-scope' }, F.scope));
      lanes.append(lane);
    }
    root.append(lanes);
    f.stage.append(root);
    const boxes = [...root.querySelectorAll('[data-f]')];
    let tour = null, ti = 0;
    function focus(key, chip) {
      boxes.forEach(b => b.classList.toggle('on', b.dataset.f === key));
      root.classList.toggle('focused', !!key);
      chips.forEach(c => c.classList.toggle('pick', c === chip));
      if (!key) return f.status('');
      const F = FACTORS[key];
      f.status(chip
        ? `<b>${chip.querySelector('.fm-m-name').textContent}</b> (${chip.querySelector('.fm-m-yr').textContent}) · ${chip.dataset.what} · <b>${chip.querySelector('.fm-m-cut').textContent}</b> · <a href="#${F.sec}">section ↓</a>`
        : `<b>${F.label}</b> · ${METHODS[key].length} designs · ${key === 'Nread' ? 'cuts the read bill only' : 'cuts both bills'} · <a href="#${F.sec}">section ↓</a>`);
    }
    const stopTour = () => { clearInterval(tour); tour = null; };
    root.querySelectorAll('.fm-f, .fm-lane-h').forEach(b => {
      b.addEventListener('mouseenter', () => { stopTour(); focus(b.dataset.f); });
      b.addEventListener('click', () => { stopTour(); focus(b.dataset.f); });
    });
    chips.forEach(c => {
      const go = () => { stopTour(); focus(c.dataset.f, c); };
      c.addEventListener('mouseenter', go); c.addEventListener('click', go); c.addEventListener('focus', go);
    });
    // reveal the methods, then walk through the factors until the reader takes over
    new IntersectionObserver((es, io) => es.forEach(e => {
      if (!e.isIntersecting) return;
      root.classList.add('in');
      io.disconnect();
      if (REDUCED) return;
      const order = ['Nread', 'N', 'L', 'w', 's'];
      tour = setInterval(() => { focus(order[ti % 5]); ti++; if (ti > 10) { stopTour(); focus(null); } }, 1800);
    }), { threshold: .4 }).observe(root);
    f.status('');
  };

  /* ---------- the two bills ---------- */
  VIZ.bill = f => {
    const W = 720, H = 170, BW = 720;
    const svg = canvas(f.stage, W, H, 'Prefill compute and decode bytes for a Llama-3-8B-shaped model');
    const rows = [
      { y: 24, title: 'Prefill · one prompt', a: 'c-k', b: 'c-line' },
      { y: 104, title: 'Decode · one step for the whole batch', a: 'c-v', b: 'c-line' },
    ];
    rows.forEach(r => {
      txt(svg, 0, r.y, r.title, 't t-b');
      r.ra = s(svg, 'rect', { x: 0, y: r.y + 8, width: BW / 2, height: 24, rx: 4, class: r.a });
      r.rb = s(svg, 'rect', { x: BW / 2, y: r.y + 8, width: BW / 2, height: 24, rx: 4, class: r.b });
      r.la = txt(svg, 0, r.y + 52, '', 't');
    });
    let ni = 7, bi = 0;                        // 128K tokens, 1 request
    function draw() {
      const N = 1024 * 2 ** ni, B = 2 ** bi;
      const att = 2 * N * N * 4096 * 32, rest = 2 * 8.03e9 * N;
      const kv = B * N * 131072, wts = 8.03e9 * 2;
      const set = (r, a, b, la) => {
        const wa = BW * a / (a + b);
        tween(r.ra, { width: Math.max(2, wa - 2) });
        tween(r.rb, { x: wa, width: Math.max(2, BW - wa) });
        r.la.innerHTML = la;
      };
      set(rows[0], att, rest, `<tspan class="t-k t-b">attention ${fmtFlop(att)}</tspan><tspan class="t-m">  ·  rest of the network ${fmtFlop(rest)}</tspan>`);
      set(rows[1], kv, wts, `<tspan class="t-b" style="fill:var(--v)">KV cache ${fmtBytes(kv)}</tspan><tspan class="t-m">  ·  weights ${fmtBytes(wts)}</tspan>`);
      f.status(`attention is <b>${pct(att / (att + rest))}</b> of prefill compute · the KV cache is <b>${(kv / wts).toFixed(2)}×</b> the weights at each decode step`);
    }
    slider(f.ctr, { label: 'context', min: 0, max: 10, value: ni, fmt: v => fmtTokens(1024 * 2 ** v), oninput: v => { ni = v; draw(); } });
    slider(f.ctr, { label: 'requests', min: 0, max: 6, value: bi, fmt: v => String(2 ** v), oninput: v => { bi = v; draw(); } });
    draw();
  };

  /* ---------- who shares a key-value head ---------- */
  VIZ.heads = f => {
    const W = 760, H = 250, qx = i => 110 + i * 80, QW = 44, KY = 150;
    const svg = canvas(f.stage, W, H, 'Query heads connected to their key and value heads');
    txt(svg, 0, 47, 'query heads', 't t-m');
    txt(svg, 0, KY + 17, 'cached', 't t-m');
    const lines = [], groups = [];
    for (let i = 0; i < 8; i++) lines.push(s(svg, 'line', { x1: qx(i) + QW / 2, y1: 58, x2: qx(i) + QW / 2, y2: KY, class: 'ln-ink', 'stroke-width': 1.3 }));
    for (let i = 0; i < 8; i++) {
      s(svg, 'rect', { x: qx(i), y: 32, width: QW, height: 26, rx: 5, class: 'c-q' });
      txt(svg, qx(i) + QW / 2, 49, 'q' + (i + 1), 't t-mono t-on', 'middle');
    }
    for (let i = 0; i < 8; i++) {
      const g = { k: s(svg, 'rect', { x: qx(i) + 1, y: KY, width: 20, height: 26, rx: 3, class: 'c-k fade' }),
                  v: s(svg, 'rect', { x: qx(i) + 23, y: KY, width: 20, height: 26, rx: 3, class: 'c-v fade' }) };
      groups.push(g);
    }
    const lat = s(svg, 'rect', { x: 380, y: KY, width: 0, height: 26, rx: 4, class: 'c-keep fade', opacity: 0 });
    const rope = s(svg, 'rect', { x: 380, y: KY, width: 14, height: 26, rx: 3, class: 'c-k fade', opacity: 0 });
    const latT = txt(svg, 410, KY + 44, 'one latent + a small positional key', 't t-m fade', 'middle');
    latT.setAttribute('opacity', 0);
    const legend = txt(svg, 0, KY - 14, '', 't t-m');
    s(svg, 'rect', { x: 110, y: 214, width: 604, height: 10, rx: 5, class: 'c-paper' });
    const bar = s(svg, 'rect', { x: 110, y: 214, width: 604, height: 10, rx: 5, class: 'c-acc' });
    txt(svg, 0, 223, 'cache / token', 't t-m');
    const barT = txt(svg, 714, 244, '', 't t-mono', 'end');
    const MODES = {
      MHA: { center: i => qx(i) + QW / 2, show: i => true, frac: 1, text: '100% · every query head has its own key and value head' },
      GQA: { center: i => (qx(4 * Math.floor(i / 4)) + qx(4 * Math.floor(i / 4) + 3) + QW) / 2, show: i => i % 4 === 0, frac: .25, text: '25% · groups of G = 4 heads share one key–value head' },
      MQA: { center: () => (qx(0) + qx(7) + QW) / 2, show: i => i === 0, frac: .125, text: '12.5% · all 8 heads share one key–value head' },
      MLA: { center: () => (qx(0) + qx(7) + QW) / 2, show: () => false, frac: 576 / 40960, text: '1.4% · 576 numbers instead of 40,960 (DeepSeek-V2)' },
    };
    function draw(m) {
      const M = MODES[m];
      groups.forEach((g, i) => {
        const c = M.center(i);
        tween(g.k, { x: c - 21 }); tween(g.v, { x: c + 1 });
        g.k.setAttribute('opacity', M.show(i) ? 1 : 0); g.v.setAttribute('opacity', M.show(i) ? 1 : 0);
        tween(lines[i], { x2: c });
        lines[i].setAttribute('class', m === 'MLA' ? 'ln-keep dash' : 'ln-ink');
      });
      const mla = m === 'MLA', c = M.center(0);
      tween(lat, { x: c - 44, width: mla ? 70 : 0 }); lat.setAttribute('opacity', mla ? 1 : 0);
      tween(rope, { x: c + 30 }); rope.setAttribute('opacity', mla ? 1 : 0);
      latT.setAttribute('x', c); latT.setAttribute('opacity', mla ? 1 : 0);
      legend.textContent = mla ? 'each head rebuilds its keys and values from the latent' : '';
      tween(bar, { width: Math.max(4, 604 * M.frac) });
      barT.textContent = M.text;
      f.status(`<b>${m}</b> · cache per token: ${M.text.split(' · ')[0]} of MHA`);
    }
    let mode = 'MHA';
    seg(f.ctr, [['MHA', 'MHA'], ['GQA', 'GQA'], ['MQA', 'MQA'], ['MLA', 'MLA']], mode, m => { mode = m; draw(m); }, 'Attention design');
    draw(mode);
  };

  /* ---------- which layers own a cache ---------- */
  VIZ.layers = f => {
    const W = 760, H = 262;
    const svg = canvas(f.stage, W, H, 'Cache owners and reusers in CLA, YOCO and Gemma 3n');
    const arc = s(svg, 'path', { d: '', class: 'ln-q', 'stroke-width': 1.8 });
    let lastOwner = null;
    function link(cell, owner) {
      const a = cell.getBBox(), b = owner.getBBox();
      const x1 = a.x + a.width / 2, x2 = b.x + b.width / 2, y = a.y;
      arc.setAttribute('d', `M${x1} ${y - 2} Q${(x1 + x2) / 2} ${y - 26 - Math.min(30, Math.abs(x1 - x2) / 6)} ${x2} ${y - 2}`);
      if (lastOwner) lastOwner.classList.remove('hl');
      owner.classList.add('hl'); lastOwner = owner;
    }
    function row(y, name, sub) { txt(svg, 0, y + 15, name, 't t-b'); txt(svg, 0, y + 31, sub, 't t-m'); }
    const reusers = [];
    const cell = (x, y, w, kind) => s(svg, 'rect', { x, y, width: w, height: 24, rx: 3, class: 'cell ' + kind });
    // CLA: 16 toy layers, layer 2i+1 reuses layer 2i
    row(44, 'CLA', 'pairs share');
    const cla = [];
    for (let i = 0; i < 16; i++) cla.push(cell(130 + i * 34, 44, 28, i % 2 ? 'reuse-g' : 'owner-g'));
    for (let i = 1; i < 16; i += 2) reusers.push([cla[i], cla[i - 1]]);
    // YOCO: window layers, one global KV, every upper layer reads it
    row(124, 'YOCO', 'cache once');
    for (let i = 0; i < 8; i++) cell(130 + i * 24, 124, 20, 'owner-w');
    const kv = s(svg, 'rect', { x: 326, y: 120, width: 46, height: 32, rx: 6, class: 'cell owner-g' });
    txt(svg, 349, 141, 'KV', 't t-b t-on', 'middle');
    const yo = [];
    for (let i = 0; i < 8; i++) { yo.push(cell(382 + i * 24, 124, 20, 'reuse-g')); reusers.push([yo[i], kv]); }
    s(svg, 'line', { x1: 377, y1: 112, x2: 377, y2: 160, class: 'ln-keep dash', 'stroke-width': 1.6 });
    // Gemma 3n: 35 layers, 20 own a cache; 20-34 reuse layer 18 (window) or 19 (global)
    row(204, 'Gemma 3n', '20 of 35 own');
    const full = new Set([4, 9, 14, 19, 24, 29, 34]), gm = [];
    for (let i = 0; i < 35; i++) {
      const g = full.has(i);
      gm.push(cell(130 + i * 17, 204, 14, i < 20 ? (g ? 'owner-g' : 'owner-w') : (g ? 'reuse-g' : 'reuse-w')));
    }
    for (let i = 20; i < 35; i++) reusers.push([gm[i], gm[full.has(i) ? 19 : 18]]);
    s(svg, 'line', { x1: 130 + 20 * 17 - 2, y1: 194, x2: 130 + 20 * 17 - 2, y2: 236, class: 'ln-keep dash', 'stroke-width': 1.6 });
    // legend
    const lg = [['owner-g', 'owns a growing cache'], ['owner-w', 'owns a window cache'], ['reuse-g', 'reuses a cache']];
    lg.forEach(([k, l], i) => { cell(130 + i * 170, 246, 14, k).setAttribute('height', 12); txt(svg, 150 + i * 170, 256, l, 't t-m'); });
    s(svg, 'line', { x1: 640, y1: 245, x2: 640, y2: 259, class: 'ln-keep dash', 'stroke-width': 1.6 });
    txt(svg, 648, 256, 'prefill exit', 't t-m');
    reusers.forEach(([c, o]) => {
      c.style.cursor = 'pointer';
      const go = () => { link(c, o); f.status(`this layer computes no keys or values: it reads the cache of the layer marked in gold`); };
      c.addEventListener('mouseenter', go); c.addEventListener('click', go);
    });
    requestAnimationFrame(() => link(gm[27], gm[18]));
    f.status('hover over a white layer to see whose cache it reads');
  };

  /* ---------- one decode step at a time: full, window, sparse ---------- */
  VIZ.reads = f => {
    const W = 760, H = 300, n = 16, c = 12, Wn = 4, B = 4, pick = { 1: 0, 2: 0, 3: 1 };
    const svg = canvas(f.stage, W, H, 'Which keys each query reads under full, window and sparse attention');
    const rules = [
      ['Full', (i, j) => true, () => 'read'],
      ['Sliding window', (i, j) => i - j < Wn, (t, j) => t - j < Wn ? 'read' : 'dropped'],
      ['Sparse read', (i, j) => Math.floor(j / B) === Math.floor(i / B) || pick[Math.floor(i / B)] === Math.floor(j / B), null],
    ];
    rules[2][2] = (t, j) => rules[2][1](t, j) ? 'read' : 'kept';
    const panels = rules.map(([title, fn, strip], k) => {
      const x = 52 + k * 240, y = 34;
      txt(svg, x + n * c / 2, 20, title, 't t-b', 'middle');
      const grid = [];
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++)
        grid.push([i, j, s(svg, 'rect', { x: x + j * c, y: y + i * c, width: c - 1.5, height: c - 1.5, class: 'm-future' })]);
      const row = s(svg, 'rect', { x: x - 2, y: y - 2, width: n * c + 2.5, height: c + 2.5, rx: 2, class: 'outline-q' });
      const cache = [];
      for (let j = 0; j < n; j++) cache.push(s(svg, 'rect', { x: x + j * c, y: y + n * c + 18, width: c - 2.5, height: 16, rx: 2, class: 'cell hidden' }));
      const info = txt(svg, x, y + n * c + 56, '', 't t-mono');
      return { x, y, fn, strip, grid, row, cache, info };
    });
    txt(svg, 0, 34 + n * 12 + 30, 'cache', 't t-m');
    let t = 0;
    function draw() {
      panels.forEach(P => {
        P.grid.forEach(([i, j, r]) => setCls(r, j > i || i > t ? 'm-future' : P.fn(i, j) ? (i === t ? 'm-read' : 'm-past') : 'm-skip'));
        tween(P.row, { y: P.y + t * c - 2 }, 200);
        let rd = 0, st = 0;
        P.cache.forEach((r, j) => {
          const k = j > t ? 'hidden' : P.strip(t, j);
          setCls(r, 'cell ' + k);
          if (k === 'read') rd++;
          if (k === 'read' || k === 'kept') st++;
        });
        P.info.textContent = `reads ${rd} · stores ${st}`;
      });
      f.status(`query <b>${t + 1}</b> of ${n} · window W = ${Wn} · sparse blocks of ${B}`);
    }
    const loop = looper(f.el, () => { t = (t + 1) % n; draw(); }, 700);
    playButtons(f.ctr, loop, { step: () => { t = (t + 1) % n; draw(); }, reset: () => { t = 0; draw(); } });
    draw();
  };

  /* ---------- MoBA ---------- */
  VIZ.moba = f => {
    const W = 720, H = 236, nb = 8, B = 4, c = 13, pitch = 74, x0 = 110;
    const y1 = 34, y2 = 80, base = 168, y4 = 186;
    const svg = canvas(f.stage, W, H, 'MoBA splits the cache into blocks, scores each block by its mean key, and reads the top blocks');
    [['keys', y1 + 15], ['mean key', y2 + 13], ['score', base - 12], ['read', y4 + 15]].forEach(([l, y]) => txt(svg, 96, y, l, 't t-m', 'end'));
    s(svg, 'line', { x1: x0 - 4, y1: base, x2: x0 + 7 * pitch + B * c, y2: base, class: 'ln', 'stroke-width': 1.2 });
    const bx = b => x0 + b * pitch, bc = b => bx(b) + (B * c - 2) / 2;
    const blocks = [];
    for (let b = 0; b < nb; b++) {
      const o = { keys: [], read: [] };
      for (let i = 0; i < B; i++) {
        o.keys.push(s(svg, 'rect', { x: bx(b) + i * c, y: y1, width: c - 2, height: 22, rx: 2, class: 'c-k', 'fill-opacity': .35 }));
        o.read.push(s(svg, 'rect', { x: bx(b) + i * c, y: y4, width: c - 2, height: 22, rx: 2, class: 'cell future' }));
      }
      o.funnel = s(svg, 'path', { d: `M${bx(b)} ${y1 + 26}L${bc(b)} ${y2 - 5}L${bx(b) + B * c - 2} ${y1 + 26}`, class: 'ln fade', opacity: 0 });
      o.mean = s(svg, 'rect', { x: bc(b) - 9, y: y2, width: 18, height: 18, rx: 3, class: 'c-k fade', opacity: 0 });
      o.bar = s(svg, 'rect', { x: bc(b) - 9, y: base, width: 18, height: 0, rx: 2, class: 'c-line' });
      o.box = s(svg, 'rect', { x: bx(b) - 4, y: y4 - 4, width: B * c + 6, height: 30, rx: 5, class: 'outline-keep fade', opacity: 0 });
      blocks.push(o);
    }
    const own = txt(svg, bc(7), base - 8, 'own', 't t-b t-keep fade', 'middle');
    own.setAttribute('opacity', 0);
    const qx = bx(7) + (B - 1) * c;
    s(svg, 'rect', { x: qx - 1.5, y: y1 - 1.5, width: c + 1, height: 25, rx: 3, class: 'outline-q' });
    txt(svg, qx + (c - 2) / 2, y1 - 7, 'q', 't t-b t-q', 'middle');
    const STAGES = ['split the past into blocks of 4', 'give each block one mean key', 'score each block: q · mean key',
                    'keep the top 2 blocks plus the query’s own block', 'attend over the tokens of the picked blocks only'];
    let stage = 0, seed = 7, score = [], picked = new Set();
    function newQuery() {
      const r = rng(seed++);
      score = Array.from({ length: nb - 1 }, () => .15 + 1.3 * r() ** 1.6);
      const top = [...score.keys()].sort((a, b) => score[b] - score[a]).slice(0, 2);
      picked = new Set([...top, nb - 1]);
    }
    function draw() {
      blocks.forEach((o, b) => {
        o.funnel.setAttribute('opacity', stage >= 1 ? 1 : 0);
        o.mean.setAttribute('opacity', stage >= 1 ? (b === nb - 1 ? .3 : 1) : 0);
        const h = stage >= 2 && b < nb - 1 ? score[b] * 50 : 0;
        tween(o.bar, { y: base - h, height: h }, 500);
        setCls(o.bar, stage >= 3 && picked.has(b) ? 'c-keep' : 'c-line');
        o.box.setAttribute('opacity', stage >= 3 && picked.has(b) ? 1 : 0);
        o.read.forEach(r => setCls(r, 'cell ' + (stage >= 4 ? (picked.has(b) ? 'read' : 'kept') : 'future')));
      });
      own.setAttribute('opacity', stage >= 2 ? 1 : 0);
      f.status(`stage <b>${stage + 1}</b>/5 · ${STAGES[stage]}${stage >= 4 ? ' · reads <b>12 of 32</b> tokens' : ''}`);
    }
    const next = () => { stage = (stage + 1) % 5; if (stage === 0) newQuery(); draw(); };
    const loop = looper(f.el, next, 1300);
    playButtons(f.ctr, loop, { step: next });
    btn(f.ctr, 'New query', () => { newQuery(); if (stage < 2) stage = 4; draw(); });
    newQuery(); draw();
  };

  /* ---------- NSA ---------- */
  VIZ.nsa = f => {
    const W = 760, H = 250, n = 40, c = 12, x0 = 120, tx = j => x0 + j * c;
    const yk = 32, yc = 76, ys = 128, yw = 194;
    const svg = canvas(f.stage, W, H, 'NSA reads compressed blocks, a few selected blocks and a window, and gates the three');
    [['keys', yk], ['compressed', yc], ['selected', ys], ['window', yw]].forEach(([l, y]) => txt(svg, 106, y + 15, l, 't t-m', 'end'));
    for (let j = 0; j < n; j++) s(svg, 'rect', { x: tx(j), y: yk, width: c - 2, height: 22, rx: 2, class: 'c-k', 'fill-opacity': .3 });
    const comp = [], sel = [], win = [];
    for (let b = 0; b < 10; b++) comp.push(s(svg, 'rect', { x: tx(4 * b), y: yc, width: 4 * c - 2, height: 22, rx: 3, class: 'c-k', 'fill-opacity': .4 }));
    for (let j = 0; j < n; j++) {
      sel.push(s(svg, 'rect', { x: tx(j), y: ys, width: c - 2, height: 22, rx: 2, class: 'cell kept' }));
      win.push(s(svg, 'rect', { x: tx(j), y: yw, width: c - 2, height: 22, rx: 2, class: 'cell ' + (j >= n - 6 ? 'read' : 'dropped') }));
    }
    const boxes = [0, 1, 2].map(() => s(svg, 'rect', { x: 0, y: ys - 3, width: 8 * c + 4, height: 28, rx: 4, class: 'outline-keep' }));
    const tags = ['first', 'top score', 'local'].map((l, i) => txt(svg, 0, ys + 42, l, 't ' + (i === 1 ? 't-b t-keep' : 't-m'), 'middle'));
    const arrows = [0, 1].map(() => s(svg, 'line', { x1: 0, y1: yc + 24, x2: 0, y2: ys - 5, class: 'ln-keep dash', 'stroke-width': 1.4 }));
    // gate: one weight per branch
    const gx = 640;
    txt(svg, gx, yk + 15, 'gate', 't t-m');
    const gates = [yc, ys, yw].map(y => ({ bar: s(svg, 'rect', { x: gx, y: y + 6, width: 0, height: 10, rx: 3, class: 'c-acc' }), t: txt(svg, gx + 100, y + 15, '', 't t-mono', 'end') }));
    for (let j = 0; j < n; j++) if (j === n - 1) [yk, ys, yw].forEach(y => s(svg, 'rect', { x: tx(j) - 1.5, y: y - 1.5, width: c + 1, height: 25, rx: 3, class: 'outline-q' }));
    let seed = 3;
    function draw() {
      const r = rng(seed);
      const sc = Array.from({ length: 10 }, () => .12 + .85 * r() ** 2);
      const blockScore = b => sc[2 * b] + sc[2 * b + 1];
      const top = [1, 2, 3].sort((a, b) => blockScore(b) - blockScore(a))[0];
      const pickedB = [0, top, 4];
      comp.forEach((e, b) => e.setAttribute('fill-opacity', sc[b].toFixed(2)));
      sel.forEach((e, j) => setCls(e, 'cell ' + (pickedB.includes(Math.floor(j / 8)) ? 'read' : 'kept')));
      pickedB.forEach((b, i) => { tween(boxes[i], { x: tx(8 * b) - 3 }); tags[i].setAttribute('x', tx(8 * b) + (8 * c - 2) / 2); });
      [2 * top, 2 * top + 1].forEach((b, i) => { const x = tx(4 * b) + (4 * c - 2) / 2; tween(arrows[i], { x1: x, x2: x }); });
      const g = [r(), r(), r()].map(v => .25 + .75 * v);
      g.forEach((v, i) => { tween(gates[i].bar, { width: 70 * v }); gates[i].t.textContent = v.toFixed(2); });
      f.status(`reads <b>10</b> compressed + <b>24</b> selected + <b>6</b> window records · block ${top} won on its compressed scores`);
    }
    btn(f.ctr, 'New query', () => { seed++; draw(); }, 'primary');
    draw();
  };

  /* ---------- DSA ---------- */
  VIZ.dsa = f => {
    const W = 720, H = 190, n = 48, c = 12, x0 = 110, tx = j => x0 + j * c;
    const yk = 32, base = 122, yr = 136;
    const svg = canvas(f.stage, W, H, 'DSA scores every token with a small indexer and reads only the top k');
    [['index keys', yk + 7], ['score', base - 12], ['read', yr + 15]].forEach(([l, y]) => txt(svg, 96, y, l, 't t-m', 'end'));
    s(svg, 'line', { x1: x0 - 4, y1: base, x2: tx(n), y2: base, class: 'ln', 'stroke-width': 1.2 });
    const bars = [], cells = [];
    for (let j = 0; j < n; j++) {
      s(svg, 'rect', { x: tx(j), y: yk, width: c - 2, height: 8, rx: 1.5, class: 'c-k', 'fill-opacity': .55 });
      bars.push(s(svg, 'rect', { x: tx(j) + 1, y: base, width: c - 4, height: 0, rx: 1.5, class: 'c-line' }));
      cells.push(s(svg, 'rect', { x: tx(j), y: yr, width: c - 2, height: 22, rx: 2, class: 'cell kept' }));
    }
    [yk, yr].forEach((y, i) => s(svg, 'rect', { x: tx(n - 1) - 1.5, y: y - 1.5, width: c + 1, height: i ? 25 : 11, rx: 2, class: 'outline-q' }));
    txt(svg, tx(n - 1) + (c - 2) / 2, yk - 7, 'q', 't t-b t-q', 'middle');
    let k = 8, seed = 11, sc = [];
    function newQuery() {
      const r = rng(seed++);
      sc = Array.from({ length: n }, () => .08 + .3 * r());
      for (let i = 0; i < 7; i++) sc[Math.floor(r() * n)] = .55 + .45 * r();
      sc[n - 1] = .7 + .3 * r();
    }
    function draw() {
      const top = new Set([...sc.keys()].sort((a, b) => sc[b] - sc[a]).slice(0, k));
      bars.forEach((b, j) => { const h = sc[j] * 70; tween(b, { y: base - h, height: h }); setCls(b, top.has(j) ? 'c-keep' : 'c-line'); });
      cells.forEach((e, j) => setCls(e, 'cell ' + (top.has(j) ? 'read' : 'kept')));
      f.status(`reads <b>${k}</b> of ${n} tokens (${pct(k / n)}) · at 128K, DSA reads 2,048 of 131,072 (1.6%)`);
    }
    slider(f.ctr, { label: 'k', min: 1, max: 24, value: k, oninput: v => { k = v; draw(); } });
    btn(f.ctr, 'New query', () => { newQuery(); draw(); }, 'primary');
    newQuery(); draw();
  };

  /* ---------- deleted, or blurred? ---------- */
  VIZ.keepfewer = f => {
    const W = 700, H = 200, n = 32, c = 14, x0 = 110, tx = j => x0 + j * c, need = 9;
    const kept = new Set([1, 4, 14, 20, 26, 27, 28, 29, 30, 31]);
    const yt = 46, ye = 92, yc = 138;
    const svg = canvas(f.stage, W, H, 'Eviction keeps 10 exact records; compression keeps 8 merged records');
    [['tokens', yt], ['evict', ye], ['compress', yc]].forEach(([l, y]) => txt(svg, 96, y + 15, l, 't t-m', 'end'));
    const ev = [];
    for (let j = 0; j < n; j++) {
      s(svg, 'rect', { x: tx(j), y: yt, width: c - 2, height: 22, rx: 2, class: 'c-k', 'fill-opacity': .35 });
      ev.push(s(svg, 'rect', { x: tx(j), y: ye, width: c - 2, height: 22, rx: 2, class: 'cell ' + (kept.has(j) ? 'read' : 'evicted') }));
    }
    const comp = [];
    for (let b = 0; b < 8; b++) comp.push(s(svg, 'rect', { x: tx(4 * b), y: yc, width: 4 * c - 2, height: 22, rx: 3, class: 'c-k', 'fill-opacity': .55 }));
    const xn = tx(need) + (c - 2) / 2;
    s(svg, 'path', { d: `M${xn - 5} ${yt - 12}L${xn + 5} ${yt - 12}L${xn} ${yt - 4}Z`, class: 'c-ink' });
    txt(svg, xn + 10, yt - 6, 'needed later', 't');
    txt(svg, tx(n) + 10, ye + 15, '10 / 32', 't t-b t-k');
    txt(svg, tx(n) + 10, yc + 15, '8 / 32', 't t-b t-k');
    const probe = s(svg, 'line', { x1: xn, y1: yt + 24, x2: xn, y2: yt + 24, class: 'ln-q', 'stroke-width': 2 });
    const gone = txt(svg, xn, ye + 17, '×', 't t-b t-cost fade', 'middle'); gone.setAttribute('opacity', 0); gone.style.fontSize = '18px';
    const glow = s(svg, 'rect', { x: tx(8) - 3, y: yc - 3, width: 4 * c + 4, height: 28, rx: 5, class: 'outline-q fade', opacity: 0 });
    const goneT = txt(svg, xn + 16, ye + 38, 'gone for good', 't t-b t-cost fade'); goneT.setAttribute('opacity', 0);
    const blurT = txt(svg, xn + 16, yc + 40, 'still there, blended with 3 neighbours', 't t-b fade'); blurT.setAttribute('opacity', 0);
    blurT.style.fill = 'var(--q)';
    function ask() {
      tween(probe, { y2: yc + 26 }, 700);
      setTimeout(() => { gone.setAttribute('opacity', 1); goneT.setAttribute('opacity', 1); }, 350);
      setTimeout(() => { glow.setAttribute('opacity', 1); blurT.setAttribute('opacity', 1); }, 650);
      f.status('the later question needs token 9: <b>eviction</b> deleted it, <b>compression</b> kept a blurred copy');
    }
    function reset() {
      tween(probe, { y2: yt + 24 }, 300);
      [gone, goneT, glow, blurT].forEach(e => e.setAttribute('opacity', 0));
      f.status('eviction keeps <b>10</b> exact records · compression keeps <b>8</b> merged ones');
    }
    btn(f.ctr, 'Ask the later question', ask, 'primary');
    btn(f.ctr, 'Reset', reset);
    reset();
  };

  /* ---------- H2O ---------- */
  VIZ.h2o = f => {
    const W = 720, H = 236, n = 20, p = 30, x0 = 100, tx = j => x0 + j * p, base = 118, yc = 134, budget = 6;
    const svg = canvas(f.stage, W, H, 'H2O decodes token by token, keeping heavy hitters and recent tokens');
    txt(svg, 86, base - 14, 'score', 't t-m', 'end');
    txt(svg, 86, yc + 16, 'cache', 't t-m', 'end');
    s(svg, 'line', { x1: x0 - 4, y1: base, x2: tx(n), y2: base, class: 'ln', 'stroke-width': 1.2 });
    const bars = [], cells = [];
    for (let j = 0; j < n; j++) {
      bars.push(s(svg, 'rect', { x: tx(j) + 4, y: base, width: p - 12, height: 0, rx: 2, class: 'c-line' }));
      cells.push(s(svg, 'rect', { x: tx(j), y: yc, width: p - 5, height: 24, rx: 3, class: 'cell hidden' }));
      txt(svg, tx(j) + (p - 5) / 2, yc + 40, String(j), 't t-mono t-m', 'middle');
    }
    const cur = s(svg, 'rect', { x: x0 - 2, y: yc - 2, width: p - 1, height: 28, rx: 4, class: 'outline-q' });
    const recent = s(svg, 'path', { d: '', class: 'ln-k', 'stroke-width': 1.3 });
    const recentT = txt(svg, 0, yc + 66, 'recent', 't t-m', 'middle');
    [['c-keep', 'heavy hitter'], ['c-k', 'recent'], ['c-line', 'other cached']].forEach(([k, l], i) => {
      s(svg, 'rect', { x: x0 + i * 140, y: 220, width: 12, height: 12, rx: 2, class: k });
      txt(svg, x0 + 18 + i * 140, 230, l, 't t-m');
    });
    s(svg, 'rect', { x: x0 + 420, y: 220, width: 12, height: 12, rx: 2, class: 'cell evicted' });
    txt(svg, x0 + 438, 230, 'evicted', 't t-m');
    // simulate the whole decode once
    const heavy = new Set([1, 6, 12]), r = rng(5), hist = [];
    const S = new Array(n).fill(0), cache = new Set(), evicted = new Map();
    for (let t = 0; t < n; t++) {
      cache.add(t);
      const w = new Map();
      let tot = 0;
      for (const j of cache) { const v = (heavy.has(j) ? 3.2 : 1) * (j === t - 1 ? 1.4 : 1) * (.6 + .8 * r()); w.set(j, v); tot += v; }
      for (const [j, v] of w) S[j] += v / tot;
      let heavyKept = [];
      if (cache.size > budget) {
        const rec = [t, t - 1, t - 2];
        const others = [...cache].filter(j => !rec.includes(j)).sort((a, b) => S[b] - S[a]);
        heavyKept = others.slice(0, budget / 2);
        others.slice(budget / 2).forEach(j => { cache.delete(j); evicted.set(j, t); });
      } else heavyKept = [...cache].filter(j => j < t - 2).sort((a, b) => S[b] - S[a]).slice(0, budget / 2);
      hist.push({ S: S.slice(), cache: new Set(cache), ev: new Map(evicted), heavy: new Set(heavyKept) });
    }
    let t = 0;
    function draw() {
      const st = hist[t], mx = Math.max(...st.S.slice(0, t + 1));
      for (let j = 0; j < n; j++) {
        const h = j <= t ? 78 * st.S[j] / mx : 0;
        tween(bars[j], { y: base - h, height: h }, 300);
        const cls = j > t ? 'c-line' : st.ev.has(j) ? 'c-cost' : st.heavy.has(j) ? 'c-keep' : j > t - 3 ? 'c-k' : 'c-line';
        setCls(bars[j], cls);
        bars[j].setAttribute('fill-opacity', st.ev.has(j) ? .25 : 1);
        setCls(cells[j], 'cell ' + (j > t ? 'hidden' : st.ev.has(j) ? 'evicted' : 'read'));
      }
      tween(cur, { x: tx(t) - 2 }, 250);
      const a = Math.max(0, t - 2);
      recent.setAttribute('d', `M${tx(a)} ${yc + 46}v5H${tx(t) + p - 5}v-5`);
      recentT.setAttribute('x', (tx(a) + tx(t) + p - 5) / 2);
      const evs = [...st.ev.keys()].sort((x, y) => x - y);
      f.status(`step <b>${t + 1}</b>/${n} · cache holds <b>${st.cache.size}</b> records · evicted: ${evs.length ? evs.join(', ') : 'none yet'}`);
    }
    const step = () => { t = t + 1 < n ? t + 1 : 0; draw(); };
    const loop = looper(f.el, step, 900);
    playButtons(f.ctr, loop, { step, reset: () => { t = 0; draw(); } });
    draw();
  };

  /* ---------- SnapKV ---------- */
  VIZ.snapkv = f => {
    const W = 680, H = 196, n = 40, w = 8, c = 13, x0 = 110, tx = j => x0 + j * c, base = 96, yc = 110;
    const v = [.15, .1, .2, .15, .1, .3, 1.0, .25, .1, .15, .2, .1, .5, .15, .1, .2, .1, .2, .9, .3, .1, .15, .1, .2, .25, .8, .2, .1, .15, .2, .1, .15];
    const svg = canvas(f.stage, W, H, 'SnapKV: the observation window votes, votes are pooled, and the top positions are kept');
    txt(svg, 96, base - 14, 'votes', 't t-m', 'end');
    txt(svg, 96, yc + 15, 'cache', 't t-m', 'end');
    s(svg, 'line', { x1: x0 - 4, y1: base, x2: tx(n - w), y2: base, class: 'ln', 'stroke-width': 1.2 });
    const bars = [], cells = [];
    for (let j = 0; j < n; j++) {
      if (j < n - w) bars.push(s(svg, 'rect', { x: tx(j) + 1, y: base - v[j] * 56, width: c - 4, height: v[j] * 56, rx: 1.5, class: 'c-line' }));
      cells.push(s(svg, 'rect', { x: tx(j), y: yc, width: c - 2, height: 22, rx: 2, class: 'cell read' }));
    }
    s(svg, 'rect', { x: tx(n - w) - 3, y: yc - 3, width: w * c + 4, height: 28, rx: 4, class: 'outline-q' });
    txt(svg, tx(n - w) + (w * c - 2) / 2, yc + 44, 'observation window', 't t-b t-q', 'middle');
    const xw = tx(n - w) + (w * c - 2) / 2;
    s(svg, 'path', { d: `M${xw} ${yc - 6}Q${xw - 14} ${base - 44} ${tx(n - w) - 12} ${base - 50}`, class: 'ln-q', 'stroke-width': 1.4, 'marker-end': '' });
    let pool = true, budget = 9;
    function draw() {
      const sc = v.map((_, j) => pool ? Math.max(...v.slice(Math.max(0, j - 1), j + 2)) : v[j]);
      const keep = new Set([...sc.keys()].sort((a, b) => sc[b] - sc[a] || a - b).slice(0, budget));
      bars.forEach((b, j) => setCls(b, keep.has(j) ? 'c-keep' : 'c-line'));
      cells.forEach((e, j) => setCls(e, 'cell ' + (j >= n - w || keep.has(j) ? 'read' : 'evicted')));
      f.status(`keeps <b>${budget}</b> of ${n - w} prompt tokens plus the ${w}-token window · ${pool ? 'with pooling, the neighbours of each peak survive too' : 'without pooling, only the single highest tokens survive'}`);
    }
    seg(f.ctr, [[false, 'no pooling'], [true, 'max-pool']], pool, x => { pool = x; draw(); }, 'Pooling');
    slider(f.ctr, { label: 'keep', min: 3, max: 15, value: budget, oninput: x => { budget = x; draw(); } });
    draw();
  };

  /* ---------- CSA and HCA ---------- */
  VIZ.compress = f => {
    const W = 700, H = 200, n = 52, c = 11, x0 = 110, tx = j => x0 + j * c, raw = 4;
    const yt = 40, ycs = 100, yh = 156;
    const svg = canvas(f.stage, W, H, 'CSA pools 8 tokens every 4 and reads the top entries; HCA pools 16 tokens and reads all');
    [['tokens', yt], ['CSA', ycs], ['HCA', yh]].forEach(([l, y]) => txt(svg, 96, y + 15, l, 't t-m', 'end'));
    const toks = [];
    for (let j = 0; j < n; j++) toks.push(s(svg, 'rect', { x: tx(j), y: yt, width: c - 2, height: 22, rx: 2, class: 'c-k', 'fill-opacity': .35 }));
    const span = s(svg, 'rect', { x: 0, y: yt - 3, width: 8 * c + 3, height: 28, rx: 4, class: 'outline-q fade', opacity: 0 });
    const funnel = s(svg, 'path', { d: '', class: 'ln-q fade', opacity: 0, 'stroke-width': 1.2 });
    const csa = [];
    for (let b = 0; b < 12; b++) {
      const e = s(svg, 'rect', { x: tx(4 * b), y: ycs, width: 4 * c - 2, height: 22, rx: 3, class: 'cell kept' });
      e.style.cursor = 'pointer';
      const show = () => {
        const a = Math.max(0, 4 * (b - 1));
        span.setAttribute('x', tx(a) - 2); span.setAttribute('width', (4 * b + 4 - a) * c + 2); span.setAttribute('opacity', 1);
        funnel.setAttribute('d', `M${tx(a)} ${yt + 26}L${tx(4 * b)} ${ycs - 4}M${tx(4 * b + 4) - 2} ${ycs - 4}L${tx(4 * b + 4) - 2} ${yt + 26}`);
        funnel.setAttribute('opacity', 1);
        f.status(`CSA entry ${b + 1} pools tokens ${a}–${4 * b + 3}${b ? ': its own 4 and the 4 before them' : ''}`);
      };
      e.addEventListener('mouseenter', show); e.addEventListener('click', show);
      csa.push(e);
    }
    for (let b = 0; b < 3; b++) s(svg, 'rect', { x: tx(16 * b), y: yh, width: 16 * c - 2, height: 22, rx: 3, class: 'cell read' });
    [ycs, yh].forEach(y => {
      for (let j = n - raw; j < n; j++) s(svg, 'rect', { x: tx(j), y, width: c - 2, height: 22, rx: 2, class: 'cell read' });
      s(svg, 'rect', { x: tx(n - 1) - 1.5, y: y - 1.5, width: c + 1, height: 25, rx: 2, class: 'outline-q' });
    });
    const boxes = [0, 1, 2].map(() => s(svg, 'rect', { x: 0, y: ycs - 3, width: 4 * c + 2, height: 28, rx: 4, class: 'outline-keep' }));
    let seed = 21;
    function draw() {
      const r = rng(seed), sc = Array.from({ length: 12 }, () => r());
      const top = [...sc.keys()].sort((a, b) => sc[b] - sc[a]).slice(0, 3);
      csa.forEach((e, b) => setCls(e, 'cell ' + (top.includes(b) ? 'read' : 'kept')));
      top.forEach((b, i) => tween(boxes[i], { x: tx(4 * b) - 2 }));
      f.status('CSA stores <b>12</b> entries and reads the top <b>3</b> · HCA stores <b>3</b> and reads them all · both add the last <b>4</b> raw tokens');
    }
    btn(f.ctr, 'New query', () => { seed++; draw(); }, 'primary');
    draw();
  };

  /* ---------- quantize a key cache ---------- */
  VIZ.quant = f => {
    const W = 660, H = 232, n = 8, c = 21;
    const svg = canvas(f.stage, W, H, 'A toy key cache before quantization, after quantization, and the error');
    const K = [...Array(n)].map((_, i) => [...Array(n)].map((_, ch) =>
      ch === 2 ? 6 + .8 * Math.sin(i) : ch === 5 ? -5.5 + .6 * Math.cos(i) : .9 * Math.sin(1.3 * i + 2.1 * ch)));
    const quant = (xs, b) => {
      const lo = Math.min(...xs), hi = Math.max(...xs), d = (hi - lo) / (2 ** b - 1) || 1;
      return xs.map(x => lo + d * Math.round((x - lo) / d));
    };
    const tone = v => Math.abs(v) > 3 ? ['c-ink', .85] : [v >= 0 ? 'c-k' : 'c-v', .08 + .82 * Math.min(1, Math.abs(v) / .9)];
    const panels = ['keys', 'stored', 'error'].map((title, k) => {
      const x = 24 + k * 218, y = 36;
      txt(svg, x + n * c / 2, 22, title, 't t-b', 'middle');
      const cells = [];
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++)
        cells.push([i, j, s(svg, 'rect', { x: x + j * c, y: y + i * c, width: c - 2, height: c - 2, rx: 2, class: 'c-line' })]);
      return { x, y, cells };
    });
    txt(svg, 24, 222, 'rows: tokens · columns: channels · dark columns: outlier channels', 't t-m');
    const grp = s(svg, 'rect', { x: 0, y: 0, width: 0, height: 0, rx: 4, class: 'outline-q' });
    let bits = 2, mode = 'channel';
    function draw() {
      let Q;
      if (mode === 'token') Q = K.map(row => quant(row, bits));
      else { const cols = [...Array(n)].map((_, j) => quant(K.map(r => r[j]), bits)); Q = K.map((_, i) => cols.map(col => col[i])); }
      let err = 0, cnt = 0;
      panels[0].cells.forEach(([i, j, e]) => { const [cl, o] = tone(K[i][j]); setCls(e, cl); e.setAttribute('fill-opacity', o); });
      panels[1].cells.forEach(([i, j, e]) => { const [cl, o] = tone(Q[i][j]); setCls(e, cl); e.setAttribute('fill-opacity', o); });
      panels[2].cells.forEach(([i, j, e]) => {
        const d = Math.abs(K[i][j] - Q[i][j]);
        if (j !== 2 && j !== 5) { err += d; cnt++; }
        setCls(e, 'c-cost'); e.setAttribute('fill-opacity', (.04 + .9 * Math.min(1, d / .8)).toFixed(2));
      });
      const P = panels[1];
      if (mode === 'token') { grp.setAttribute('x', P.x - 3); grp.setAttribute('y', P.y + 3 * c - 3); grp.setAttribute('width', n * c + 4); grp.setAttribute('height', c + 4); }
      else { grp.setAttribute('x', P.x + 3 * c - 3); grp.setAttribute('y', P.y - 3); grp.setAttribute('width', c + 4); grp.setAttribute('height', n * c + 4); }
      f.status(`${bits} bits, one group per ${mode} (outlined) · mean error on ordinary channels: <b>${(err / cnt).toFixed(3)}</b>`);
    }
    seg(f.ctr, [[8, '8 bit'], [4, '4'], [3, '3'], [2, '2']], bits, b => { bits = b; draw(); }, 'Bits');
    seg(f.ctr, [['token', 'per token'], ['channel', 'per channel']], mode, m => { mode = m; draw(); }, 'Grouping');
    draw();
  };

  /* ---------- stack the levers ---------- */
  VIZ.levers = f => {
    const L = 32;
    const opts = {
      width: [['MHA', 'MHA', 8192], ['GQA', 'GQA-8', 2048], ['MLA', 'MLA', 576]],
      layers: [['all', 'every layer', 1], ['cla', 'shared by pairs', .5]],
      reads: [['all', 'read all', 0], ['swa', 'windows 5:1', 1], ['sparse', 'sparse top-2,048', 2]],
      keep: [['all', 'keep all', 1], ['evict', 'evict to 20%', .2], ['comp', 'compress 4×', .25]],
      prec: [['bf16', 'BF16', 2], ['fp8', 'FP8', 1], ['fp4', 'FP4', .5]],
    };
    const st = { width: 'MHA', layers: 'all', reads: 'all', keep: 'all', prec: 'bf16', ni: 7 };
    const wrap = h('div', { class: 'lv' }), rows = h('div', { class: 'lv-rows' }), out = h('div', { class: 'lv-out' });
    const label = { width: 'record width', layers: 'layers', reads: 'reads', keep: 'records kept', prec: 'precision' };
    for (const key of Object.keys(opts)) {
      const r = h('div', { class: 'lv-row' });
      r.append(h('span', {}, label[key]));
      seg(r, opts[key].map(([v, l]) => [v, l]), st[key], v => { st[key] = v; draw(); }, label[key]);
      rows.append(r);
    }
    const cr = h('div', { class: 'lv-row' });
    cr.append(h('span', {}, 'context'));
    slider(cr, { label: '', min: 2, max: 10, value: st.ni, fmt: v => fmtTokens(1024 * 2 ** v), oninput: v => { st.ni = v; draw(); } });
    rows.append(cr);
    const tile = name => {
      const t = h('div', { class: 'tile' }), v = h('div', { class: 'tile-val' }), sub = h('div', { class: 'tile-sub' });
      const bar = h('div', { class: 'tile-bar' }), fill = h('span');
      bar.append(fill);
      const scale = h('div', { class: 'tile-scale' });
      scale.append(h('span', {}, '1 MiB'), h('span', {}, '1 GiB'), h('span', {}, '1 TiB'));
      t.append(h('div', { class: 'tile-label' }, name), v, sub, bar, scale);
      out.append(t);
      return { v, sub, fill };
    };
    const ts = tile('stored per sequence'), tr = tile('read per decode step');
    wrap.append(rows, out);
    f.stage.append(wrap);
    const pick = key => opts[key].find(o => o[0] === st[key])[2];
    function draw() {
      const N = 1024 * 2 ** st.ni, w = pick('width'), s_ = pick('prec');
      const Lc = L * pick('layers'), Nk = N * pick('keep');
      let stored, read;
      if (st.reads === 'swa') {
        const per = Nk / 6 + 5 / 6 * Math.min(Nk, 1024);
        stored = read = Lc * per * w * s_;
      } else {
        stored = Lc * Nk * w * s_;
        read = st.reads === 'sparse' ? Lc * Math.min(Nk, 2048) * w * s_ : stored;
      }
      const base = L * N * 8192 * 2;
      const put = (T, b) => {
        T.v.textContent = fmtBytes(b);
        T.sub.textContent = b >= base ? 'baseline: MHA, BF16' : (base / b >= 100 ? Math.round(base / b) : (base / b).toFixed(1)) + '× less than MHA, BF16';
        const p = Math.max(0, Math.min(1, (Math.log2(b) - 20) / 20));
        T.fill.style.width = (p * 100).toFixed(1) + '%';
      };
      put(ts, stored); put(tr, read);
      f.status(`context <b>${fmtTokens(N)}</b> tokens · ${Lc} cache layers × ${fmtTokens(Math.round(Nk))} records × ${w} numbers × ${s_} byte${s_ === 1 ? '' : 's'}`);
    }
    draw();
  };

  /* ---------- mount ---------- */
  window.KVViz = {
    /* a small copy of the two bills with one factor lit, for the top of each section */
    miniEq(key) {
      const g = equations(true);
      g.querySelectorAll('.fm-f').forEach(b => { b.classList.toggle('on', b.dataset.f === key); b.tabIndex = -1; });
      const wrap = h('div', { class: 'mini-eq' });
      wrap.append(g, h('span', { class: 'mini-scope' }, FACTORS[key].scope));
      return wrap;
    },
    mountAll() {
      document.querySelectorAll('.viz[data-viz]').forEach(el => {
        const fn = VIZ[el.dataset.viz];
        if (!fn) return;
        try { fn(frame(el)); } catch (e) { console.error('figure', el.dataset.viz, e); }
      });
    },
  };
})();
