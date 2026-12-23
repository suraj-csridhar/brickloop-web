/* Sections 7 to 10 (23 Dec 2026): the rules behind the review journey, saved homes and partner rows, kept apart from the
   pages so they can be tested without a browser (tests/review-core.test.mjs).
   - The YES Test is the buyer's own answers. Nothing here turns an answer into a finding: every result says it is self-reported.
   - Visit readiness and payment readiness are worked out separately. A "No" on a gate check stops payment whatever else
     the buyer said or prefers, because the 32 checks (assess.js, framework in How we assess) treat a gate Red that way.
   - A Decision Note is reopened when the approved assessment it was written on has been replaced (a revised quote or
     finding), and marked stale when it is older than STALE_DAYS or a quote it relied on has expired. */
(function (root) {
  // What the visitor is deciding today. Each maps to the moments in the 32 checks (check.when).
  const DECISIONS = [
    ['visit', 'Whether to visit a home', ['visit']],
    ['negotiate', 'What to ask before negotiating', ['visit', 'negotiate']],
    ['pay', 'Whether to pay an EOI or booking amount', ['visit', 'negotiate', 'pay']],
  ];
  const decisionOf = k => DECISIONS.find(d => d[0] === k) || null;
  const QUICK = [6, 19, 23]; // registration, the full price, the commute
  const STALE_DAYS = 90;

  const groups = checks => ({
    visit: checks.filter(c => c.when === 'visit'),
    payment: checks.filter(c => c.when === 'negotiate' || c.when === 'pay'),
  });
  // One readiness, from the buyer's answers only.
  //   stop: a gate check answered No (payment also counts gate checks from the visit list)
  //   open: something answered No or Not sure
  //   unchecked: nothing open, but questions not answered yet
  //   clear: every question answered Yes (still self-reported)
  function readinessOf(list, answers, gates) {
    const no = list.filter(c => answers[c.n] === 'no'), ns = list.filter(c => answers[c.n] === 'ns'), un = list.filter(c => !answers[c.n]);
    const stops = gates.filter(c => answers[c.n] === 'no');
    const state = stops.length ? 'stop' : no.length || ns.length ? 'open' : un.length ? 'unchecked' : 'clear';
    return { state, no: no.length, notSure: ns.length, unanswered: un.length, total: list.length, stops: stops.map(c => c.n), selfReported: true };
  }
  function readiness(checks, answers = {}) {
    const g = groups(checks);
    return {
      visit: readinessOf(g.visit, answers, g.visit.filter(c => c.gate)),
      payment: readinessOf(g.payment, answers, checks.filter(c => c.gate)),
    };
  }
  const READY_SAYS = {
    visit: { stop: 'Not ready to visit', open: 'Visit, with questions to settle', unchecked: 'Not checked yet', clear: 'Ready to visit, on your answers' },
    payment: { stop: 'Do not pay yet', open: 'Not ready to pay', unchecked: 'Not checked yet', clear: 'Ready to pay, on your answers' },
  };

  // The one question to settle first, and the step that settles it.
  // Order: a gate check answered No; a No in today's decision; a gate check Not sure; Not sure in today's decision;
  // any other No; any other Not sure; then the first question in today's decision not answered yet.
  function leadItem(checks, answers = {}, decision = 'pay') {
    const d = decisionOf(decision) || DECISIONS[2], inD = c => d[2].includes(c.when);
    const tiers = [
      c => c.gate && answers[c.n] === 'no',
      c => inD(c) && answers[c.n] === 'no',
      c => c.gate && answers[c.n] === 'ns',
      c => inD(c) && answers[c.n] === 'ns',
      c => answers[c.n] === 'no',
      c => answers[c.n] === 'ns',
      c => inD(c) && !answers[c.n],
    ];
    for (let i = 0; i < tiers.length; i++) {
      const c = checks.find(tiers[i]);
      if (c) return { check: c, answer: answers[c.n] || null, serious: i === 0, next: nextStep(c, answers[c.n]) };
    }
    return null;
  }
  const lower = t => t ? t.charAt(0).toLowerCase() + t.slice(1) : '';
  function nextStep(c, a) {
    if (a === 'no' && c.gate) return `Pay nothing until this is fixed. Good looks like: ${lower(c.g)}.`;
    if (a === 'no') return `Ask for this in writing before you go further. Good looks like: ${lower(c.g)}.`;
    if (a === 'ns') return `Find out before you go further. Good looks like: ${lower(c.g)}.`;
    return `Answer this next. Good looks like: ${lower(c.g)}.`;
  }

  // What a second-opinion request would carry from the YES Test, shown to the buyer before they agree to share it.
  // Only the home's name (or the name they typed for an outside project), today's decision and the answers.
  function shareSummary(checks, state) {
    const answered = checks.filter(c => state.answers && state.answers[c.n]);
    const label = { yes: 'Yes', no: 'No', ns: 'Not sure' };
    return {
      home: state.homeName || 'A home outside the selection',
      decision: (decisionOf(state.decision) || [])[1] || '',
      lines: answered.map(c => `${c.s}: ${label[state.answers[c.n]]}`),
      text: answered.map(c => `${c.s}: ${label[state.answers[c.n]]}`).join('; ').slice(0, 900),
    };
  }

  // A shared Decision Note: is it still current?
  // homes: [{ attached: version id the note used, latest: current approved version id or null, quotesUntil: [dates] }]
  function noteStatus({ sharedAt, homes = [], now = new Date() }) {
    const reasons = [];
    const reopened = homes.some(h => h.attached && h.latest && h.attached !== h.latest);
    if (reopened) reasons.push('Brickloop has published a revised assessment for a home in this note, for example a new quote.');
    const age = sharedAt ? (new Date(now) - new Date(sharedAt)) / 864e5 : 0;
    const old = age > STALE_DAYS;
    if (old) reasons.push(`This note is more than ${STALE_DAYS} days old.`);
    const today = new Date(now).toISOString().slice(0, 10);
    const expired = homes.some(h => (h.quotesUntil || []).some(d => d && String(d).slice(0, 10) < today));
    if (expired) reasons.push('A quote this note relied on has expired.');
    return { reopened, stale: reopened || old || expired, reasons };
  }

  // Masked contact for a signed-in visitor: enough to recognise, not enough to read back.
  function mask(v) {
    v = String(v || '').trim();
    if (!v) return '';
    if (v.includes('@')) { const [u, d] = v.split('@'); return (u.length <= 2 ? u[0] + '•' : u.slice(0, 2) + '•'.repeat(Math.min(6, u.length - 2))) + '@' + d; }
    const dg = v.replace(/[^0-9+]/g, '');
    return dg.length > 4 ? dg.slice(0, dg.startsWith('+') ? 3 : 0) + '•'.repeat(Math.max(4, dg.length - (dg.startsWith('+') ? 7 : 4))) + dg.slice(-4) : '••••';
  }
  // The single contact field: a mobile number or an email address.
  const digits = p => String(p || '').replace(/[^0-9]/g, '');
  const isEmail = v => /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[a-z]{2,}$/i.test(String(v || '').trim()) && String(v).trim().length <= 254;
  const isMobile = v => { const s = String(v || '').trim(); return /^[0-9 +()-]+$/.test(s) && (/^(91|0)?[6-9][0-9]{9}$/.test(digits(s)) || (/^\+/.test(s) && /^[1-9][0-9]{10,14}$/.test(digits(s)))); };
  const contactKind = v => isEmail(v) ? 'email' : isMobile(v) ? 'mobile' : String(v || '').trim() ? 'invalid' : 'empty';
  // Channels the visitor may pick: a mobile offers WhatsApp (first) or a phone call (only if they choose it); email goes by email.
  const channelsFor = kind => kind === 'mobile' ? ['whatsapp', 'phone'] : kind === 'email' ? ['email'] : [];
  const CHANNEL_NAME = { whatsapp: 'WhatsApp', phone: 'a phone call', email: 'email' };
  // The consent sentence names Brickloop, this request and the channel picked.
  const consentText = (request, channel) => `I agree that Brickloop may contact me by ${CHANNEL_NAME[channel] || 'the channel I choose'} about ${request}.`;

  /* ---------- Saved homes ---------- */
  // Guests: ids only, on this device. Account: shortlist_items. Never a lead, a developer contact or marketing.
  const MAX_COMPARE = 3;
  const cleanIds = xs => [...new Set((Array.isArray(xs) ? xs : []).filter(x => typeof x === 'string' && /^[a-z0-9-]{1,80}$/.test(x)))];
  // Merging guest saves into an account: keep every account save, add guest saves that are still published and not already
  // saved, and report which guest saves can be cleared from the device (everything imported or already in the account).
  function mergePlan(guest, account, published) {
    const g = cleanIds(guest), a = new Set(cleanIds(account)), pub = new Set(cleanIds(published));
    const add = g.filter(id => !a.has(id) && pub.has(id));
    const already = g.filter(id => a.has(id));
    const keep = g.filter(id => !a.has(id) && !pub.has(id)); // no longer listed: stays on the device, shown as unavailable
    return { add, already, keep, clearAfter: [...add, ...already] };
  }

  /* ---------- Partner rows on the business pages (Section 10) ---------- */
  // rows[group] lists names in the order Brickloop gave; approval[name] says what may show publicly.
  // A name shows only when its relationship is approved for that page; a channel-partner (CP) tie alone never qualifies for land.
  function partnerRow(group, list, approval = {}, max = 6) {
    return list.filter(p => {
      const a = approval[p.name] || {};
      if (a.confidential) return false;
      if (!(group in p.groups)) return false;
      if (a.rows && !a.rows.includes(group)) return false;
      return true;
    }).sort((x, y) => x.groups[group] - y.groups[group]).slice(0, max)
      .map(p => ({ name: p.name, logo: (approval[p.name] || {}).logo || null, mono: !!(approval[p.name] || {}).mono }));
  }

  const api = { DECISIONS, decisionOf, QUICK, STALE_DAYS, readiness, READY_SAYS, leadItem, nextStep, shareSummary, noteStatus,
    mask, contactKind, channelsFor, CHANNEL_NAME, consentText, isEmail, isMobile, MAX_COMPARE, cleanIds, mergePlan, partnerRow };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BLReviewCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
