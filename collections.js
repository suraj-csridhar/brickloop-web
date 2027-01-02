/* Residential discovery (1 Jan 2027, Suraj's "Residential Discovery & Listings Revamp"; refined the same day by the
   "Post-Revamp Defect Resolution" spec, BL-01, BL-06 and BL-10).
   The homepage's homes, grouped into collections on one continuous page: First Look always first, then the six lifestyle
   collections in the order a Super Admin sets (Team console → Listings → Collections). Scroll down for the next collection,
   sideways (or the arrows, shown only when a row overflows) for more homes in one. No tabs, no automatic rotation.
   2 Jan 2027, "Airbnb-Inspired Property Discovery Redesign": each collection is its title, one short line and a row of cards,
   one below the other. Cards keep one width and image shape at a given screen size: 6 on large screens, 5 on desktops, 4 on
   laptops, 3 on tablets and about 1.5 on phones, so the next home peeks in. One or two homes stay at that card size, never
   stretched, repeated or padded with empty cards. Empty lifestyle collections are left out; First Look keeps its launch alert.
   Filters (location, budget, property type, configuration, possession) narrow every collection at once.
   Empty states: no matching homes, no launches, no published homes, and a failed load (with Retry) each say what they are,
   with one main action. Works with app.js (the card, BLUI), possession.js and collections.css. */
