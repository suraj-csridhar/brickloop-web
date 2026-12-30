/* Life Profile (BL-003 revision): three quick decisions, then suggestions in the same place. Since 30 Dec it opens on Homes
   (#/homes?profile=open), inside the full selection; index.html keeps the section in a hidden holder between visits.
   1. What would you like more of? (one or two, the first leads)  2. One question about the first pick
   3. Comfortable budget, with "firm" on the same screen. Then results, "Refine my choices" and two optional
   checks (commute, EMI) that ask for a place or loan terms only when the buyer opens them.
   Answers stay in this browser tab (sessionStorage). Analytics send only an event name, the step, timings,
   a result position and a random id for this visit: never answers, budgets, places or contact details. */
(() => {
  const UI = window.BLUI, K = window.BLDiscoveryCore, C = window.BL_CONFIG || {};
  const root = document.getElementById('lpStage');
  if (!UI || !K || !root) return;
  const { esc, $, $$ } = UI;
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const VERSION = 'bl005r1';
  const label = id => (K.PRIORITIES.find(p => p.id === id) || {}).label || '';

  /* ---------- State, kept for this tab only ---------- */
  const KEY = 'bl-life-profile';
  const fresh = () => ({ step: 1, priorities: [], context: '', budget: '', firm: false, refine: {}, startedAt: 0, commute: null, loan: null, fromStory: '', tool: '' });
  let S = fresh();
  try { S = { ...S, ...JSON.parse(sessionStorage.getItem(KEY) || '{}') }; } catch (e) { /* start fresh */ }
  S.fromStory = ''; // stories no longer hand a profile over from a separate section
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* fine without it */ } };

  /* ---------- Privacy-conscious analytics ---------- */
  const sid = (() => {
    try {
      let v = sessionStorage.getItem('bl-disc-sid');
      if (!v) { v = crypto.randomUUID(); sessionStorage.setItem('bl-disc-sid', v); }
      return v;
    } catch (e) { return (crypto.randomUUID && crypto.randomUUID()) || null; }
  })();
  // Browsers that ask not to be tracked send nothing at all.
  const optedOut = navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || C.analytics === false || C.previewOnly === true;
  const since = () => S.startedAt ? Math.max(0, Math.round(Date.now() - S.startedAt)) : undefined;
  function track(event, extra = {}) {
    if (optedOut || !sid || !C.url) return;
    const row = K.eventRow(sid, event, { ...extra, client_version: VERSION });
    if (!row) return;
    try {
      fetch(`${C.url}/rest/v1/discovery_events`, {
        method: 'POST', keepalive: true,
        headers: { apikey: C.key, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify(row),
      }).catch(() => { /* analytics never get in the buyer's way */ });
    } catch (e) { /* same */ }
  }
  const once = (flag, f) => { try { if (sessionStorage.getItem(flag)) return; sessionStorage.setItem(flag, '1'); } catch (e) { /* send it anyway */ } f(); };

  /* ---------- Drawings for the six priorities: ink lines in the site's colour ---------- */
  const ART = {
    time: '<circle cx="32" cy="35" r="19"/><path d="M32 23v12l8 5M27 9h10M32 9v7M47 18l3-3"/>',
    space: '<path d="M18 31 32 20l14 11v18H18z"/><path d="M28 49V39h8v10M5 40h8M51 40h8M9 36l-4 4 4 4M55 36l4 4-4 4"/>',
    privacy: '<path d="M21 52V14h22v38"/><path d="M27 52V20h10v32M34 36h1"/><path d="M5 52c1-8 7-10 10-6 1-6 8-6 6 6M43 46c2-6 9-6 10 0 2-5 8-3 6 6M3 52h58"/>',
    greenery: '<path d="M32 56V32M32 42l-8-7M32 38l7-6"/><path d="M32 33c-11 0-17-6-17-14 0-9 8-13 17-13s17 4 17 13c0 8-6 14-17 14z"/><path d="M14 56h36"/>',
    convenience: '<path d="M32 52S19 39 19 28a13 13 0 0 1 26 0c0 11-13 24-13 24z"/><circle cx="32" cy="28" r="5"/><path d="M9 20h1M54 20h1M11 46h1M53 46h1M6 34h1M57 34h1"/>',
    financial: '<ellipse cx="30" cy="17" rx="15" ry="5"/><path d="M15 17v8c0 3 7 5 15 5s15-2 15-5v-8M15 25v8c0 3 7 5 15 5s15-2 15-5v-8M15 33v8c0 3 7 5 15 5 4 0 7-.5 10-1.4"/><circle cx="47" cy="45" r="10"/><path d="M43 41h8M43 44h8M46 41c4 0 4 6 0 6h-2l6 6"/>',
  };
  const art = id => `<svg class="lp-art" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${ART[id]}</svg>`;

  /* ---------- Shared pieces ---------- */
  const steps = n => `<ol class="lp-prog" aria-label="Step ${n} of 3">${[1, 2, 3].map(i => `<li class="${i < n ? 'lp-done' : i === n ? 'lp-on' : ''}"><span class="lp-vh">Step ${i}${i < n ? ', done' : i === n ? ', current' : ''}</span></li>`).join('')}</ol><span class="lp-count" aria-hidden="true">${n} of 3</span>`;
  const top = (n, back) => `<div class="lp-top"><div class="lp-tl"><p class="eyebrow dk">Life Profile</p>${n ? steps(n) : ''}</div>
    ${back ? '<button type="button" class="lp-back" data-lp="back"><span aria-hidden="true">←</span> Back</button>' : ''}</div>`;
  const pressed = on => `aria-pressed="${on ? 'true' : 'false'}"`;

  /* ---------- Life after the move: one story for the first priority, with its tool (homepage, 23 Dec) ---------- */
  // Replaces the separate story carousel. The story follows the buyer's first pick and changes when it does.
  // The time calculator's numbers stay in this tab and are never sent; analytics carry the story's fixed name only.
  const SK = () => window.BLStoriesCore;
  const CALC_KEY = 'bl-calc';
  let V = null, calcBad = new Set(), calcTouched = false, calcDone = 0, calcSay = 0;
  const calcValues = () => {
    if (V) return V;
    V = SK().defaults();
    try { const saved = JSON.parse(sessionStorage.getItem(CALC_KEY) || 'null'); if (saved) Object.keys(V).forEach(k => { const r = SK().read(k, saved[k]); if (!r.error) V[k] = r.value; }); } catch (e) { /* defaults */ }
    return V;
  };
  const saveCalc = () => { try { sessionStorage.setItem(CALC_KEY, JSON.stringify(V)); } catch (e) { /* fine */ } };
  const leadStory = () => { const k = SK(); return k && S.priorities[0] ? k.forPriority(S.priorities[0]) : null; };
  function calcField(key) {
    const f = SK().FIELDS[key], v = calcValues()[key], hint = key === 'current' || key === 'potential' ? '<span class="ls-hint">Round trip, door to door and back</span>' : '';
    return `<div class="ls-f" data-f="${key}">
        <div class="ls-fl"><label for="ls-${key}-n" id="ls-${key}-l">${esc(f.label)}</label>${hint}</div>
        <div class="ls-fr">
          <input type="range" id="ls-${key}-r" min="${f.min}" max="${f.max}" step="${f.step}" value="${v}" aria-labelledby="ls-${key}-l" aria-describedby="ls-${key}-e" data-k="${key}">
          <span class="ls-in"><input type="number" id="ls-${key}-n" inputmode="numeric" min="${f.min}" max="${f.max}" step="1" value="${v}" aria-describedby="ls-${key}-u ls-${key}-e" data-k="${key}"><span id="ls-${key}-u">${esc(f.unit)}</span></span>
        </div>
        <p class="ls-err" id="ls-${key}-e"></p>
      </div>`;
  }
  function calcResult() {
    const r = SK().describe(calcValues());
    return `<p class="ls-big ${r.direction}"><span class="ls-bn">${esc(r.big)}</span><span class="ls-bs">${esc(r.small)}</span></p>
      <p class="ls-line">${esc(r.line)}</p>
      ${r.weekly ? `<p class="ls-wkly">${esc(r.weekly)}</p>` : ''}
      ${r.moments.length ? `<p class="ls-mh">What that time could hold, on an ordinary working day</p><ul class="ls-mom">${r.moments.map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
      ${r.basis ? `<p class="ls-basis">Worked out as ${esc(r.basis)} ${r.direction === 'saved' ? 'The time comes back a little each commuting day.' : ''}</p>` : ''}`;
  }
  const calcBox = open => `<div class="ls-calc" id="ls-calc" role="region" aria-labelledby="ls-calc-h"${open ? '' : ' hidden'}>
      <div class="ls-ci">
        <div class="ls-cin">
          <div class="ls-ctop"><h3 class="ls-ch" id="ls-calc-h" tabindex="-1">What would you do with a little more time?</h3>
            <button type="button" class="ls-close" data-lp="tool-close" aria-label="Close the time calculator">Close</button></div>
          <p class="ls-csub">A few minutes saved each day can add up to something surprisingly meaningful.</p>
          ${calcField('current')}${calcField('potential')}${calcField('days')}
          <details class="ls-more"><summary>Working weeks per year <span class="ls-wk">${calcValues().weeks}</span></summary>${calcField('weeks')}</details>
          <p class="ls-note">The starting numbers are illustrative assumptions. Brickloop has not checked any travel times. Change them to match your own.</p>
          <button type="button" class="ls-reset" data-lp="tool-reset">Reset to the starting numbers</button>
        </div>
        <div class="ls-out" id="ls-out">${calcResult()}</div>
      </div>
      <p class="lp-vh" role="status" aria-live="polite" id="ls-say"></p>
    </div>`;
  function storyBlock() {
    const st = leadStory();
    if (!st) return ''; // no story fits: the profile carries on without one
    const tool = SK().toolFor(st.id), open = tool === 'calculator' && S.tool === st.id;
    calcBad = new Set();
    return `<section class="lp-story" data-story="${st.id}" aria-labelledby="lp-story-h">
      <figure class="ls-art lp-sart"><img src="${esc(st.art)}?v=bl5" width="720" height="600" alt="${esc(st.alt)}" loading="lazy" decoding="async"></figure>
      <div class="lp-scopy">
        <p class="eyebrow dk">Life after the move</p>
        <h3 class="lp-sh" id="lp-story-h">${esc(st.headline)}</h3>
        <p class="ls-text">${st.copy.map(esc).join(' ')}</p>
        ${tool === 'calculator' ? `<button type="button" class="ls-cta" data-lp="tool" aria-expanded="${open}" aria-controls="ls-calc">${esc(st.cta)} <span class="ls-ar" aria-hidden="true">→</span></button>` : ''}
      </div>
      ${tool === 'calculator' ? calcBox(open) : ''}
    </section>`;
  }
  // Seen once a visit for each story, by its fixed name
  const storySeen = () => { const st = leadStory(); if (st && $('.lp-story', root)) once('bl-story-seen-' + st.id, () => track('story_viewed', { story: st.id })); };
  function calcUpdate(adjusted = true) {
    const out = $('#ls-out', root); if (!out) return;
    out.innerHTML = calcResult();
    const wk = $('.ls-wk', root); if (wk) wk.textContent = V.weeks;
    saveCalc();
    clearTimeout(calcSay);
    calcSay = setTimeout(() => { const s = $('#ls-say', root); if (s) s.textContent = SK().describe(V).announce; }, 700);
    clearTimeout(calcDone);
    if (!adjusted) return;
    if (!calcTouched) { calcTouched = true; once('bl-calc-adj', () => track('calculator_adjusted', { story: 'time' })); }
    calcDone = setTimeout(() => once('bl-calc-done', () => track('calculator_completed', { story: 'time' })), 2000);
  }
  // While any number is invalid the result is taken away, so nothing shown is worked out from numbers no longer on screen.
  function calcHold() {
    clearTimeout(calcDone); clearTimeout(calcSay);
    const msg = 'Fix the highlighted number to see your result.', out = $('#ls-out', root);
    if (out) out.innerHTML = `<p class="ls-wait">${msg}</p>`;
    calcSay = setTimeout(() => { const s = $('#ls-say', root); if (s) s.textContent = msg; }, 700);
  }
  function calcErr(k, msg) {
    const n = $(`#ls-${k}-n`, root), p = $(`#ls-${k}-e`, root);
    if (p) p.textContent = msg; if (n) n.setAttribute('aria-invalid', msg ? 'true' : 'false');
  }

  /* ---------- Step 1: what would you like more of? ---------- */
  function step1() {
    const [a, b] = S.priorities;
    const order = a ? `<p class="lp-order" id="lp-order">${b
      ? `First: <b>${esc(label(a))}</b>. Then: <b>${esc(label(b))}</b>. <button type="button" class="lp-swap" data-lp="swap">Put ${esc(label(b))} first</button>`
      : `First: <b>${esc(label(a))}</b>. You can add one more.`}</p>` : '<p class="lp-order" id="lp-order">Pick one or two. The first one you pick leads.</p>';
    return `${top(1)}
      <h2 class="lp-q" id="lp-h" tabindex="-1">What would you like more of?</h2>
      <div class="lp-pri" role="group" aria-labelledby="lp-h" aria-describedby="lp-order">
        ${K.PRIORITIES.map(p => {
          const n = S.priorities.indexOf(p.id) + 1;
          return `<button type="button" class="lp-tile" data-pri="${p.id}" ${pressed(n)}>${art(p.id)}<span class="lp-tn">${esc(p.label)}</span><span class="lp-badge" aria-hidden="true">${n || ''}</span>${n ? `<span class="lp-vh"> (${n === 1 ? 'first' : 'second'} choice)</span>` : ''}</button>`;
        }).join('')}
      </div>
      ${order}
      <p class="lp-note" role="status" id="lp-max"></p>
      <div class="lp-nav"><button type="button" class="btn" data-lp="next"${a ? '' : ' disabled'}>Next</button>
        <a class="lp-skip" href="#/homes" data-lp="skip">Skip, show all homes</a></div>
      ${storyBlock()}`;
  }

  /* ---------- Step 2: one question about the first priority ---------- */
  function step2() {
    const c = K.CONTEXT[S.priorities[0]];
    return `${top(2, true)}
      <h2 class="lp-q" id="lp-h" tabindex="-1">${esc(c.q)}</h2>
      <div class="lp-opts" role="group" aria-labelledby="lp-h">
        ${c.options.map(([id, t]) => `<button type="button" class="lp-opt" data-ctx="${id}" ${pressed(S.context === id)}>${esc(t)}</button>`).join('')}
      </div>
      <div class="lp-nav"><button type="button" class="lp-skip" data-lp="skip2">Skip this question</button></div>`;
  }

  /* ---------- Step 3: budget, with "firm" on the same screen ---------- */
  function step3() {
    const b = K.BUDGETS.find(x => x.id === S.budget), canFirm = b && b.hi != null;
    return `${top(3, true)}
      <h2 class="lp-q" id="lp-h" tabindex="-1">What's your comfortable budget?</h2>
      <div class="lp-opts lp-budget" role="group" aria-labelledby="lp-h">
        ${K.BUDGETS.map(x => `<button type="button" class="lp-opt" data-bud="${x.id}" ${pressed(S.budget === x.id)}>${esc(x.label)}</button>`).join('')}
      </div>
      <label class="lp-firm"${canFirm ? '' : ' hidden'}><input type="checkbox" data-lp="firm"${S.firm ? ' checked' : ''}><span>My upper limit is firm</span></label>
      <p class="lp-hint"${canFirm ? '' : ' hidden'} id="lp-firm-h">${S.firm ? 'Only confirmed all-in costs within your limit qualify.' : 'Leave unticked to see a separate group up to 15% above your limit.'}</p>
      <div class="lp-nav"><button type="button" class="btn" data-lp="show"${b ? '' : ' disabled'}>Show me homes</button>
        <button type="button" class="lp-skip" data-lp="skip3">Skip this question</button></div>`;
  }

  /* ---------- Results ---------- */
  const WINDOWS = ['Before 8 am', '8 to 10 am', '10 am to 5 pm', 'After 5 pm'];
  const REFINE = {
    kinds: { t: 'Kind of home', multi: true, opts: [['apartment', 'Apartment'], ['villa', 'Villa'], ['rowvilla', 'Row villa'], ['villament', 'Villament'], ['plot', 'Plot']] },
    bhk: { t: 'Bedrooms', opts: [[2, '2 BHK or more'], [3, '3 BHK or more'], [4, '4 BHK or more']] },
    zones: { t: 'Zone', multi: true, opts: (window.BL.markets || []).map(m => [m, m.replace(' Bengaluru', '')]) },
    stages: { t: 'Stage', multi: true, opts: [['ready', 'Ready to move'], ['uc', 'Under construction'], ['launch', 'New launch']] },
  };
  const refineCount = r => ['kinds', 'zones', 'stages'].reduce((n, k) => n + ((r[k] || []).length ? 1 : 0), r.bhk ? 1 : 0);
  // What the buyer told us, in their words, for the summary line and the enquiry
  function told() {
    const [a, b] = S.priorities, c = a && K.CONTEXT[a], ctx = c && (c.options.find(o => o[0] === S.context) || [])[1];
    const bud = K.BUDGETS.find(x => x.id === S.budget);
    const filters = Object.entries(REFINE).flatMap(([key, field]) => field.opts
      .filter(([v]) => field.multi ? S.refine[key]?.includes(v) : S.refine[key] === v)
      .map(([, name]) => name));
    return [...filters, a && label(a) + (b ? `, then ${label(b).toLowerCase()}` : ''), ctx, bud && bud.label + (bud.hi != null && S.firm ? ', firm' : '')].filter(Boolean);
  }
  const lakh = n => n >= 1e7 ? `₹${(n / 1e7).toFixed(2).replace(/\.?0+$/, '')} Cr` : `₹${Math.round(n / 1000).toLocaleString('en-IN')}K`;
  const rupees = n => '₹' + Math.round(n).toLocaleString('en-IN');

  function prompts() {
    const keys = [], [a, b] = S.priorities;
    const add = (p, ctx) => { const g = K.gap(p, ctx); if (g) keys.push([g, `${p}:${ctx || ''}`]); };
    if (a) add(a, S.context);
    if (b) add(b, '');
    const seen = new Set(), out = [];
    keys.forEach(([g, k]) => {
      const id = g === 'none' ? k : g;
      if (seen.has(id)) return; seen.add(id);
      if (g === 'commute') out.push(commuteBox(k));
      else if (g === 'emi') out.push(loanBox());

    });
    return out.join('');
  }
  function commuteBox(k) {
    const school = /school/.test(k);
    if (S.commute) return `<div class="lp-ctx"><p><b>Commute:</b> each home below links to the route in Google Maps. Set the departure to ${esc(S.commute.window.toLowerCase())} there. We don't show travel times we haven't checked.
      <button type="button" class="lp-link" data-lp="commute-edit">Change</button> <button type="button" class="lp-link" data-lp="commute-clear">Remove</button></p></div>`;
    return `<div class="lp-ctx" id="lp-commute">
      <button type="button" class="lp-ask" data-lp="commute-open" aria-expanded="false" aria-controls="lp-commute-f">Want to see how long your commute could take?</button>
      <form class="lp-cf" id="lp-commute-f" hidden novalidate>
        <label class="inp"><span>${school ? 'Which school, or its area?' : 'Where do you work?'}</span><input name="place" maxlength="120" autocomplete="off" required placeholder="${school ? 'For example, the school name and area' : 'For example, Manyata Tech Park'}"></label>
        <fieldset class="lp-chips"><legend>When would you usually travel?</legend>${WINDOWS.map((w, i) => `<label><input type="radio" name="window" value="${esc(w)}"${i === 1 ? ' checked' : ''}><span>${esc(w)}</span></label>`).join('')}</fieldset>
        <p class="lp-hint">This stays in your browser. Each home then links to its route in Google Maps, which opens with the place you type.</p>
        <p class="err" role="alert"></p>
        <button class="btn" type="submit">Show the routes</button>
      </form></div>`;
  }
  function loanBox() {
    const L = S.loan;
    if (L) return `<div class="lp-ctx"><p><b>EMI:</b> we estimate EMI only for current all-in quotes, with ${L.down}% down at ${L.rate}% for ${L.years} years. It is arithmetic on the numbers you chose, not a loan offer or a view of what you can afford.
      <button type="button" class="lp-link" data-lp="loan-edit">Change</button> <button type="button" class="lp-link" data-lp="loan-clear">Remove</button></p></div>`;
    const chips = (name, t, vals, pick, unit) => `<fieldset class="lp-chips"><legend>${t}</legend>${vals.map(v => `<label><input type="radio" name="${name}" value="${v}"${v === pick ? ' checked' : ''}><span>${v}${unit}</span></label>`).join('')}</fieldset>`;
    return `<div class="lp-ctx" id="lp-loan">
      <button type="button" class="lp-ask" data-lp="loan-open" aria-expanded="false" aria-controls="lp-loan-f">Want to see an indicative EMI for each home?</button>
      <form class="lp-cf" id="lp-loan-f" hidden novalidate>
        ${chips('down', 'Down payment', [10, 20, 30], 20, '%')}
        ${chips('rate', 'Interest rate', [8.5, 9, 9.5, 10], 9, '%')}
        ${chips('years', 'Loan length', [15, 20, 25, 30], 20, ' years')}
        <p class="lp-hint">Pick the terms you have in mind. Your lender sets the real rate.</p>
        <button class="btn" type="submit">Show the EMIs</button>
      </form></div>`;
  }
  function refinePanel() {
    const r = S.refine || {};
    const on = (k, v) => REFINE[k].multi ? (r[k] || []).includes(v) : r[k] === v;
    return `<div class="lp-refine" id="lp-refine" hidden>
      ${Object.entries(REFINE).map(([k, f]) => `<fieldset class="lp-rf"><legend>${f.t} <i>Optional</i></legend><div class="lp-rfo">${f.opts.map(([v, t]) =>
        `<button type="button" class="lp-opt sm" data-rk="${k}" data-rv="${esc(v)}" ${pressed(on(k, v))}>${esc(t)}</button>`).join('')}</div></fieldset>`).join('')}
      <div class="lp-nav"><button type="button" class="btn" data-lp="refine-apply">Show these homes</button><button type="button" class="lp-skip" data-lp="refine-clear">Clear</button></div>
    </div>`;
  }
  function cardWith(o, i) {
    const l = o.l, why = o.reasons.slice();
    const quoted = { ...l, cb: l.life.unit, cs: '', lifeQuote: true,
      price: o.price == null ? 'To confirm' : rupees(l.life.total) };
    if (S.loan && o.price != null) {
      const p = o.price * 1e7, loan = p * (1 - S.loan.down / 100), m = K.emi(loan, S.loan.rate, S.loan.years);
      if (m) why.push(`Indicative EMI ${rupees(m)} a month on ${lakh(loan)} borrowed`);
    }
    const route = S.commute && S.commute.place
      ? `<a class="lp-route" href="https://www.google.com/maps/dir/?api=1&amp;origin=${encodeURIComponent(l.loc + ', Bengaluru')}&amp;destination=${encodeURIComponent(S.commute.place)}&amp;travelmode=driving" target="_blank" rel="noopener noreferrer">Route from ${esc(l.loc)} in Google Maps <span aria-hidden="true">↗</span><span class="lp-vh"> (opens in a new tab)</span></a>` : '';
    return `<div class="lp-item" data-rank="${i + 1}">${UI.card(quoted, 'm', i)}${why.length || route ? `<div class="lp-why"><p class="lp-wh">Why it's here</p>${why.length ? `<ul>${why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}${route}</div>` : ''}</div>`;
  }
  let lastCount = 0, pendingStory = '';
  function results() {
    const cat = UI.catalog;
    const list = cat.message ? [] : K.suggest(UI.L, S);
    lastCount = list.filter(o => o.group !== 'check').length;
    const summary = told(), rc = refineCount(S.refine || {});
    const full = list.some(o => o.group === 'full');
    const partial = list.some(o => o.group === 'partial');
    // Arriving from a lifestyle story with nothing that fits: the personal sourcing journey (BL-005, section 12)
    const story = S.fromStory && window.BLStoriesCore && window.BLStoriesCore.byId(S.fromStory);
    const beyond = story && !cat.message && !list.length;
    const heading = cat.message ? 'Your selection' : full ? K.headline(S.priorities)
      : partial ? 'Close to what you have in mind.' : beyond ? 'Your home might be beyond our current selection.' : 'Let’s look beyond our selection.';
    const groups = [
      ['full', 'Matches your priorities'],
      ['partial', 'Some of what you asked for'],
      ['stretch', 'Above your preferred budget'],
      ['check', 'Budget unconfirmed']
    ];
    const body = groups.map(([key, title]) => {
      const rows = list.filter(o => o.group === key);
      if (!rows.length) return '';
      const grid = '<div class="lp-res">' + rows.map(o => cardWith(o, list.indexOf(o))).join('') + '</div>';
      if (key === 'check') return `<details class="lp-pending"><summary>${title} (${rows.length})</summary><p class="lp-basis">These homes are outside your shortlist until we confirm the full cost.</p>${grid}</details>`;
      return `<h3 class="lp-group">${title}</h3>${grid}`;
    }).join('');
    const advisor = `<div class="lp-adv"><p>${full ? 'Want a second pair of eyes on these homes?' : beyond
      ? 'Tell us what matters to you. A Brickloop advisor can personally explore other options across Bengaluru.'
      : 'A Brickloop advisor can look beyond these listings for you.'}</p>
      <button type="button" class="btn" data-lp="enquire" data-source="${full ? 'review' : 'search'}">${full ? 'Talk to an advisor' : 'Find a home for me'}</button></div>`;
    return `${top(0)}
      <h2 class="lp-head" id="lp-h" tabindex="-1">${esc(heading)}</h2>
      <div class="lp-sum">
        <p class="lp-told">${summary.map(esc).join(' · ')}</p>
        <p class="lp-ctl"><button type="button" class="lp-link" data-lp="edit">Edit answers</button><button type="button" class="lp-link" data-lp="reset">Start again</button></p>
      </div>
      ${cat.message ? `<p class="lp-empty">${esc(cat.message)} ${cat.retry}</p>` : ''}
      ${list.length ? `<p class="lp-basis">${list[0].l.sample ? 'Illustrative sample homes. ' : ''}All-in costs apply to the configuration shown.</p>` : ''}
      ${full ? '' : advisor}
      ${list.length ? prompts() : ''}
      ${body}
      ${storyBlock()}
      <div class="lp-foot">
        <button type="button" class="lp-refbtn" data-lp="refine" aria-expanded="false" aria-controls="lp-refine">Refine my choices${rc ? ` <span class="lp-rc">(${rc})</span>` : ''}</button>
        ${refinePanel()}
        ${rc ? '<button type="button" class="lp-link" data-lp="refine-clear">Clear refinements</button>' : ''}
        <a class="lp-link" href="#/homes">Browse all homes</a>
        ${full ? advisor : ''}
      </div>`;
  }

  /* ---------- Drawing a step, with a short fade that respects reduced motion ---------- */
  const VIEWS = { 1: step1, 2: step2, 3: step3, results };
  let busy = false;
  function show(step, { focus = true, animate = true } = {}) {
    S.step = step; save();
    const draw = () => {
      const prev = root.dataset.step;
      root.innerHTML = VIEWS[step]();
      root.dataset.step = step;
      storySeen();
      if (step === 'results') {
        UI.observe(root);
        if (prev !== 'results') track('results_viewed', { results_count: lastCount, elapsed_ms: since() });
        if (pendingStory) { track('story_matches_viewed', { story: pendingStory, results_count: lastCount }); pendingStory = ''; }
      }
      if (focus) {
        const h = $('#lp-h', root);
        h && h.focus({ preventScroll: true });
        const top = root.getBoundingClientRect().top;
        if (top < 0 || top > innerHeight * 0.6) root.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'start' });
      }
    };
    if (!animate || reduce() || busy) { draw(); return; }
    busy = true;
    root.classList.add('lp-out');
    setTimeout(() => { draw(); root.classList.remove('lp-out'); root.classList.add('lp-in'); requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('lp-in'))); busy = false; }, 130);
  }
  const rerender = (focusSel) => { show(S.step, { focus: false, animate: false }); if (focusSel) { const f = $(focusSel, root); f && f.focus(); } };

  /* ---------- What each control does ---------- */
  function choosePriority(id) {
    const i = S.priorities.indexOf(id), lead = S.priorities[0];
    if (!S.startedAt) { S.startedAt = Date.now(); track('discovery_started', { step: 1, elapsed_ms: 0 }); }
    if (i >= 0) S.priorities.splice(i, 1);
    else if (S.priorities.length < 2) S.priorities.push(id);
    else { const m = $('#lp-max', root); if (m) m.textContent = `You can pick two. Tap ${label(S.priorities[1])} to swap it for another.`; return; }
    // Step 2 asks about the first pick, so a new first pick clears the old answer
    if (S.priorities[0] !== lead) S.context = '';
    rerender(`[data-pri="${id}"]`);
  }
  function swap() {
    S.priorities.reverse(); S.context = '';
    rerender('[data-lp="swap"]');
  }
  function complete(skipped) {
    if (skipped) track('discovery_skipped', { step: 3, elapsed_ms: since() });
    track('discovery_completed', { elapsed_ms: since() });
    try { sessionStorage.setItem('bl-disc-done', '1'); } catch (e) { /* fine */ }
    if (S.context !== 'emi') S.loan = null;
    if (K.gap(S.priorities[0], S.context) !== 'commute') S.commute = null;
    show('results');
  }
  function openEnquiry(el) {
    track('enquiry_initiated', { elapsed_ms: since() });
    if (el.dataset.source === 'search') track('sourcing_initiated', { story: S.fromStory || undefined });
    const t = told();
    const sourcing = el.dataset.source === 'search';
    if (window.BLLead) window.BLLead.open('shortlist', {
      title: sourcing ? 'Find a home for me' : 'Talk to an advisor',
      lede: 'Choose what to share with Brickloop. Your workplace and loan inputs stay private.',
      profile: t.join(' · '), sourcing
    }, el);
  }

  root.addEventListener('click', e => {
    const t = e.target.closest('button, a');
    if (!t || !root.contains(t)) return;
    const d = t.dataset, act = d.lp;
    if (d.pri) return choosePriority(d.pri);
    if (d.ctx) {
      S.context = d.ctx; save();
      track('context_completed', { step: 2, elapsed_ms: since() });
      $$('[data-ctx]', root).forEach(b => b.setAttribute('aria-pressed', b === t));
      return setTimeout(() => show(3), reduce() ? 0 : 120);
    }
    if (d.bud) {
      if (K.BUDGETS.find(x => x.id === d.bud)?.hi == null) S.firm = false;
      S.budget = d.bud; save();
      track('budget_selected', { step: 3, elapsed_ms: since() });
      return rerender(`[data-bud="${d.bud}"]`);
    }
    if (d.rk) {
      const f = REFINE[d.rk], r = S.refine = S.refine || {};
      const v = d.rk === 'bhk' ? +d.rv : d.rv;
      if (f.multi) { const a = r[d.rk] = r[d.rk] || []; const i = a.indexOf(v); i >= 0 ? a.splice(i, 1) : a.push(v); t.setAttribute('aria-pressed', i < 0); }
      else { r.bhk = r.bhk === v ? 0 : v; $$('[data-rk="bhk"]', root).forEach(b => b.setAttribute('aria-pressed', +b.dataset.rv === r.bhk)); }
      return save();
    }
    if (t.matches('.lp-item a.cover')) {
      const item = t.closest('.lp-item');
      track('property_opened', { result_rank: +item.dataset.rank, elapsed_ms: since() });
      // Back from the home returns to these results, not the top of the page
      try { history.replaceState(history.state, '', '#/homes?profile=open'); } catch (err) { /* fine */ }
      return;
    }
    switch (act) {
      case 'next': track('priority_completed', { step: 1, elapsed_ms: since() }); return show(2);
      case 'swap': return swap();
      case 'skip':
        track('discovery_skipped', { step: 1, elapsed_ms: since() });
        return; // the link goes to all homes
      case 'back': return show(S.step === 3 ? 2 : 1);
      case 'skip2': S.context = ''; track('discovery_skipped', { step: 2, elapsed_ms: since() }); return show(3);
      case 'skip3': S.budget = ''; S.firm = false; return complete(true);
      case 'show': return complete(false);
      case 'edit': return show(1);
      case 'reset': try { sessionStorage.removeItem('bl-disc-done'); } catch {} S = fresh(); return show(1);
      case 'tool': {
        const box = $('#ls-calc', root), st = leadStory();
        if (!box || !st) return;
        if (!box.hidden) return $('#ls-calc-h', root).focus();
        box.hidden = false; t.setAttribute('aria-expanded', 'true'); S.tool = st.id; save();
        $('#ls-calc-h', root).focus({ preventScroll: true });
        if (box.getBoundingClientRect().top > innerHeight * .7) box.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'start' });
        track('calculator_opened', { story: 'time' });
        return;
      }
      case 'tool-close': {
        const box = $('#ls-calc', root), cta = $('[data-lp="tool"]', root);
        if (box) box.hidden = true; S.tool = ''; save();
        if (cta) { cta.setAttribute('aria-expanded', 'false'); cta.focus(); }
        return;
      }
      case 'tool-reset':
        V = SK().defaults(); calcBad.clear();
        Object.keys(V).forEach(k => { const r = $(`#ls-${k}-r`, root), n = $(`#ls-${k}-n`, root); if (r) r.value = V[k]; if (n) n.value = V[k]; calcErr(k, ''); });
        return calcUpdate(false);
      case 'refine': {
        const p = $('#lp-refine', root), open = p.hidden;
        p.hidden = !open; t.setAttribute('aria-expanded', open);
        if (open) { const f = $('#lp-refine button', root); f && f.focus(); }
        return;
      }
      case 'refine-apply': track('preferences_refined', { elapsed_ms: since() }); return rerender('#lp-h');
      case 'refine-clear': S.refine = {}; return rerender('[data-lp="refine"]');
      case 'commute-open': case 'loan-open': {
        const f = $('#' + t.getAttribute('aria-controls'), root), open = f.hidden;
        f.hidden = !open; t.setAttribute('aria-expanded', open);
        if (open) { const x = $('input', f); x && x.focus(); }
        return;
      }
      case 'commute-edit': S.commute = null; rerender(); { const b = $('[data-lp="commute-open"]', root); b && b.click(); } return;
      case 'commute-clear': S.commute = null; return rerender('#lp-h');
      case 'loan-edit': S.loan = null; rerender(); { const b = $('[data-lp="loan-open"]', root); b && b.click(); } return;
      case 'loan-clear': S.loan = null; return rerender('#lp-h');
      case 'enquire': return openEnquiry(t);
    }
  });
  root.addEventListener('input', e => {
    const k = e.target.dataset.k; if (!k || !SK()) return;
    const r = SK().read(k, e.target.value);
    calcValues();
    if (r.error) { calcBad.add(k); calcErr(k, r.error); return calcHold(); }
    calcErr(k, ''); calcBad.delete(k);
    V[k] = r.value;
    const other = e.target.type === 'range' ? $(`#ls-${k}-n`, root) : $(`#ls-${k}-r`, root);
    if (other && String(other.value) !== String(r.value)) other.value = r.value;
    if (calcBad.size) return calcHold();
    calcUpdate();
  });
  root.addEventListener('change', e => {
    // Leaving a number box with a problem puts back the last good value, so the result always matches the boxes
    const k = e.target.dataset.k;
    if (k && e.target.type === 'number' && calcBad.has(k)) {
      e.target.value = V[k]; calcErr(k, ''); calcBad.delete(k);
      return calcBad.size ? calcHold() : calcUpdate(false);
    }
    if (e.target.matches('[data-lp="firm"]')) {
      S.firm = e.target.checked; save();
      const h = $('#lp-firm-h', root);
      if (h) h.textContent = S.firm ? 'Only confirmed all-in costs within your limit qualify.' : 'Leave unticked to see a separate group up to 15% above your limit.';
    }
  });
  root.addEventListener('submit', e => {
    const f = e.target;
    e.preventDefault();
    if (f.id === 'lp-commute-f') {
      const place = f.elements.place.value.trim();
      if (!place) { $('.err', f).textContent = 'Type a place, or close this to skip it.'; f.elements.place.focus(); return; }
      S.commute = { place, window: f.elements.window.value || WINDOWS[1] };
    } else if (f.id === 'lp-loan-f') {
      S.loan = { down: +f.elements.down.value, rate: +f.elements.rate.value, years: +f.elements.years.value };
    } else return;
    track('preferences_refined', { elapsed_ms: since() });
    rerender('#lp-h');
  });

  // Any enquiry started later in a visit that finished the Life Profile counts towards its conversion
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-lead]');
    if (!t || root.contains(t)) return;
    try { if (sessionStorage.getItem('bl-disc-done')) track('enquiry_initiated', { elapsed_ms: since() }); } catch (err) { /* fine */ }
  }, true);

  // Seen: counted once a visit, when at least a third of the section is on screen
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(x => {
      if (x.isIntersecting) { io.disconnect(); once('bl-disc-seen', () => track('life_profile_viewed', { step: S.step === 'results' ? undefined : +S.step || 1 })); }
    }), { threshold: 0.33 });
    io.observe(root);
  }

  // A returning visit in the same tab picks up where it left off
  const ok = VIEWS[S.step] && (S.step === 1 || S.step === 'results' || S.priorities.length);
  show(ok ? S.step : 1, { focus: false, animate: false });
  // Lifestyle stories (BL-005) hand a profile over here, so there is one matching engine and one results view.
  // next comes from BLStoriesCore.handoff/useStory, which keep the budget, firm limit and refinements as they were.
  function fromStory(next) {
    const had = S.startedAt;
    S = { ...fresh(), ...S, ...next, step: 'results', startedAt: had || Date.now() };
    if (S.context !== 'emi') S.loan = null;
    if (K.gap(S.priorities[0], S.context) !== 'commute') S.commute = null;
    pendingStory = S.fromStory || '';
    try { sessionStorage.setItem('bl-disc-done', '1'); } catch (e) { /* fine */ }
    show('results', { animate: false });
  }
  window.BLDiscovery = { state: () => JSON.parse(JSON.stringify(S)), show, fromStory, track, told: () => (S.priorities.length || S.budget ? told() : []) };
  window.dispatchEvent(new Event('bl-discovery-ready'));
})();
