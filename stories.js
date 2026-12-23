/* Different lives. Different homes. (BL-005 + BL-006) on the homepage, right after the Life Profile.
   One story at a time; the visitor moves with the tabs, the arrows, the keyboard or a swipe. Nothing moves by itself.
   Story 01 opens the time calculator in place. Every other call to action hands the story's priority to the
   Life Profile, which does the matching (BL-004 advisor tags) and, when nothing fits, offers personal sourcing.
   The calculator's numbers stay in this tab. Analytics send event names and the story's fixed name only. */
(() => {
  // The Life Profile loads after the catalogue, so it is looked up when needed rather than at start.
  const K = window.BLStoriesCore, Dx = () => window.BLDiscovery;
  const root = document.getElementById('lsBook');
  if (!K || !root) return;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const N = K.STORIES.length, pad = n => String(n).padStart(2, '0');
  const priLabel = id => ((window.BLDiscoveryCore && window.BLDiscoveryCore.PRIORITIES.find(p => p.id === id)) || {}).label || id;
  // Events wait (briefly) for the Life Profile's sender, which applies the same opt-outs and visit id.
  const queue = [];
  let flushing = 0;
  const flush = () => { const D = Dx(); if (!D || !D.track) return false; while (queue.length) { const [e, x] = queue.shift(); try { D.track(e, x); } catch (err) { /* never in the way */ } } return true; };
  const track = (event, extra = {}) => {
    queue.push([event, extra]);
    if (flush() || flushing) return;
    let tries = 0;
    flushing = setInterval(() => { if (flush() || ++tries > 60) { clearInterval(flushing); flushing = 0; queue.length = 0; } }, 500);
  };
  const once = (flag, f) => { try { if (sessionStorage.getItem(flag)) return; sessionStorage.setItem(flag, '1'); } catch (e) { /* send anyway */ } f(); };

  let at = 0;                       // the story on show
  let seen = false;                 // the section has been on screen
  try { const i = K.STORY_IDS.indexOf(sessionStorage.getItem('bl-story')); if (i >= 0) at = i; } catch (e) { /* first story */ }

  /* ---------- Markup ---------- */
  const tabs = () => `<div class="ls-nav">
      <div class="ls-tabs" role="tablist" aria-label="Stories">${K.STORIES.map((s, i) => `<button type="button" role="tab" class="ls-tab" id="ls-tab-${s.id}" aria-controls="ls-p-${s.id}" aria-selected="${i === at}" tabindex="${i === at ? 0 : -1}"><span class="ls-tn" aria-hidden="true">${pad(i + 1)}</span>${esc(s.label)}</button>`).join('')}</div>
      <div class="ls-step">
        <button type="button" class="ls-arw" data-ls="prev" aria-label="Previous story"><span aria-hidden="true">←</span></button>
        <button type="button" class="ls-arw" data-ls="next" aria-label="Next story"><span aria-hidden="true">→</span></button></div>
    </div>`;
  const panel = (s, i) => `<div class="ls-panel" role="tabpanel" id="ls-p-${s.id}" aria-labelledby="ls-tab-${s.id}"${i === at ? '' : ' hidden'}>
      <figure class="ls-art"><img src="${esc(s.art)}?v=bl5" width="720" height="600" alt="${esc(s.alt)}" loading="${i === at ? 'eager' : 'lazy'}" decoding="async" data-art="${s.id}" data-final="${s.final}">
        <div class="ls-fnav"><button type="button" class="ls-arw" data-ls="prev" aria-label="Previous story"><span aria-hidden="true">←</span></button><button type="button" class="ls-arw" data-ls="next" aria-label="Next story"><span aria-hidden="true">→</span></button></div></figure>
      <div class="ls-copy">
        <p class="ls-no" aria-hidden="true">${pad(i + 1)} / ${pad(N)}</p>
        <h3 class="ls-sh" tabindex="-1">${esc(s.headline)}</h3>
        <p class="ls-text">${s.copy.map(esc).join(' ')}</p>
        <button type="button" class="ls-cta" data-ls="cta" data-story="${s.id}"${s.action === 'calculator' ? ' aria-expanded="false" aria-controls="ls-calc"' : ''}>${esc(s.cta)} <span class="ls-ar" aria-hidden="true">${s.action === 'calculator' ? '↓' : '→'}</span></button>
        <div class="ls-choice" data-choice="${s.id}" hidden></div>
      </div>
    </div>`;

  /* ---------- Calculator (BL-006) ---------- */
  const F = K.FIELDS;
  let V = K.defaults(), touched = false, doneTimer = 0, sayTimer = 0;
  const field = key => {
    const f = F[key], hint = key === 'current' || key === 'potential' ? '<span class="ls-hint">Round trip, door to door and back</span>' : '';
    return `<div class="ls-f" data-f="${key}">
        <div class="ls-fl"><label for="ls-${key}-n" id="ls-${key}-l">${esc(f.label)}</label>${hint}</div>
        <div class="ls-fr">
          <input type="range" id="ls-${key}-r" min="${f.min}" max="${f.max}" step="${f.step}" value="${V[key]}" aria-labelledby="ls-${key}-l" aria-describedby="ls-${key}-e" data-k="${key}">
          <span class="ls-in"><input type="number" id="ls-${key}-n" inputmode="numeric" min="${f.min}" max="${f.max}" step="1" value="${V[key]}" aria-describedby="ls-${key}-u ls-${key}-e" data-k="${key}"><span id="ls-${key}-u">${f.unit === 'minutes' ? 'min' : f.unit}</span></span>
        </div>
        <p class="ls-err" id="ls-${key}-e"></p>
      </div>`;
  };
  const calcBox = () => `<div class="ls-calc" id="ls-calc" role="region" aria-labelledby="ls-calc-h" hidden>
      <div class="ls-ci">
        <div class="ls-cin">
          <div class="ls-ctop"><h3 class="ls-ch" id="ls-calc-h" tabindex="-1">What would you do with a little more time?</h3>
            <button type="button" class="ls-close" data-ls="close" aria-label="Close the time calculator">Close</button></div>
          <p class="ls-csub">A few minutes saved each day can add up to something surprisingly meaningful.</p>
          ${field('current')}${field('potential')}${field('days')}
          <details class="ls-more"><summary>Working weeks per year <span class="ls-wk">${V.weeks}</span></summary>${field('weeks')}</details>
          <p class="ls-note">The starting numbers are illustrative assumptions. Brickloop has not checked any travel times. Change them to match your own.</p>
          <button type="button" class="ls-reset" data-ls="reset">Reset to the starting numbers</button>
        </div>
        <div class="ls-out" id="ls-out"></div>
      </div>
      <p class="lp-vh" role="status" aria-live="polite" id="ls-say"></p>
    </div>`;
  function result() {
    const r = K.describe(V);
    return `<p class="ls-big ${r.direction}"><span class="ls-bn">${esc(r.big)}</span><span class="ls-bs">${esc(r.small)}</span></p>
      <p class="ls-line">${esc(r.line)}</p>
      ${r.weekly ? `<p class="ls-wkly">${esc(r.weekly)}</p>` : ''}
      ${r.moments.length ? `<p class="ls-mh">What that time could hold, on an ordinary working day</p><ul class="ls-mom">${r.moments.map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
      ${r.basis ? `<p class="ls-basis">Worked out as ${esc(r.basis)} ${r.direction === 'saved' ? 'The time comes back a little each commuting day.' : ''}</p>` : ''}
      <div class="ls-go"><button type="button" class="ls-find" data-ls="commute-homes">Find homes that could shorten my commute <span aria-hidden="true">→</span></button>
        <p class="ls-gonote">We show a home only where an advisor has noted something about the commute, and we never quote travel times we have not checked.</p></div>`;
  }
  function draw() {
    root.innerHTML = tabs() + `<div class="ls-pages">${K.STORIES.map(panel).join('')}</div>` + calcBox();
    $('#ls-out', root).innerHTML = result();
  }

  /* ---------- Moving between stories ---------- */
  function go(i, how, focusTab) {
    i = (i + N) % N;
    if (i === at) return;
    const prev = $$('.ls-panel', root)[at], next = $$('.ls-panel', root)[i];
    pending = null; at = i;
    try { sessionStorage.setItem('bl-story', K.STORIES[at].id); } catch (e) { /* fine */ }
    $$('.ls-tab', root).forEach((t, k) => { t.setAttribute('aria-selected', k === at); t.tabIndex = k === at ? 0 : -1; });
    closeCalc(false);
    const focused = document.activeElement;
    prev.hidden = true; next.hidden = false;
    $$('.ls-choice', root).forEach(c => { c.hidden = true; c.innerHTML = ''; });
    if (!reduce()) { next.classList.add('ls-enter'); requestAnimationFrame(() => requestAnimationFrame(() => next.classList.remove('ls-enter'))); }
    const img = $('img', next); if (img) img.loading = 'eager';
    // Preload the next drawing so a step forward feels immediate
    const ahead = $$('.ls-panel img', root)[(at + 1) % N]; if (ahead) ahead.loading = 'eager';
    if (how === 'arrow' && prev.contains(focused)) {
      const action = focused.dataset.ls === 'prev' ? 'prev' : 'next';
      $(`[data-ls="${action}"]`, next).focus({preventScroll:true});
    }
    if (focusTab) $$('.ls-tab', root)[at].focus();
    else if (how === 'swipe' || how === 'arrow') $('#ls-say-nav').textContent = `Story ${at + 1} of ${N}: ${K.STORIES[at].headline}`;
    track('story_navigated', { story: K.STORIES[at].id });
    viewed();
  }
  const viewed = () => { if (seen) once('bl-story-seen-' + K.STORIES[at].id, () => track('story_viewed', { story: K.STORIES[at].id })); };

  /* ---------- Calls to action ---------- */
  function openCalc() {
    const box = $('#ls-calc', root), cta = $('#ls-p-time .ls-cta', root);
    if (!box.hidden) return $('#ls-calc-h', root).focus();
    box.hidden = false; cta.setAttribute('aria-expanded', 'true');
    if (!reduce()) { box.classList.add('ls-enter'); requestAnimationFrame(() => requestAnimationFrame(() => box.classList.remove('ls-enter'))); }
    $('#ls-calc-h', root).focus({ preventScroll: true });
    const top = box.getBoundingClientRect().top;
    if (top > innerHeight * .7) box.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'start' });
    track('calculator_opened', { story: 'time' });
  }
  function closeCalc(focus = true) {
    const box = $('#ls-calc', root), cta = $('#ls-p-time .ls-cta', root);
    if (!box || box.hidden) return;
    clearTimeout(doneTimer); clearTimeout(sayTimer);
    box.hidden = true; cta.setAttribute('aria-expanded', 'false');
    if (focus) cta.focus();
  }
  // Hand the story to the Life Profile. A profile the buyer already has is never changed without asking.
  let pending;
  window.addEventListener('bl-discovery-ready', () => {
    if (pending && pending.story === K.STORIES[at] && !$('#home-view').hidden) toProfile(pending.story, pending.context);
    pending = null;
  });
  function toProfile(story, context = story.id === 'quiet' ? 'quiet' : '') {
    const D = Dx();
    if (!D || !D.fromStory) {
      pending = { story, context };
      $('#ls-say-nav').textContent = 'Loading homes…';
      return;
    }
    const h = K.handoff(D.state(), story.id, { context });
    if (h.kind === 'conflict') return ask(story, h, context);
    D.fromStory(h.next);
  }
  function ask(story, h, context) {
    const box = $(`[data-choice="${story.id}"]`, root), cur = Dx().state().priorities;
    const theirs = priLabel(cur[0]).toLowerCase();
    const want = context === 'commute' ? 'a shorter work commute' : story.priorities.map(priLabel).join(' and ').toLowerCase();
    box.innerHTML = `<p class="ls-ask" id="ls-ask-${story.id}">Your Life Profile leads with ${esc(theirs)}. Look for ${esc(want)} instead, or keep your answers? Your budget stays as it is.</p>
      <div class="ls-askb" role="group" aria-labelledby="ls-ask-${story.id}"><button type="button" class="ls-use" data-ls="use">Use this story</button><button type="button" class="ls-keep" data-ls="keep">Keep my answers</button></div>`;
    box.hidden = false;
    box._context = context; box._story = story;
    $('.ls-use', box).focus();
  }

  /* ---------- Events ---------- */
  root.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t || !root.contains(t)) return;
    if (t.matches('.ls-tab')) return go($$('.ls-tab', root).indexOf(t), 'tab');
    const act = t.dataset.ls;
    if (act === 'prev') return go(at - 1, 'arrow');
    if (act === 'next') return go(at + 1, 'arrow');
    if (act === 'cta') {
      const s = K.byId(t.dataset.story);
      track('story_cta_selected', { story: s.id });
      return s.action === 'calculator' ? openCalc() : toProfile(s);
    }
    if (act === 'close') { pending = null; return closeCalc(); }
    if (act === 'reset') {
      V = K.defaults();
      Object.keys(F).forEach(k => { $(`#ls-${k}-r`, root).value = V[k]; $(`#ls-${k}-n`, root).value = V[k]; err(k, ''); });
      bad.clear();
      return update(false);
    }
    if (act === 'commute-homes') { track('story_cta_selected', { story: 'time' }); return toProfile(K.byId('time'), 'commute'); }
    if (act === 'use' || act === 'keep') {
      const box = t.closest('.ls-choice');
      // Re-read the profile in case the buyer edited the budget while the prompt was open.
      const h = K.handoff(Dx().state(), box._story.id, { context: box._context });
      box.hidden = true; box.innerHTML = '';
      return Dx().fromStory(act === 'use' && h.use ? h.use : h.next);
    }
  });
  // Tabs: arrow keys, Home and End move between stories (WAI-ARIA tabs, selection follows focus)
  root.addEventListener('keydown', e => {
    if (!e.target.matches('.ls-tab')) return;
    const k = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: N - 1 }[e.key];
    if (k == null) return;
    e.preventDefault();
    go(k, 'key', true);
  });
  // Calculator inputs: the slider and the number box stay in step; results change as you go
  function err(k, msg) {
    const n = $(`#ls-${k}-n`, root), p = $(`#ls-${k}-e`, root);
    p.textContent = msg; n.setAttribute('aria-invalid', msg ? 'true' : 'false');
  }
  function update(adjusted = true) {
    $('#ls-out', root).innerHTML = result();
    const wk = $('.ls-wk', root); if (wk) wk.textContent = V.weeks;
    clearTimeout(sayTimer);
    sayTimer = setTimeout(() => { $('#ls-say', root).textContent = K.describe(V).announce; }, 700);
    clearTimeout(doneTimer);
    if (!adjusted) return;
    if (!touched) { touched = true; once('bl-calc-adj', () => track('calculator_adjusted', { story: 'time' })); }
    // Completed: the visitor changed something and then let the result stand for two seconds
    doneTimer = setTimeout(() => once('bl-calc-done', () => track('calculator_completed', { story: 'time' })), 2000);
  }
  // QA 23 Dec (BL-QA-008): while any number is invalid the result and its button are taken away, so nothing on screen
  // or read aloud is worked out from numbers the visitor can no longer see, and they cannot go on with them.
  const bad = new Set();
  function hold() {
    clearTimeout(doneTimer); clearTimeout(sayTimer);
    const msg = 'Fix the highlighted number to see your result.';
    $('#ls-out', root).innerHTML = `<p class="ls-wait">${msg}</p>`;
    sayTimer = setTimeout(() => { $('#ls-say', root).textContent = msg; }, 700);
  }
  root.addEventListener('input', e => {
    const k = e.target.dataset.k; if (!k) return;
    const r = K.read(k, e.target.value);
    if (r.error) { bad.add(k); err(k, r.error); hold(); return; }
    err(k, '');
    bad.delete(k);
    V[k] = r.value;
    const other = e.target.type === 'range' ? $(`#ls-${k}-n`, root) : $(`#ls-${k}-r`, root);
    if (other && String(other.value) !== String(r.value)) other.value = r.value;
    if (bad.size) return hold();
    update();
  });
  // Leaving a number box with a problem puts back the last good value, so the result always matches the boxes
  root.addEventListener('change', e => {
    const k = e.target.dataset.k; if (!k || e.target.type !== 'number') return;
    if (!bad.has(k)) return;
    e.target.value = V[k]; err(k, ''); bad.delete(k);
    if (bad.size) hold(); else update(false);
  });

  // Swipe between stories on touch screens. Vertical scrolling is left alone.
  let sx = 0, sy = 0, swiping = false;
  root.addEventListener('touchstart', e => {
    swiping = false;
    if (!e.target.closest('.ls-panel') || e.touches.length !== 1) return;
    swiping = true; sx = e.touches[0].clientX; sy = e.touches[0].clientY;
  }, { passive: true });
  root.addEventListener('touchcancel', () => { swiping = false; });
  root.addEventListener('touchend', e => {
    if (!swiping) return; swiping = false;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) go(at + (dx < 0 ? 1 : -1), 'swipe');
  }, { passive: true });

  /* ---------- Start ---------- */
  draw();
  root.insertAdjacentHTML('beforeend', '<p class="lp-vh" role="status" aria-live="polite" id="ls-say-nav"></p>');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(x => {
      if (!x.isIntersecting) return;
      io.disconnect(); seen = true;
      once('bl-stories-seen', () => track('lifestyle_viewed', { story: K.STORIES[at].id }));
      viewed();
    }), { threshold: 0.33 });
    io.observe(root);
  }
  // From the Life Profile's "Back to the story" link
  function focusStory(id) {
    const i = Math.max(0, K.STORY_IDS.indexOf(id));
    if (i !== at) go(i, 'back');
    const sec = document.getElementById('life-stories');
    sec.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'start' });
    const h = $$('.ls-panel', root)[at].querySelector('.ls-sh'); h && h.focus({ preventScroll: true });
  }
  window.BLStories = { focusStory, state: () => ({ at, values: { ...V } }) };
})();
