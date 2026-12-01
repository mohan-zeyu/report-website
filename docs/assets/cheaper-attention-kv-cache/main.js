/* Cheaper Attention on KV Cache: math, colours, contents, the bill panel and the theme. */
(() => {
  'use strict';

  /* math: render, then colour queries, keys and values the same way as the figures */
  if (window.renderMathInElement) {
    renderMathInElement(document.body, {
      delimiters: [{ left: '\\[', right: '\\]', display: true }, { left: '\\(', right: '\\)', display: false }],
      throwOnError: false,
    });
  }
  const COLOUR = { q: 'vq', k: 'vk', v: 'vv', Q: 'vq', K: 'vk', V: 'vv' };
  document.querySelectorAll('.post .katex .mord.mathnormal').forEach(e => {
    const cls = COLOUR[e.textContent];
    if (cls && !e.closest('.msupsub')) e.classList.add(cls);
  });

  /* figures, and the formula with this section's factor lit under each factor heading */
  if (window.KVViz) {
    window.KVViz.mountAll();
    document.querySelectorAll('.post section.level2').forEach(sec => {
      const f = sec.dataset.factor;
      if (f && f !== 'all') sec.querySelector('h2').after(window.KVViz.miniEq(f));
    });
  }

  /* contents and the bill: light up the current section and the factor it shrinks */
  const links = new Map([...document.querySelectorAll('.toc a')].map(a => [a.getAttribute('href').slice(1), a]));
  const chips = [...document.querySelectorAll('.chip')];
  const sections = [...document.querySelectorAll('.post section.level2')];
  function activate(sec) {
    links.forEach((a, id) => a.classList.toggle('active', id === sec.id));
    const f = sec.dataset.factor || 'all';
    chips.forEach(c => {
      c.classList.toggle('lit', f !== 'all' && c.dataset.f === f);
      c.classList.toggle('dim', f !== 'all' && c.dataset.f !== f);
    });
  }
  function onScroll() {
    const y = window.scrollY + window.innerHeight * .3;
    let cur = sections[0];
    for (const s of sections) if (s.offsetTop <= y) cur = s;
    if (cur) activate(cur);
    const max = document.documentElement.scrollHeight - window.innerHeight;
    document.querySelector('.progress-bar').style.width = (max > 0 ? 100 * window.scrollY / max : 0) + '%';
  }
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (!ticking) { ticking = true; requestAnimationFrame(() => { onScroll(); ticking = false; }); }
  }, { passive: true });
  onScroll();

  /* theme: follow the system until the reader chooses */
  document.querySelector('.theme-toggle').addEventListener('click', () => {
    const root = document.documentElement;
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = dark ? 'light' : 'dark';
    try { localStorage.setItem('kv-theme', root.dataset.theme); } catch (e) {}
  });
})();