(() => {
  const U = window.BLUI, BL = window.BL, P = window.BLPoss, root = document.getElementById('discover');
  if (!U || !root || !P) return;
  const { L, esc, $, $$, ccard, catalog } = U;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Numbers for filtering only: the indicative starting price in lakh and the bedroom counts.
  const lakh = l => l.priceFrom ? l.priceFrom / 1e5 : (m => m ? +m[1] * (m[2] === 'Cr' ? 100 : 1) : 0)(/([\d.]+)\s*(Cr|L)/.exec(l.price || ''));
  const bhks = l => /BHK/i.test(l.cfg || '') ? (String(l.cfg).match(/\d+(\.\d)?/g) || []).map(Number).filter(n => n > 0 && n < 10) : [];

  const BUDGETS = [['0-100', 'Under ₹1 Cr'], ['100-200', '₹1 to 2 Cr'], ['200-400', '₹2 to 4 Cr'], ['400-99999', 'Above ₹4 Cr']];
  const CFGS = [['1', '1 BHK'], ['2', '2 BHK'], ['3', '3 BHK'], ['4', '4 BHK'], ['5', '5 BHK or more'], ['plot', 'Plots and land']];
  const FILTERS = [
    ['loc', 'All locations', () => [...new Set(L.filter(l => l.coll).map(l => l.mm).filter(Boolean))].sort().map(m => [m, m])],
    ['budget', 'Any budget', () => BUDGETS],
    ['type', 'Property type', () => U.SUBTYPES.map(([k, t]) => [k, t])],
    ['cfg', 'Configuration', () => CFGS],
    ['poss', 'Possession', () => [['ready', 'Ready to move'], ['2', 'Within 2 years'], ['4', 'In 2 to 4 years'], ['later', 'More than 4 years']]],
  ];
  const F = { loc: '', budget: '', type: '', cfg: '', poss: '' };
  const on = () => Object.values(F).filter(Boolean).length;
  function fits(l) {
    if (F.loc && l.mm !== F.loc) return false;
    if (F.budget) { const [a, b] = F.budget.split('-').map(Number), p = lakh(l); if (!p || p < a || p >= b) return false; }
    if (F.type && U.primaryOf(l) !== F.type) return false;
    if (F.cfg === 'plot') { if (!['plot', 'farm'].includes(U.primaryOf(l))) return false; }
    else if (F.cfg) { const n = +F.cfg, xs = bhks(l); if (!xs.some(x => n === 5 ? x >= 5 : Math.floor(x) === n)) return false; }
    if (F.poss) {
      // Ready to move only from a confirmed status (BL-03); a passed date does not make a home ready.
      if (F.poss === 'ready') return P.ready(l.pz);
      const y = P.yearsAway(l.pz);
      if (l.pz.status !== 'expected' || y === null) return false;
      if (F.poss === '2' && y > 2) return false;
      if (F.poss === '4' && (y <= 2 || y > 4)) return false;
      if (F.poss === 'later' && y <= 4) return false;
    }
    return true;
  }
  // The requirement form opens with the filters already chosen (BL-10), in its own words.
  const TYPE_WORD = { apartment: 'Apartment', villa: 'Villa', plot: 'Plot' }, SIZE_WORD = { 1: '1 BHK', 2: '2 BHK', 3: '3 BHK', 4: '4 BHK or more', 5: '4 BHK or more' };
  const prefill = () => JSON.stringify(Object.fromEntries(Object.entries({
    budget: (BUDGETS.find(([k]) => k === F.budget) || [])[1], loc: F.loc,
    ptype: F.cfg === 'plot' ? 'Plot' : TYPE_WORD[F.type], size: SIZE_WORD[F.cfg],
  }).filter(([, v]) => v)));

  const meta = () => (BL.homeCollections || []).filter(c => c && c.key).slice().sort((a, b) => (a.key === 'first_look' ? -1 : b.key === 'first_look' ? 1 : a.order - b.order));
  const inOrder = xs => xs.map((l, i) => [l, i]).sort((a, b) => ((a[0].corder ?? 1e6) - (b[0].corder ?? 1e6)) || a[1] - b[1]).map(x => x[0]);

  // 2 Jan 2027 (Suraj's "Airbnb-Inspired Property Discovery Redesign"): every collection reads top to bottom, title, one short
  // line, then its row of cards, all on one left edge. The round previous and next buttons sit at the right of the title and
  // show only when the row has more homes than fit. The accent line stays in the database but is not shown on the homepage.
  function head(c, n) {
    const id = 'c-' + c.key;
    return `<div class="cl-head">
      <div class="cl-top"><h2 class="cl-h" id="${id}-h">${esc(c.name)}</h2>
        ${n > 1 ? `<div class="cl-ctl cl-fit"><button type="button" class="cl-arr" data-dir="-1" aria-controls="${id}-row" aria-label="Previous homes in ${esc(c.name)}" disabled><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M10 3 5 8l5 5"/></svg></button><button type="button" class="cl-arr" data-dir="1" aria-controls="${id}-row" aria-label="More homes in ${esc(c.name)}"><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="m6 3 5 5-5 5"/></svg></button></div>` : ''}</div>
      ${c.write ? `<p class="cl-w">${esc(c.write)}</p>` : ''}
    </div>`;
  }
  // First Look without homes: one line, and Notify me only when no other notify prompt is on the page. Every row keeps the same
  // card width whatever the number of homes: one home is one card, never stretched, repeated or padded with empty cards.
  function section(c, homes, quiet) {
    const id = 'c-' + c.key;
    const body = !homes.length
      ? `<div class="cl-empty"><p class="cl-eh">${on() ? 'No launches match these filters.' : 'Waiting for the next launch near you?'}</p>
          ${quiet ? '' : '<button type="button" class="btn ghost" data-lead="launch_alert">Notify me</button>'}</div>`
      : `<div class="cl-row" id="${id}-row" tabindex="-1">${homes.map(l => ccard(l)).join('')}</div>`;
    return `<section class="cl${c.key === 'first_look' ? ' cl-first' : ''}" id="${id}" aria-labelledby="${id}-h" data-key="${esc(c.key)}" data-n="${homes.length}">${head(c, homes.length)}${body}</section>`;
  }

  function filterBar() {
    return `<div class="df" role="group" aria-label="Filter homes">
      <div class="df-s">${FILTERS.map(([k, t, opts]) => `<label class="df-f"><span class="sr">${esc(t)}</span><select data-df="${k}" aria-label="${esc(t)}"><option value="">${esc(t)}</option>${opts().map(([v, n]) => `<option value="${esc(v)}">${esc(n)}</option>`).join('')}</select></label>`).join('')}
        <button type="button" class="lk df-clear" data-dfclear hidden>Clear filters</button></div>
      <p class="df-n"><span id="dfCount" role="status"></span><a class="lk" href="#/homes">All homes</a></p>
    </div>`;
  }

  function draw() {
    const out = $('#dcols', root), count = $('#dfCount', root);
    // A failed load is never shown as "no homes" (BL-10): it says so and offers Retry.
    if (BL.source === 'unavailable') {
      out.innerHTML = `<div class="cl-none cl-fail" role="alert"><p class="cl-eh">${esc(catalog.message)}</p><p class="cl-es">This is a problem on our side, not a lack of homes.</p>${catalog.retry.replace('class="lk"', 'class="btn"')}</div>`;
      count.textContent = '';
      $$('.df-clear', root).forEach(b => { b.hidden = true; });
      return;
    }
    const any = L.some(l => l.coll), list = L.filter(l => l.coll && fits(l)), shown = list.length;
    const noMatch = !shown && on() > 0;
    const secs = meta().filter(c => c.key === 'first_look' || c.visible !== false).map(c => [c, inOrder(list.filter(l => l.coll === c.key))])
      .filter(([c, homes]) => c.key === 'first_look' || homes.length);
    let extra = '';
    if (noMatch) {
      extra = `<div class="cl-none"><p class="cl-eh">We haven't found the right match yet.</p>
        <p class="cl-es">Tell us what you're looking for. We'll look beyond our current selection.</p>
        <div class="cl-acts"><button type="button" class="btn" data-lead="shortlist" data-prefill="${esc(prefill())}">Tell us your requirements</button>
        <button type="button" class="lk" data-dfclear>Clear filters</button></div>
        <p class="cl-es"><button type="button" class="lk cl-quiet" data-lead="launch_alert">Notify me about upcoming launches</button></p></div>`;
    } else if (!any) {
      extra = `<div class="cl-none"><p class="cl-eh">We're adding homes to our selection.</p>
        <p class="cl-es">Tell us what you're looking for and an advisor looks across the market for you.</p>
        <div class="cl-acts"><button type="button" class="btn" data-lead="shortlist">Tell us your requirements</button></div></div>`;
    }
    out.innerHTML = secs.map(([c, homes]) => section(c, homes, noMatch)).join('') + extra;
    count.textContent = `${shown} ${shown === 1 ? 'home' : 'homes'}${shown && list.every(l => l.sample !== false) ? ' (samples)' : ''} · Bengaluru · `;
    // One Clear filters at a time: in the bar while homes show, in the no-match block when none do.
    $$('.df-clear', root).forEach(b => { b.hidden = !on() || noMatch; });
    $$('.cl-row', root).forEach(arrows);
    document.dispatchEvent(new CustomEvent('bl-cards')); // account.js fills in the hearts of saved homes
  }

  // The arrows show only when a row has more homes than fit, and each greys out at its end.
  function arrows(row) {
    const sec = row.closest('.cl'), ctl = $('.cl-ctl', sec);
    if (!ctl) return;
    const [pv, nx] = $$('.cl-arr', ctl), max = row.scrollWidth - row.clientWidth - 2;
    ctl.classList.toggle('cl-fit', max <= 0);
    pv.disabled = row.scrollLeft <= 2; nx.disabled = row.scrollLeft >= max;
  }
  root.addEventListener('click', e => {
    const a = e.target.closest('.cl-arr');
    if (a) {
      const row = $('.cl-row', a.closest('.cl'));
      const card = $('.cc', row), step = card ? card.getBoundingClientRect().width + parseFloat(getComputedStyle(row).columnGap || 0) : row.clientWidth;
      const per = Math.max(1, Math.floor((row.clientWidth + 1) / step));
      row.scrollBy({ left: +a.dataset.dir * per * step, behavior: reduce ? 'auto' : 'smooth' });
      return;
    }
    if (e.target.closest('[data-dfclear]')) {
      Object.keys(F).forEach(k => { F[k] = ''; });
      $$('[data-df]', root).forEach(s => { s.value = ''; });
      draw();
    }
  });
  root.addEventListener('change', e => {
    const s = e.target.closest('[data-df]'); if (!s) return;
    F[s.dataset.df] = s.value;
    draw();
  });
  root.addEventListener('scroll', e => { if (e.target.classList && e.target.classList.contains('cl-row')) arrows(e.target); }, true);
  let rt = 0;
  addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => $$('.cl-row', root).forEach(arrows), 120); });

  // The section's shell: a heading for screen readers (the hero's "Explore our selection" moves focus to it), the filters
  // and the collections.
  root.innerHTML = `<div class="wrap">
    <h2 class="sr" id="sel-h" tabindex="-1">Our selection of homes</h2>
    ${filterBar()}
    <div id="dcols"></div></div>`;
  draw();
  window.BLCollections = { draw, fits, filters: F, lakh, bhks, prefill };
})();
