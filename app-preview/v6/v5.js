/* Brickloop design round 3: the homepage photographs, the header over them, and page transitions. */
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hero = $('.vh'), media = $('#heroPlate'), tod = $('#vhTod'), pause = $('#vhPause');
  const notice = $('.proto');
  const ver = (document.currentScript && new URL(document.currentScript.src).search) || '';
  root.classList.remove('deep'); // the first page has been drawn by now
  if (window.BLLoad) window.BLLoad.done('app');

  /* Header: clear over the photograph, solid once the page moves on */
  const setNotice = () => root.style.setProperty('--nh', (notice ? notice.offsetHeight : 0) + 'px');
  const onHome = () => !$('#home-view').hidden;
  let tick = 0;
  const header = () => {
    tick = 0;
    const over = onHome() && hero && hero.getBoundingClientRect().bottom > Math.max(innerHeight * 0.5, 240);
    root.classList.toggle('over', !!over);
  };
  const ask = () => { if (!tick) tick = requestAnimationFrame(header); };
  setNotice(); header();
  addEventListener('scroll', ask, { passive: true });
  addEventListener('resize', () => { setNotice(); ask(); });
  setTimeout(() => root.classList.remove('arrive'), 3200);
  const menu = $('.menu');
  if (menu) menu.addEventListener('click', () => root.classList.toggle('menu-open', menu.getAttribute('aria-expanded') === 'true'));

  /* Moving between pages: the new page settles in */
  addEventListener('hashchange', () => setTimeout(() => {
    root.classList.remove('menu-open');
    header();
    if (reduce) return;
    const m = $$('main').find(x => !x.hidden);
    if (!m || m.id === 'home-view') return;
    m.classList.remove('pt'); void m.offsetWidth; m.classList.add('pt');
  }, 0));

  /* The homepage photographs: morning, golden hour and night, one after another */
  if (!hero || !media || !tod) return;
  const SLIDE = 7000, order = ['gold', 'dusk', 'dawn'];
  let at = 'gold', timer = 0, playing = false, stopped = reduce, inView = true;
  let gl = null, glAsked = false, begun = false;
  hero.style.setProperty('--slide', SLIDE / 1000 + 's');

  const wake = img => {
    if (img && img.dataset.src) { img.srcset = img.dataset.srcset; img.src = img.dataset.src; img.removeAttribute('data-src'); img.removeAttribute('data-srcset'); }
    return !img || img.complete ? Promise.resolve() : new Promise(r => { img.addEventListener('load', r, { once: true }); img.addEventListener('error', r, { once: true }); });
  };
  const show = async k => {
    at = k;
    $$('[data-tod]', tod).forEach(b => b.setAttribute('aria-pressed', b.dataset.tod === k));
    const img = $('img.' + k, media);
    await wake(img);
    if (at !== k) return;
    $$('img', media).forEach(i => i.classList.toggle('on', i === img));
    hero.dispatchEvent(new CustomEvent('bl:tod', { detail: { k } }));
  };
  const schedule = () => {
    clearTimeout(timer);
    const run = !stopped && inView && !document.hidden;
    if (run !== playing) { playing = run; hero.classList.toggle('playing', run); hero.dispatchEvent(new CustomEvent('bl:play', { detail: { run } })); }
    if (!run) return;
    // restart the progress line for the photo now showing
    const cur = $(`[data-tod="${at}"]`, tod); cur.setAttribute('aria-pressed', 'false'); void cur.offsetWidth; cur.setAttribute('aria-pressed', 'true');
    timer = setTimeout(async () => { await show(order[(order.indexOf(at) + 1) % order.length]); schedule(); }, SLIDE);
  };

  tod.addEventListener('click', async e => {
    const b = e.target.closest('[data-tod]');
    if (b) { await show(b.dataset.tod); schedule(); return; }
    if (e.target.closest('#vhPause')) {
      stopped = !stopped;
      pause.textContent = stopped ? 'Play' : 'Pause';
      pause.setAttribute('aria-label', stopped ? 'Play the photos' : 'Pause the photos');
      schedule();
    }
  });
  if (pause) {
    if (reduce) pause.remove();
    else { pause.hidden = false; pause.setAttribute('aria-label', 'Pause the photos'); }
  }
  if ('IntersectionObserver' in window) new IntersectionObserver(es => { inView = es[0].isIntersecting && onHome(); schedule(); if (inView && begun) startGl(); }).observe(hero);
  document.addEventListener('visibilitychange', schedule);
  addEventListener('hashchange', () => setTimeout(() => { inView = onHome(); schedule(); }, 0));

  /* A finer layer over the photographs, drawn with three.js (about 120 KB, loaded last).
     Only where it can run smoothly: motion allowed, no data saver, a capable device and a real graphics chip.
     Without it, or if it fails, the photographs above simply carry on. */
  const conn = navigator.connection || {};
  const force = /[?&]gl=force(&|$)/.test(location.search); // for testing on machines without a graphics chip
  const capable = () => force || !reduce && !conn.saveData && !/(^|-)2g|3g/.test(conn.effectiveType || '') &&
    (navigator.deviceMemory || 8) >= 4 && (navigator.hardwareConcurrency || 8) >= 4 &&
    !!window.WebGLRenderingContext && !!window.ResizeObserver && 'noModule' in document.createElement('script');
  const startGl = () => {
    if (glAsked || !capable() || !onHome()) return;
    glAsked = true;
    import(new URL('vendor/hero-gl.js' + ver, document.baseURI).href)
      .then(m => { gl = m.start(hero, media, { at, playing, force }); })
      .catch(() => { /* the photographs stay as they are */ });
  };

  // Bring the other two photos in once the page has settled, then start
  const begin = () => setTimeout(() => {
    $$('img[data-src]', media).forEach(wake); schedule(); begun = true;
    const idle = window.requestIdleCallback || (f => setTimeout(f, 600));
    idle(() => { if (inView) startGl(); }, { timeout: 3000 });
  }, 1800);
  addEventListener('hashchange', () => setTimeout(() => { if (!glAsked && onHome() && document.readyState === 'complete') startGl(); }, 400));
  document.readyState === 'complete' ? begin() : addEventListener('load', begin, { once: true });
})();
