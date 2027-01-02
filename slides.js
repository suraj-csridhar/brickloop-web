/* The homepage hero's six collection scenes (2 Jan 2027), with hero.css.
   One scene at a time, changing every 7 seconds with a slow crossfade. The next picture is fetched before it is shown, so the
   hero never fades to an empty frame; only the first picture is fetched with the page (the preload in index.html).
   It stops while the pointer is over the hero, while anything in it has keyboard focus, while the visitor has paused it,
   while the hero is off the screen or the tab is hidden. With "reduce motion" it stays on the first scene; the lines under
   the buttons still switch scenes, at once. Each collection's name links to its row of homes when that row is on the page
   (collections.js leaves out a collection with no live homes, and filters can hide one); otherwise the name is plain text. */
(() => {
  const root = document.getElementById('top');
  if (!root || !root.classList.contains('cx')) return;
  const $$ = s => [...root.querySelectorAll(s)];
  const pics = $$('.cx-pic'), slides = $$('.cx-slide'), dots = $$('.cx-dot'), play = root.querySelector('.cx-play');
  const live = root.querySelector('.cx-slides'), box = root.querySelector('.cx-box');
  const N = slides.length, EVERY = 7000;
  const mq = matchMedia('(prefers-reduced-motion: reduce)');
  let at = 0, timer = 0, paused = false, hover = false, focus = false, seen = false, busy = false;

  // Fetch a scene's picture (both the phone crop and the wide one are listed; the browser takes the one it needs)
  function fill(n) {
    const pic = pics[n];
    pic.querySelectorAll('[data-srcset]').forEach(e => { e.srcset = e.getAttribute('data-srcset'); e.removeAttribute('data-srcset'); });
    const img = pic.querySelector('img');
    if (img.hasAttribute('data-src')) { img.src = img.getAttribute('data-src'); img.removeAttribute('data-src'); }
    return img;
  }
  function load(n) {
    const img = fill(n);
    if (img.complete && img.naturalWidth) return Promise.resolve();
    // Shown after at most 4 seconds even on a slow connection, so the words and the controls never wait on a picture
    return new Promise(ok => { const t = setTimeout(ok, 4000); const done = () => { clearTimeout(t); ok(); };
      img.addEventListener('load', done, { once: true }); img.addEventListener('error', done, { once: true }); });
  }

  function show(n, byVisitor) {
    at = (n + N) % N;
    pics.forEach((p, k) => p.classList.toggle('is-on', k === at));
    slides.forEach((s, k) => { const on = k === at; s.classList.toggle('is-on', on); s.toggleAttribute('inert', !on); on ? s.removeAttribute('aria-hidden') : s.setAttribute('aria-hidden', 'true'); });
    dots.forEach((d, k) => { if (k === at) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
    // Screen readers hear the new headline only when the visitor changed it, not every 7 seconds
    live.setAttribute('aria-live', byVisitor ? 'polite' : 'off');
  }

  const running = () => !mq.matches && !paused && !hover && !focus && seen && !document.hidden;
  function schedule() {
    clearTimeout(timer);
    if (!running()) return;
    const next = (at + 1) % N;
    load(next); // fetched well before it is needed
    timer = setTimeout(async () => {
      await load(next);
      if (!running()) return;
      show(next, false);
      schedule();
    }, EVERY);
  }
  async function go(n) {
    if (busy) return; busy = true;
    const k = (n + N) % N;
    dots.forEach((d, j) => { if (j === k) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
    await load(k);
    show(k, true);
    busy = false;
    schedule();
  }

  function setPaused(p) {
    paused = p;
    root.classList.toggle('is-paused', p);
    play.setAttribute('aria-label', p ? 'Play the slideshow' : 'Pause the slideshow');
    if (p) { clearTimeout(timer); live.setAttribute('aria-live', 'polite'); } else schedule();
  }
  play.addEventListener('click', () => setPaused(!paused));
  dots.forEach((d, k) => {
    d.addEventListener('click', () => go(k));
    d.addEventListener('keydown', e => {
      const m = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!m) return;
      e.preventDefault();
      const j = (k + m + N) % N;
      dots[j].focus(); go(j);
    });
  });

  // Stops under the pointer (a mouse, not a finger) and while focus is inside; starts again on leaving
  box.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { hover = true; clearTimeout(timer); } });
  box.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { hover = false; schedule(); } });
  root.addEventListener('focusin', () => { focus = true; clearTimeout(timer); });
  root.addEventListener('focusout', e => { if (!root.contains(e.relatedTarget)) { focus = false; schedule(); } });
  document.addEventListener('visibilitychange', schedule);
  mq.addEventListener('change', schedule);
  // Only while the hero is on the screen (not on other pages, not after scrolling down to the homes)
  new IntersectionObserver(es => {
    seen = es[es.length - 1].isIntersecting;
    if (seen) load(at).then(schedule); else clearTimeout(timer);
  }, { threshold: 0.35 }).observe(box);

  // Each collection's name links to its row when the row is on the page
  function links() {
    slides.forEach(s => {
      const a = s.querySelector('.cx-to'), key = a.dataset.coll, row = document.getElementById('c-' + key);
      const on = !!row && !row.closest('[hidden]');
      if (on) { a.href = '#c-' + key; a.dataset.to = 'c-' + key; a.setAttribute('aria-label', a.dataset.label); }
      else { a.removeAttribute('href'); delete a.dataset.to; a.removeAttribute('aria-label'); }
    });
  }
  slides.forEach(s => { const a = s.querySelector('.cx-to'); a.dataset.label = a.getAttribute('aria-label'); });
  links();
  document.addEventListener('bl-cards', links); // collections.js redraws the rows (first load, filters)
  // Keyboard and screen reader users carry on from the collection's title (app.js scrolls to it)
  root.addEventListener('click', e => {
    const a = e.target.closest('.cx-to[href]'); if (!a) return;
    const h = document.getElementById(a.dataset.to + '-h'); if (!h) return;
    h.setAttribute('tabindex', '-1');
    setTimeout(() => h.focus({ preventScroll: true }), 0);
  });

  window.BLSlides = { show: go, pause: () => setPaused(true), play: () => setPaused(false), get at() { return at; }, get running() { return running(); } };
})();
