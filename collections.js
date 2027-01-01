/* Residential discovery (1 Jan 2027, Suraj's "Residential Discovery & Listings Revamp").
   The homepage's homes, grouped into collections on one continuous page: First Look always first, then the six lifestyle
   collections in the order a Super Admin sets (Team console → Listings → Collections). Scroll down for the next collection,
   sideways (or the arrows) for more homes in one. No tabs, no automatic rotation.
   Each published home sits in exactly one collection (the database allows one); homes without one are under All homes only.
   Filters above the collections (location, budget, property type, configuration, possession) narrow every collection at
   once. Lifestyle collections with no matching home are left out; First Look stays, with a note and Notify me.
   Works with app.js (the card, BLUI) and collections.css. */
(() => {
  const U = window.BLUI, BL = window.BL, root = document.getElementById('discover');
  if (!U || !root) return;
  const { L, esc, $, $$, ccard, catalog } = U;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const THIS_YEAR = new Date().getFullYear();

  // Numbers for filtering only: the indicative starting price in lakh, the earliest possession year, the bedroom counts.
  const lakh = l => l.priceFrom ? l.priceFrom / 1e5 : (m => m ? +m[1] * (m[2] === 'Cr' ? 100 : 1) : 0)(/([\d.]+)\s*(Cr|L)/.exec(l.price || ''));
  const possYear = l => { const ys = String(l.poss || '').match(/\b20\d\d\b/g); return ys ? Math.min(...ys.map(Number)) : null; };
  const ready = l => l.stage === 'ready_to_move' || l.pb === 'Ready' || /ready to move|occupancy certificate/i.test(`${l.status} ${l.poss}`);
  const bhks = l => /BHK/i.test(l.cfg || '') ? (String(l.cfg).match(/\d+(\.\d)?/g) || []).map(Number).filter(n => n > 0 && n < 10) : [];

  const FILTERS = [
    ['loc', 'All locations', () => [...new Set(L.filter(l => l.coll).map(l => l.mm).filter(Boolean))].sort().map(m => [m, m])],
    ['budget', 'Any budget', () => [['0-100', 'Under ₹1 Cr'], ['100-200', '₹1 to 2 Cr'], ['200-400', '₹2 to 4 Cr'], ['400-99999', 'Above ₹4 Cr']]],
    ['type', 'Property type', () => U.SUBTYPES.map(([k, t]) => [k, t])],
    ['cfg', 'Configuration', () => [['1', '1 BHK'], ['2', '2 BHK'], ['3', '3 BHK'], ['4', '4 BHK'], ['5', '5 BHK or more'], ['plot', 'Plots and land']]],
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
      if (F.poss === 'ready') { if (!ready(l)) return false; }
      else {
        const y = possYear(l); if (y === null || ready(l)) return false;
        const d = y - THIS_YEAR;
        if (F.poss === '2' && d > 2) return false;
        if (F.poss === '4' && (d <= 2 || d > 4)) return false;
        if (F.poss === 'later' && d <= 4) return false;
      }
    }
    return true;
  }

  const meta = () => (BL.homeCollections || []).filter(c => c && c.key).slice().sort((a, b) => (a.key === 'first_look' ? -1 : b.key === 'first_look' ? 1 : a.order - b.order));
  const inOrder = xs => xs.map((l, i) => [l, i]).sort((a, b) => ((a[0].corder ?? 1e6) - (b[0].corder ?? 1e6)) || a[1] - b[1]).map(x => x[0]);

  function head(c, n) {
    const id = 'c-' + c.key, fl = c.key === 'first_look';
    return `<div class="cl-head">
      <div class="cl-hw"><h2 class="cl-h" id="${id}-h">${esc(c.name)}</h2>
        ${c.write || c.accent ? `<p class="cl-w">${esc(c.write || '')}${c.accent ? ` <em>${esc(c.accent)}</em>` : ''}</p>` : ''}</div>
      <div class="cl-ctl">
        ${fl ? '<button type="button" class="lk cl-alert" data-lead="launch_alert">Launch alerts</button>' : ''}
        ${n > 1 ? `<button type="button" class="cl-arr" data-dir="-1" aria-controls="${id}-row" aria-label="Previous homes in ${esc(c.name)}" disabled><span aria-hidden="true">‹</span></button><button type="button" class="cl-arr" data-dir="1" aria-controls="${id}-row" aria-label="More homes in ${esc(c.name)}"><span aria-hidden="true">›</span></button>` : ''}
      </div></div>`;
  }
  function section(c, homes) {
    const id = 'c-' + c.key;
    let body;
    if (!homes.length) {
      // First Look only: it stays on the page when no launch is listed (or none matches the filters). Nothing artificial.
      body = `<div class="cl-empty"><p class="cl-eh">Waiting for the next launch near you?</p>
        <button type="button" class="btn ghost" data-lead="launch_alert">Notify me</button></div>`;
    } else if (homes.length === 1) {
      body = `<div class="cl-one" id="${id}-row">${ccard(homes[0], { wide: true })}</div>`;
    } else {
      body = `<div class="cl-row" id="${id}-row" tabindex="-1">${homes.map(l => ccard(l)).join('')}</div>`;
    }
    return `<section class="cl${c.key === 'first_look' ? ' cl-first' : ''}" id="${id}" aria-labelledby="${id}-h" data-key="${esc(c.key)}">${head(c, homes.length)}${body}</section>`;
  }

  function filterBar() {
    return `<div class="df" role="group" aria-label="Filter homes">
      <div class="df-s">${FILTERS.map(([k, t, opts]) => `<label class="df-f"><span class="sr">${esc(t)}</span><select data-df="${k}" aria-label="${esc(t)}"><option value="">${esc(t)}</option>${opts().map(([v, n]) => `<option value="${esc(v)}">${esc(n)}</option>`).join('')}</select></label>`).join('')}
        <button type="button" class="lk df-clear" data-dfclear hidden>Clear filters</button></div>
      <p class="df-n"><span id="dfCount" role="status"></span> · Bengaluru · <a class="lk" href="#/homes">All homes</a></p>
    </div>`;
  }

  function draw() {
    const list = L.filter(l => l.coll && fits(l));
    const secs = meta().filter(c => c.key === 'first_look' || c.visible !== false).map(c => [c, inOrder(list.filter(l => l.coll === c.key))])
      .filter(([c, homes]) => c.key === 'first_look' || homes.length);
    const shown = secs.reduce((n, [, h]) => n + h.length, 0);
    const out = $('#dcols', root);
    if (BL.source === 'unavailable') {
      out.innerHTML = `<p class="cl-err">${catalog.message} ${catalog.retry}</p>`;
    } else {
      out.innerHTML = secs.map(([c, homes]) => section(c, homes)).join('')
        + (shown ? '' : `<div class="cl-none"><p class="cl-eh">Not quite what you're looking for?</p>
            <button type="button" class="btn" data-lead="shortlist">Tell us your requirements</button>
            ${on() ? '<button type="button" class="lk" data-dfclear>Clear filters</button>' : ''}</div>`);
    }
    $('#dfCount', root).textContent = `${shown} ${shown === 1 ? 'home' : 'homes'}${shown && list.every(l => l.sample !== false) ? ' (samples)' : ''}`;
    $$('.df-clear', root).forEach(b => { b.hidden = !on(); });
    $$('.cl-row', root).forEach(arrows);
  }

  // The arrows show only when a row has more homes than fit, and each greys out at its end.
  function arrows(row) {
    const sec = row.closest('.cl'), [pv, nx] = $$('.cl-arr', sec);
    if (!pv) return;
    const max = row.scrollWidth - row.clientWidth - 2;
    const ctl = $('.cl-ctl', sec);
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
  window.BLCollections = { draw, fits, filters: F, lakh, possYear, bhks };
})();
