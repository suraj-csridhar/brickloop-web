/* Brickloop homebuyer assessment: the twelve checks, their labels, and every public view of an
   approved assessment (property page, Compare, How we assess, The Yes Test).
   Public views read approved findings with the publishable key only, so a signed-in team member
   sees exactly what a visitor sees. Drafts, internal references and buyer details never load here. */
(() => {
  const U = window.BLUI;
  if (!U) return;
  const { esc, $, $$, L, byId } = U;
  const C = window.BL_CONFIG || {};

  /* ================= The twelve checks ================= */
  const AREAS = [
    ['dev', 'Developer'], ['docs', 'Approvals and documents'], ['price', 'Price and terms'], ['place', 'Location and liveability'],
  ];
  // q: what Brickloop records. ask/tip: the buyer's own question for The Yes Test. A plot or villa reads differently where noted.
  const CHECKS = [
    { n: 1, a: 'dev', t: 'Promoter and phase identity', q: 'Who the promoter is, which entity sells the home, and which phase this home belongs to.',
      ask: 'Do the names on the quote, the registration and the agreement all match?', tip: 'The seller on your receipt should be the promoter registered for this phase, or someone the registration names.', when: 'visit' },
    { n: 2, a: 'dev', t: 'Delivery record', q: 'At least two comparable projects this developer has completed, when they were promised and when they were handed over.',
      ask: 'Have you seen a finished project by this developer?', tip: 'Pick one like this home, five or more years old, and talk to the people living there.', when: 'visit' },
    { n: 3, a: 'dev', t: 'Progress and possession', q: 'What stage construction has reached, against the stated possession date.',
      plot: 'How far the layout works (roads, drains, power, water lines) have reached, against the stated handover date.',
      ask: 'Does what you saw on site match the possession date you were given?', tip: 'Compare the floor or stage you can see with the date in the registration, not the brochure.', when: 'visit' },
    { n: 4, a: 'docs', t: 'Registration', q: 'The K-RERA number for this phase, its stated completion date, where we read it and when. Where registration may not apply, we say so.',
      ask: 'Have you looked up this phase on K-RERA yourself?', tip: 'Match the number, the phase and the completion date with what the sales team told you.', when: 'pay' },
    { n: 5, a: 'docs', t: 'Plans and approvals', q: 'Whether the approved plans match the tower, layout and floor on offer. For a ready home, exactly which buildings the occupancy documents cover.',
      plot: 'Whether the approved layout, land conversion and plot boundaries match the plot on offer.',
      ask: 'Do the approved plans cover the exact tower or plot you are buying?', tip: 'An approval for one tower says nothing about the next one. For a ready home, ask which buildings the occupancy certificate names.', when: 'pay' },
    { n: 6, a: 'docs', t: 'Legal review', q: 'Whether a qualified lawyer has reviewed title, on what date and scope, and what is still open. Receiving a deed is not a legal review.',
      ask: 'Has a lawyer who works for you read the title documents?', tip: 'Ask for their written opinion and what it covers. A copy of a deed on its own clears nothing.', when: 'pay' },
    { n: 7, a: 'price', t: 'All-in cost', q: 'A dated quote with every mandatory charge, taxes as quoted, parking, deposits and maintenance advances. We show what is known, what is refundable, and any mandatory item still unpriced.',
      ask: 'Do you have a dated, written quote that prices every mandatory charge?', tip: 'A charge listed without an amount is still a charge. Ask for the figure before you pay anything.', when: 'negotiate' },
    { n: 8, a: 'price', t: 'Comparable value', q: 'Two or three nearby alternatives with their date, stage, configuration, area basis and price, and how they differ. Weak comparisons are marked.',
      ask: 'Have you compared the price with two or three similar homes nearby?', tip: 'Compare on the same area basis (carpet or super built-up) and the same stage of construction.', when: 'negotiate' },
    { n: 9, a: 'price', t: 'EOI, booking and withdrawal terms', q: 'Who is paid, how much and when, the refund conditions and cancellation deductions, and any difference between the written terms and what sales said.',
      ask: 'Do you know who you are paying, and what you get back if you withdraw?', tip: 'Read the written refund and cancellation terms. If they differ from what you were told, the written terms usually win.', when: 'pay' },
    { n: 10, a: 'place', t: 'Access and last mile', q: 'How the home is reached: the approach road, the last stretch and public transport, as observed or as reported.',
      ask: 'Have you made the trip at the hour you would usually travel?', tip: 'Drive or ride the last stretch yourself, at peak time, both ways.', when: 'visit' },
    { n: 11, a: 'place', t: 'Water and drainage', q: 'Where water comes from and how the area drains, kept apart as observed, reported or seasonal.',
      ask: 'Do you know where the water comes from in summer, and how the street drains in rain?', tip: 'Ask residents nearby, not only the sales office. Low roads show themselves within an hour of a downpour.', when: 'visit' },
    { n: 12, a: 'place', t: 'Daily living conditions', q: 'Noise, smells, light and what is being built nearby, with the tower, side or unit affected and the time we observed it.',
      villa: 'Noise, smells, light and what is being built nearby, with the side or homes affected and the time we observed it.',
      ask: 'Have you been there in the evening, and on the side your home faces?', tip: 'Traffic, a nearby site or a busy road can affect one side and not the other.', when: 'visit' },
  ];
  const what = (c, kind) => (kind && c[kind]) || c.q;
  const EV = { source_document: 'Source document checked', observed_on_site: 'Observed on site', stated_by_seller: 'Developer or seller stated', estimated: 'Estimated', awaiting: 'Awaiting evidence' };
  const EV_SAYS = {
    source_document: 'We read the document itself, at its source where we could.',
    observed_on_site: 'A Brickloop advisor saw it on site, on the date shown.',
    stated_by_seller: 'The developer or seller told us. We say so and do not vouch for it.',
    estimated: 'Our working figure, with the method beside it.',
    awaiting: 'Not checked yet. Nothing is filled in until it is.',
  };
  const EV_CHIP = { source_document: 'ver', observed_on_site: 'obs', stated_by_seller: 'own', estimated: 'est', awaiting: 'pen' };
  const FD = { acceptable: 'Acceptable for this stage', trade_off: 'Buyer trade-off', requires_resolution: 'Requires resolution', not_applicable: 'Not applicable' };
  const FD_SAYS = {
    acceptable: 'Nothing we found stands in the way at this stage.',
    trade_off: 'Not a problem in itself, but it costs something. Weigh it against what matters to you.',
    requires_resolution: 'Something must be settled before you go further, with the action and who owns it.',
    not_applicable: 'This check does not apply here, and we say why.',
  };
  const RC = { shortlist_visit: 'Shortlist for a visit', proceed_conditions: 'Proceed subject to stated conditions', negotiate: 'Negotiate', hold_before_paying: 'Hold before paying', remove_from_shortlist: 'Remove from this buyer’s shortlist' };
  const RC_SAYS = {
    shortlist_visit: 'Worth seeing in person. We say what to look at.',
    proceed_conditions: 'Go ahead once the stated conditions are met.',
    negotiate: 'The exact price, charge or term to push on, and the evidence behind it.',
    hold_before_paying: 'Pay nothing yet. We say what would lift the hold.',
    remove_from_shortlist: 'Only ever in a private second opinion, for one buyer.',
  };
  const SCOPE = { phase: 'Whole phase', tower: 'Tower', building: 'Building', plot: 'Plot', unit: 'Unit' };
  const scopeName = (k, r) => k === 'phase' ? 'Whole phase' : (r || SCOPE[k]);
  const KIND = { apartment: 'apartment', villa: 'villa', rowvilla: 'villa', villament: 'villa', plot: 'plot' };

  const day = d => d ? new Date(d.length === 10 ? d + 'T00:00:00' : d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const inr = n => n >= 1e7 ? '₹' + (n / 1e7).toFixed(2).replace(/\.?0+$/, '') + ' Cr' : n >= 1e5 ? '₹' + (n / 1e5).toFixed(2).replace(/\.?0+$/, '') + ' L' : '₹' + Number(n).toLocaleString('en-IN');

  /* ================= Loading approved assessments ================= */
  // Preview copies set window.BL_ASSESS_FIXTURES; the live site reads the database with the public key.
  const cache = new Map();
  const shape = a => {
    const v = (a.assessment_versions || []).find(x => x.state === 'approved');
    if (!v) return null;
    const pos = (x, y) => (x.position || 0) - (y.position || 0);
    return {
      id: a.id, project: a.project_id, phase: a.phase, kind: a.property_kind, qa: !!a.is_qa,
      version: v.version_no, approved: v.approved_at, summary: v.summary || '',
      findings: (v.assessment_findings || []).slice().sort((x, y) => x.check_no - y.check_no || pos(x, y)),
      costs: (v.assessment_costs || []).slice().sort(pos),
      recs: (v.assessment_recommendations || []).slice().sort(pos),
    };
  };
  const SEL = 'id,project_id,phase,property_kind,assessment_versions(id,version_no,state,summary,approved_at,assessment_findings(*),assessment_costs(*),assessment_recommendations(*))';
  async function load(pid) {
    if (cache.has(pid)) return cache.get(pid);
    const p = (async () => {
      if (window.BL_ASSESS_FIXTURES) return (window.BL_ASSESS_FIXTURES[pid] || []).map(shape).filter(Boolean);
      if (!C.url || !C.key || C.previewOnly === true) return [];
      try {
        const res = await fetch(`${C.url}/rest/v1/assessments?select=${SEL}&project_id=eq.${encodeURIComponent(pid)}&assessment_versions.state=eq.approved&apikey=${encodeURIComponent(C.key)}`);
        if (!res.ok) return []; // before the tables exist every home simply shows Assessment pending
        return (await res.json()).map(shape).filter(Boolean);
      } catch (e) { return []; }
    })();
    cache.set(pid, p);
    return p;
  }

  /* ================= Reading one assessment ================= */
  // Scopes a buyer can look at: the whole phase, plus each tower, building, plot or unit with its own finding.
  const scopesOf = a => {
    const seen = new Map();
    [...a.findings, ...a.costs, ...a.recs].filter(r => r.scope_kind && r.scope_kind !== 'phase' && r.scope_ref)
      .forEach(r => { const k = r.scope_kind + ':' + r.scope_ref.trim().toLowerCase(); if (!seen.has(k)) seen.set(k, { kind: r.scope_kind, ref: r.scope_ref.trim() }); });
    return [{ kind: 'phase', ref: '' }, ...seen.values()];
  };
  const same = (r, s) => r.scope_kind === s.kind && (r.scope_ref || '').trim().toLowerCase() === s.ref.toLowerCase();
  // The finding that applies to one check for one scope. A finding for Tower A never stands in for Tower B:
  // if a check has tower findings but none for this tower, this tower shows the gap.
  function resolve(a, n, s) {
    const rows = a.findings.filter(f => f.check_no === n);
    const phase = rows.find(f => f.scope_kind === 'phase') || { check_no: n, scope_kind: 'phase', evidence_status: 'awaiting', finding: null };
    const narrow = rows.filter(f => f.scope_kind !== 'phase');
    if (s.kind === 'phase') return { row: phase, narrow };
    const own = narrow.find(f => same(f, s));
    if (own) return { row: own, narrow: [], phase };
    const peers = narrow.filter(f => f.scope_kind === s.kind);
    if (peers.length) return { gap: true, row: { check_no: n, scope_kind: s.kind, scope_ref: s.ref, evidence_status: 'awaiting', finding: null }, peers, phase };
    return { row: phase, narrow: [], inherited: true };
  }
  const applies = (r, s) => r.scope_kind === 'phase' || s.kind === 'phase' || same(r, s);
  function costsFor(a, s) {
    const rows = a.costs.filter(c => applies(c, s));
    const priced = rows.filter(c => c.amount_inr != null && c.kind !== 'optional');
    const sum = xs => xs.reduce((t, c) => t + Number(c.amount_inr), 0);
    return {
      rows,
      nonRefundable: sum(priced.filter(c => !c.refundable)),
      refundable: sum(priced.filter(c => c.refundable)),
      known: sum(priced),
      unpriced: rows.filter(c => c.amount_inr == null && c.kind !== 'optional'),
      quoted: rows.map(c => c.quoted_on).filter(Boolean).sort().pop(),
    };
  }

  /* ================= Drawing ================= */
  const chipEv = k => `<span class="chip ${EV_CHIP[k] || 'pen'}">${esc(EV[k] || EV.awaiting)}</span>`;
  const chipFd = k => k ? `<span class="fd fd-${k}">${esc(FD[k])}</span>` : '<span class="fd fd-unset">Not yet assessed</span>';
  const FACT_NAMES = {
    rera_number: 'K-RERA number', phase_registered: 'Phase registered', stated_completion: 'Stated completion date', source: 'Source', applicability: 'Applicability',
    promoter: 'Promoter', seller: 'Selling entity', projects: 'Completed projects compared', stage_observed: 'Stage observed', possession_stated: 'Possession stated',
    documents: 'Documents reviewed', covers: 'What the documents cover', comparables: 'Comparables', payee: 'Paid to', amount: 'Amount', payment_date: 'When',
    refund: 'Refund conditions', deductions: 'Cancellation deductions', discrepancy: 'Written terms against what sales said', observed: 'Observed', reported: 'Reported',
    seasonal: 'Seasonal', affected: 'Affected', observed_at: 'Time observed', reviewer_scope: 'Review scope',
  };
  const facts = f => {
    const e = Object.entries(f.facts || {}).filter(([, x]) => x != null && String(x).trim() !== '');
    return e.length ? `<dl class="afacts">${e.map(([k, x]) => `<div><dt>${esc(FACT_NAMES[k] || k.replace(/_/g, ' '))}</dt><dd>${esc(Array.isArray(x) ? x.join('; ') : x)}</dd></div>`).join('')}</dl>` : '';
  };
  function findingBody(f) {
    if (f.finding === 'not_applicable') return `<p>${esc(f.na_reason || '')}</p>`;
    return `${f.buyer_implication ? `<p class="aimp">${esc(f.buyer_implication)}</p>` : ''}
      ${f.public_evidence ? `<p class="aev"><span>Evidence</span>${esc(f.public_evidence)}${f.checked_on ? ` · checked ${esc(day(f.checked_on))}` : ''}</p>` : ''}
      ${facts(f)}
      ${f.open_action ? `<p class="aact"><span>Open action</span>${esc(f.open_action)}${f.action_owner ? ` <i>Owner: ${esc(f.action_owner)}</i>` : ''}</p>` : ''}`;
  }
  function costBox(a, s) {
    const k = costsFor(a, s);
    if (!k.rows.length) return '';
    return `<div class="acost">
      <table><thead><tr><th>Item</th><th>Amount</th></tr></thead><tbody>${k.rows.map(c => `<tr><td>${esc(c.label)}${c.refundable ? ' <i>(refundable)</i>' : ''}${c.kind === 'optional' ? ' <i>(optional)</i>' : ''}${c.payable_at ? `<br><small>Payable: ${esc(c.payable_at)}</small>` : ''}${c.scope_kind !== 'phase' ? `<br><small>${esc(scopeName(c.scope_kind, c.scope_ref))} only</small>` : ''}</td><td>${c.amount_inr == null ? '<b class="np">Not priced</b>' : esc(inr(c.amount_inr))}</td></tr>`).join('')}</tbody></table>
      <dl class="atot">
        <div><dt>Known non-refundable cost</dt><dd>${esc(inr(k.nonRefundable))}</dd></div>
        <div><dt>Refundable deposits</dt><dd>${esc(inr(k.refundable))}</dd></div>
        <div><dt>Total known cash required${k.unpriced.length ? ', so far' : ''}</dt><dd>${esc(inr(k.known))}</dd></div>
      </dl>
      ${k.unpriced.length ? `<p class="aunp"><b>Not in the total:</b> ${k.unpriced.map(c => esc(c.label) + (c.payable_at ? ` (${esc(c.payable_at.toLowerCase())})` : '')).join(', ')}. ${k.unpriced.length === 1 ? 'This mandatory charge has' : 'These mandatory charges have'} no amount on the quote, so the full cost is not yet known.</p>` : ''}
      ${k.quoted ? `<p class="fine dk">Quote dated ${esc(day(k.quoted))}. Taxes as the quote shows them.</p>` : ''}
    </div>`;
  }
  function checkRow(a, c, s) {
    const r = resolve(a, c.n, s), f = r.row;
    const note = r.gap ? `<p class="agap">Checked for ${esc(r.peers.map(p => p.scope_ref).join(', '))} only. Nothing we saw for ${r.peers.length === 1 ? 'it' : 'them'} applies to ${esc(s.ref)}.</p>`
      : r.inherited ? '' : '';
    const narrow = (r.narrow || []).map(n => `<div class="anarrow"><p class="ascope">${esc(scopeName(n.scope_kind, n.scope_ref))}</p><div class="atags">${chipFd(n.finding)}${chipEv(n.evidence_status)}</div>${findingBody(n)}</div>`).join('');
    return `<details class="acheck" data-check="${c.n}"${f.finding === 'requires_resolution' || r.gap ? ' data-flag' : ''}>
      <summary><span class="an">${String(c.n).padStart(2, '0')}</span><span class="at">${esc(c.t)}</span><span class="atags">${chipFd(f.finding)}${chipEv(f.evidence_status)}</span></summary>
      <div class="abody"><p class="aq">${esc(what(c, a.kind))}</p>${note}${findingBody(f)}${c.n === 7 ? costBox(a, s) : ''}${narrow}</div>
    </details>`;
  }
  function recList(recs, s) {
    const xs = recs.filter(r => applies(r, s));
    if (!xs.length) return '';
    return `<ul class="arecs">${xs.map(r => `<li class="rec-${r.kind}"><p class="rk">${esc(RC[r.kind])}${r.scope_kind !== 'phase' ? ` · ${esc(scopeName(r.scope_kind, r.scope_ref))}` : ''}</p>
      <p class="ra">${esc(r.action)}</p><p class="rr">${esc(r.reason)}</p>
      ${r.conditions ? `<p class="rc"><span>${r.kind === 'hold_before_paying' ? 'What lifts the hold' : r.kind === 'negotiate' ? 'What to negotiate' : 'Conditions'}</span>${esc(r.conditions)}</p>` : ''}
      ${r.evidence ? `<p class="rc"><span>Evidence</span>${esc(r.evidence)}</p>` : ''}
      ${r.changes_if ? `<p class="rc"><span>What would change this</span>${esc(r.changes_if)}</p>` : ''}</li>`).join('')}</ul>`;
  }
  // The summary a buyer reads first, on a phone: what was reviewed, when, what could change the decision, what to do next.
  function summary(a, s) {
    const res = CHECKS.map(c => ({ c, r: resolve(a, c.n, s) }));
    const open = res.filter(x => x.r.row.finding === 'requires_resolution' || x.r.gap);
    const trade = res.filter(x => x.r.row.finding === 'trade_off');
    const waiting = res.filter(x => !x.r.gap && x.r.row.evidence_status === 'awaiting' && x.r.row.finding !== 'not_applicable');
    const line = x => `<li><b>${esc(x.c.t)}.</b> ${x.r.gap ? `Not checked for ${esc(s.ref)}.` : esc(x.r.row.buyer_implication || '')}</li>`;
    return `<div class="asum">
      <dl class="ameta">
        <div><dt>Reviewed</dt><dd>${esc(a.phase)}${s.kind !== 'phase' ? ', ' + esc(scopeName(s.kind, s.ref)) : ''}</dd></div>
        <div><dt>Last review</dt><dd>${esc(day(a.approved))}</dd></div>
        <div><dt>Open items</dt><dd>${open.length} to resolve · ${waiting.length} awaiting evidence</dd></div>
      </dl>
      ${a.summary ? `<p class="alede">${esc(a.summary)}</p>` : ''}
      ${open.length ? `<div class="akey"><h3>Could change your decision</h3><ul>${open.map(line).join('')}</ul></div>` : ''}
      ${trade.length ? `<div class="akey"><h3>Trade-offs to weigh</h3><ul>${trade.slice(0, 4).map(line).join('')}</ul></div>` : ''}
      ${a.recs.some(r => applies(r, s)) ? `<div class="akey"><h3>What we recommend next</h3>${recList(a.recs, s)}</div>` : ''}
    </div>`;
  }
  function full(a, s) {
    return `${summary(a, s)}
      <div class="aall"><h3 class="h-s">All twelve checks</h3>
      ${AREAS.map(([k, t]) => `<div class="aarea"><p class="eyebrow dk">${esc(t)}</p>${CHECKS.filter(c => c.a === k).map(c => checkRow(a, c, s)).join('')}</div>`).join('')}</div>`;
  }
  const pending = (name, extra = '') => `<div class="apend"><p class="pendb">Assessment pending</p>
    <p>Brickloop has not published a reviewed assessment for ${esc(name)} yet. Nothing on this page has been checked by us until it is.</p>${extra}</div>`;

  /* ================= Property page ================= */
  async function prop(l, box) {
    if (!box) return;
    box.innerHTML = '<p class="mute" role="status">Loading the assessment…</p>';
    const list = await load(l.id);
    if (!box.isConnected) return;
    if (!list.length) { box.innerHTML = pending(l.name); return; }
    let ai = 0, si = 0;
    const draw = () => {
      const a = list[ai], scopes = scopesOf(a), s = scopes[si] || scopes[0];
      box.innerHTML = `${a.qa ? '<p class="qa-flag">QA test case, not a real assessment</p>' : ''}
        ${list.length > 1 ? `<div class="aseg" role="group" aria-label="Phase">${list.map((x, i) => `<button type="button" data-aph="${i}" aria-pressed="${i === ai}">${esc(x.phase)}</button>`).join('')}</div>` : ''}
        ${scopes.length > 1 ? `<div class="aseg" role="group" aria-label="Show findings for">${scopes.map((x, i) => `<button type="button" data-asc="${i}" aria-pressed="${i === si}">${esc(scopeName(x.kind, x.ref))}</button>`).join('')}</div>` : ''}
        ${full(a, s)}`;
      $$('[data-aph]', box).forEach(b => b.addEventListener('click', () => { ai = +b.dataset.aph; si = 0; draw(); }));
      $$('[data-asc]', box).forEach(b => b.addEventListener('click', () => { si = +b.dataset.asc; draw(); }));
    };
    draw();
  }

  /* ================= Compare ================= */
  async function compare(ls, box) {
    if (!box || !ls.length) return;
    const all = await Promise.all(ls.map(l => load(l.id)));
    if (!box.isConnected) return;
    const as = all.map(x => x[0] || null); // the first phase; the property page shows every phase
    const cell = (a, f) => a ? f(a) : '<b class="pend">Assessment pending</b>';
    const scope = { kind: 'phase', ref: '' };
    const areaCell = (a, k) => {
      const rs = CHECKS.filter(c => c.a === k).map(c => ({ c, r: resolve(a, c.n, scope) }));
      const flag = rs.filter(x => x.r.row.finding === 'requires_resolution'), wait = rs.filter(x => x.r.row.evidence_status === 'awaiting' && x.r.row.finding !== 'not_applicable');
      const tr = rs.filter(x => x.r.row.finding === 'trade_off');
      const narrowGaps = rs.filter(x => (x.r.narrow || []).some(n => n.finding === 'requires_resolution' || n.evidence_status === 'awaiting'));
      return `<span class="acmp">${flag.map(x => `<span class="fd fd-requires_resolution">${esc(x.c.t)}</span>`).join('')}${tr.map(x => `<span class="fd fd-trade_off">${esc(x.c.t)}</span>`).join('')}
        ${narrowGaps.filter(x => !flag.includes(x)).map(x => `<span class="fd fd-requires_resolution">${esc(x.c.t)}: ${esc((x.r.narrow || []).filter(n => n.finding === 'requires_resolution' || n.evidence_status === 'awaiting').map(n => n.scope_ref).join(', '))}</span>`).join('')}
        ${wait.length ? `<small>${wait.length} awaiting evidence</small>` : ''}${!flag.length && !tr.length && !wait.length && !narrowGaps.length ? '<small>Nothing open</small>' : ''}</span>`;
    };
    const row = (k, f, cls = '') => `<div class="cr ${cls}"><span>${k}</span>${as.map(a => `<div class="cv">${cell(a, f)}</div>`).join('')}</div>`;
    box.innerHTML = `<div class="cr sub"><span>Brickloop assessment <small>Approved findings only</small></span>${as.map(a => `<div class="cv">${a ? `<b>${esc(a.phase)}</b><small>Reviewed ${esc(day(a.approved))}${a.qa ? ' · QA test case' : ''}</small>` : '<b class="pend">Assessment pending</b><small>Not reviewed. Nothing here is checked.</small>'}</div>`).join('')}</div>
      ${AREAS.map(([k, t]) => row(t, a => areaCell(a, k))).join('')}
      ${row('Known cash required', a => { const c = costsFor(a, scope); return c.rows.length ? `<b>${esc(inr(c.known))}</b>${c.unpriced.length ? `<small>Excludes ${c.unpriced.length} unpriced mandatory ${c.unpriced.length === 1 ? 'charge' : 'charges'}</small>` : ''}` : '<small>No dated quote yet</small>'; })}
      ${row('Recommended next', a => a.recs.length ? a.recs.map(r => `<span class="rk">${esc(RC[r.kind])}${r.scope_kind !== 'phase' ? ' · ' + esc(r.scope_ref) : ''}</span>`).join('') : '<small>None yet</small>')}`;
  }

  /* ================= How we assess ================= */
  // One labelled worked example, built from invented figures: a dated quote that lists a mandatory charge with no amount.
  const EXAMPLE = {
    id: 'example', project: 'example', phase: 'Phase 1', kind: 'apartment', approved: '2026-12-15', summary: '',
    findings: [{ check_no: 7, scope_kind: 'phase', evidence_status: 'source_document', finding: 'requires_resolution',
      buyer_implication: 'The quoted total excludes a mandatory charge of unknown value.', public_evidence: 'Developer’s cost sheet', checked_on: '2026-12-15',
      open_action: 'Obtain a revised written quote before the buyer pays a booking amount.', action_owner: 'Brickloop advisor' }],
    costs: [
      { label: 'Base price, 2 BHK', kind: 'base_price', amount_inr: 9500000, refundable: false, quoted_on: '2026-12-12', scope_kind: 'phase' },
      { label: 'GST as quoted', kind: 'tax', amount_inr: 475000, refundable: false, scope_kind: 'phase' },
      { label: 'Covered car park', kind: 'parking', amount_inr: 350000, refundable: false, scope_kind: 'phase' },
      { label: 'Maintenance deposit', kind: 'refundable_deposit', amount_inr: 120000, refundable: true, scope_kind: 'phase' },
      { label: 'Clubhouse charge', kind: 'mandatory_charge', amount_inr: null, refundable: false, payable_at: 'At possession', scope_kind: 'phase' },
    ],
    recs: [{ kind: 'hold_before_paying', scope_kind: 'phase', action: 'Do not pay a booking amount yet.', reason: 'A mandatory charge has no price, so the full cost is unknown.',
      conditions: 'A revised written quote that prices the clubhouse charge.', changes_if: 'A revised quote within the buyer’s budget lifts the hold.' }],
  };
  function how(v) {
    const { hero, cta } = window.BLPages.parts;
    const s = { kind: 'phase', ref: '' };
    v.innerHTML = hero('How we assess', 'What we check, and <em>how sure we are.</em>', 'Every assessment covers one project phase, the same twelve checks, and a label on each finding.', '', 'review') + `
    <section class="sec"><div class="wrap">
      <div class="hwa-intro">
        <p>We assess a project one phase at a time. Where a tower, building, plot or unit differs, it gets its own finding. A document checked for Tower A is never evidence for Tower B.</p>
        <p>There is no score and no star rating. A finding stays open until it is resolved, and a home we have not reviewed says <b>Assessment pending</b>.</p>
        <p><a class="lk" href="#/about">Who does the work</a></p>
      </div>
      <h2 class="h-l rv">Twelve checks, <em>four areas.</em></h2>
      <div class="hwa-grid">${AREAS.map(([k, t], i) => `<div class="hwa-area rv d${i}"><p class="eyebrow dk">${esc(t)}</p><ol>${CHECKS.filter(c => c.a === k).map(c => `<li><span>${String(c.n).padStart(2, '0')}</span><div><h3>${esc(c.t)}</h3><p>${esc(c.q)}</p></div></li>`).join('')}</ol></div>`).join('')}</div>
    </div></section>
    <section class="sec ivory"><div class="wrap">
      <h2 class="h-l rv">Each finding has <em>two labels.</em></h2>
      <div class="hwa-two">
        <div><h3 class="h-s">How we know</h3><ul class="hwa-l">${Object.keys(EV).map(k => `<li>${chipEv(k)}<p>${esc(EV_SAYS[k])}</p></li>`).join('')}</ul></div>
        <div><h3 class="h-s">What it means for you</h3><ul class="hwa-l">${Object.keys(FD).map(k => `<li>${chipFd(k)}<p>${esc(FD_SAYS[k])}</p></li>`).join('')}</ul>
          <p class="fine dk">Each finding also says, in one sentence, what it means for a buyer, and any open action with who owns it.</p></div>
      </div>
    </div></section>
    <section class="sec"><div class="wrap">
      <h2 class="h-l rv">Recommendations are <em>actions.</em></h2>
      <p class="lede">People write and approve every recommendation. Each one gives the action, the reason, and what would change it. Two can stand together: worth a visit, but hold before paying.</p>
      <ul class="hwa-recs">${Object.keys(RC).map(k => `<li><b>${esc(RC[k])}</b><p>${esc(RC_SAYS[k])}</p></li>`).join('')}</ul>
      <p class="fine dk">A check we have not done never counts in a home’s favour. The decision is always yours.</p>
    </div></section>
    <section class="sec ivory"><div class="wrap">
      <p class="eyebrow dk">Worked example</p>
      <h2 class="h-l">A checked document can still <em>leave something open.</em></h2>
      <p class="lede">Invented figures, to show how one check reads. The developer’s dated quote lists a clubhouse charge, payable at possession, with no amount.</p>
      <div class="hwa-ex"><span class="label">Example, not a real home</span>${checkRow(EXAMPLE, CHECKS[6], s).replace('<details', '<details open')}${recList(EXAMPLE.recs, s)}</div>
    </div></section>` + cta('Want a home looked at this way? Ask for a second opinion.');
    return 'How we assess';
  }

  /* ================= The Yes Test: the buyer's own check, on the same twelve ================= */
  const MOMENTS = [['visit', 'Before you visit'], ['negotiate', 'Before you negotiate'], ['pay', 'Before you pay an EOI or booking amount']];
  const ORDER = MOMENTS.flatMap(([m]) => CHECKS.filter(c => c.when === m));
  const KEY = 'brickloop-yes-2';
  const fresh = (home = '') => ({ home, answers: {}, index: -1, quick: true, found: null });
  let yt = fresh();
  function restore() {
    try {
      const x = JSON.parse(sessionStorage.getItem(KEY));
      if (!x || typeof x.home !== 'string' || (x.home && !byId(x.home))) return fresh();
      const a = fresh(x.home);
      for (const c of ORDER) if (['yes','no','ns'].includes(x.answers?.[c.n])) a.answers[c.n] = x.answers[c.n];
      a.quick = !!x.quick;
      if (Number.isInteger(x.index) && x.index >= 0 && x.index <= ORDER.length) a.index = x.index;
      return a;
    } catch { return fresh(); }
  }
  function saveYes() {
    const {home, answers, index, quick} = yt;
    try { sessionStorage.setItem(KEY, JSON.stringify({home,answers,index,quick})); } catch {}
  }
  const short = ORDER.filter(c => [4,7,10].includes(c.n));
  const homeName = state => byId(state.home)?.name || 'A home outside the selection';
  const openItems = state => ORDER.filter(c => ['no','ns'].includes(state.answers[c.n]));
  const nextItems = state => ORDER.filter(c => !state.answers[c.n]);
  const status = a => ({yes:'Yes', ns:'Not sure', no:'No'})[a] || 'Unchecked';
  const share = state => {
    const labels = ['Promoter','Delivery','Possession','RERA','Plans','Title','All-in cost','Comparables','EOI terms','Access','Water','Daily life'];
    const codes = openItems(state).map(c => labels[c.n - 1]).join(', ');
    return `<button class="btn" data-lead="second_opinion" data-title="Request a Decision Note" data-project="${esc(state.home)}" data-open="${codes ? 'YES Test · ' + codes : ''}">Ask for a Decision Note</button>`;
  };
  function drawYes(focus = true) {
    const box = $('#yt'); if (!box) return;
    const seq = yt.quick ? short : ORDER;
    const answered = Object.keys(yt.answers).length;
    if (yt.index < 0) {
      box.innerHTML = `<div class="ytq ytstart">
        <h2 class="ytt" tabindex="-1">Which home are you considering?</h2>
        <label class="sel ytsel"><span>Home · optional</span><select id="ytHome"><option value="">A home outside the selection</option>${L.map(l => `<option value="${esc(l.id)}"${yt.home === l.id ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>
        <div class="bl-actions"><button class="btn" data-start="quick">Three quick checks</button><button class="lk" data-start="all">All twelve checks</button></div>
        <p class="yttip">Start with your commute, the full price and registration. You can finish the rest later in this tab.</p></div>`;
    } else if (yt.index >= seq.length) {
      const open = openItems(yt), rest = nextItems(yt);
      box.innerHTML = `<div class="ytres"><p class="eyebrow">${esc(homeName(yt))} · ${answered} of 12 answered</p>
        <h2 class="h-l" tabindex="-1">${open.length ? open.length + (open.length === 1 ? ' question to resolve.' : ' questions to resolve.') : rest.length ? 'You’ve made a start.' : 'Your checklist is complete.'}</h2>
        <p class="lede">These are your answers. Only a reviewed Decision Note contains an advisor’s recommendation.</p>
        ${MOMENTS.map(([m,t]) => {
          const group = open.filter(c => c.when === m);
          return group.length ? `<div class="ytg"><h3>${t}</h3><ul>${group.map(c => `<li><span class="chip">${status(yt.answers[c.n])}</span><div><b>${esc(c.ask)}</b><p>${esc(c.tip)}</p></div></li>`).join('')}</ul></div>` : '';
        }).join('')}
        <div class="bl-actions">${rest.length ? `<button class="btn" data-continue>Continue · ${rest.length} left</button>` : ''}
          <a class="lk" href="#/decision-note/mine">Review my answers</a>${share(yt)}
          <button class="lk" data-clear>Start again</button></div></div>`;
    } else {
      const c = seq[yt.index], finding = yt.found && resolve(yt.found,c.n,{kind:'phase',ref:''})?.row;
      const proof = finding ? `<div class="ytfound"><p>${esc(yt.found.phase)} · ${esc(day(yt.found.approved))}</p>${chipFd(finding.finding)} ${chipEv(finding.evidence_status)}<p>${esc(finding.buyer_implication || '')}</p></div>` :
        yt.home ? '<p class="ytfound">No published finding available for this check.</p>' : '';
      box.innerHTML = `<div class="ytq">
        <p class="eyebrow">${esc(homeName(yt))} · ${yt.index+1} of ${seq.length}</p>
        <h2 class="ytt" tabindex="-1">${esc(c.ask)}</h2><p class="yttip">${esc(c.tip)}</p>${proof}
        <div class="yta" role="group" aria-label="Your answer">${['yes','ns','no'].map(k => `<button data-yt="${k}" aria-pressed="${yt.answers[c.n]===k}">${status(k)}</button>`).join('')}</div>
        <div class="bl-actions"><button class="lk" data-ytback>Back</button>${answered ? '<a class="lk" href="#/decision-note/mine">Review my answers</a>' : ''}<button class="lk" data-clear>Start again</button></div></div>`;
    }
    if (focus) {
      $('h2', box)?.focus({preventScroll:true});
      box.scrollIntoView({block:'start',behavior:U.reduce?'auto':'smooth'});
    }
  }
  async function refreshYes(focus) {
    const snapshot = yt, box = $('#yt');
    drawYes(focus);
    if (snapshot.home && snapshot.index >= 0) {
      const xs = await load(snapshot.home);
      if (snapshot !== yt || !box?.isConnected || !xs.length) return;
      snapshot.found = xs.length === 1 ? xs[0] : null;
      if (snapshot.found) drawYes(false);
    }
  }
  function yes(v, id) {
    yt = restore();
    if (id && byId(id) && id !== yt.home) yt = fresh(id);
    if (id && !byId(id)) yt = fresh();
    v.innerHTML = `<section class="yt dark"><div class="wrap">
      <div class="ythead"><p class="eyebrow">The YES Test</p><h1 class="h-hero">What’s still <em>open?</em></h1><p class="lede">Check a home before a visit, negotiation or payment. Your answers stay in this tab unless you choose to share them.</p></div>
      <div id="yt" aria-live="polite"></div></div></section>`;
    refreshYes(false);
    return 'The YES Test';
  }
  document.addEventListener('click', e => {
    const t = e.target.closest('#yt button'); if (!t) return;
    const seq = yt.quick ? short : ORDER;
    if (t.dataset.start) {
      const home = $('#ytHome').value;
      if (home !== yt.home) yt = fresh(home);
      yt.index = 0; yt.quick = t.dataset.start === 'quick';
    } else if (t.dataset.yt && seq[yt.index]) {
      yt.answers[seq[yt.index].n] = t.dataset.yt;
      do { yt.index++; } while (seq[yt.index] && yt.answers[seq[yt.index].n]);
    } else if (t.hasAttribute('data-continue')) {
      yt.quick = false; yt.index = ORDER.findIndex(c => !yt.answers[c.n]);
    } else if (t.hasAttribute('data-ytback')) yt.index--;
    else if (t.hasAttribute('data-clear')) yt = fresh();
    else return;
    saveYes();
    if (t.dataset.start) refreshYes(true); else drawYes();
  });

  function note(v, mode) {
    const state = restore(), mine = mode === 'mine' && Object.keys(state.answers).length;
    const example = `<article class="bl-note">
      <p class="eyebrow dk">Fictional example · Two 3 BHK homes</p>
      <h2 class="h-l">Visit the smaller home first.</h2>
      <p>A family wants a study and a school run under 30 minutes. Their firm all-in ceiling is ₹1.80 crore.</p>
      <dl>
        <div><dt>Home A · ₹1.74 Cr</dt><dd>The smaller bedroom fits a desk. A weekday school run took 22 minutes. The written quote includes parking.</dd></div>
        <div><dt>Home B · ₹1.79 Cr quoted</dt><dd>A separate study gives both parents room to work. Parking is unpriced. The school run took 39 minutes.</dd></div>
        <div><dt>The trade-off</dt><dd>Home A gives up a dedicated study. Home B misses the travel limit and may exceed the budget.</dd></div>
        <div><dt>Before paying</dt><dd>Repeat the school run during term. Get a complete unit quote and a written legal review. Keep the decision open until both are in hand.</dd></div>
        <div><dt>What could change this</dt><dd>Reconsider Home B if a school bus solves the morning journey and its final price stays within ₹1.80 crore.</dd></div>
      </dl></article>`;
    const list = mine ? `<article class="bl-note"><p class="eyebrow dk">Personal checklist · Self-reported</p><h2 class="h-l">${esc(homeName(state))}</h2>
      <p>${openItems(state).length} open · ${nextItems(state).length} unchecked. An advisor has not reviewed these answers.</p>
      <dl>${ORDER.map((c,i) => `<div><dt>${esc(c.t)}<br><button class="lk" data-revisit="${i}">${status(state.answers[c.n])} · Edit</button></dt><dd>${esc(c.ask)}${state.answers[c.n] !== 'yes' ? '<p>'+esc(c.tip)+'</p>' : ''}</dd></div>`).join('')}</dl></article>` : example;
    v.innerHTML = `<section class="sec"><div class="wrap bl-paper">
      <p class="eyebrow dk">Brickloop Advisors</p><h1 class="h-xl">${mine?'Your YES Test':'The Decision Note'}</h1>
      <p class="bl-intro">${mine?'Your working list, saved in this tab.':'A second opinion on the homes you’ve shortlisted. See the trade-offs, our recommendation and what could change it.'}</p>
      ${list}
      <div class="bl-actions">${share(mine ? state : fresh())}<button class="lk" data-print-note>Print or save PDF</button>
        <a class="lk" href="${mine?'#/decision-note':'#/yes-test'}">${mine?'Read an example Decision Note':'Take the YES Test'}</a>
        ${!mine && Object.keys(state.answers).length ? '<a class="lk" href="#/decision-note/mine">My checklist</a>' : ''}
      </div>
      <p class="bl-after">A shared Decision Note is available through <a class="lk" href="#/account">your account</a>. <a class="lk" href="#/about">Who reviews it and who pays</a></p>
    </div></section>`;
    v.querySelectorAll('[data-revisit]').forEach(b => b.onclick = () => {
      yt = state; yt.quick = false; yt.index = +b.dataset.revisit; saveYes(); location.hash = '#/yes-test';
    });
    return mine ? 'My checklist' : 'Decision Note';
  }
  document.addEventListener('click', e => { if (e.target.closest('[data-print-note]')) window.print(); });
  window.BLAssess = { CHECKS, AREAS, EV, EV_SAYS, FD, RC, SCOPE, KIND, what, day, inr, load, shape, resolve, scopesOf, costsFor, full, summary, recList, checkRow, chipEv, chipFd, pending, prop, compare, how, yes, note, clear: () => cache.clear() };
})();
