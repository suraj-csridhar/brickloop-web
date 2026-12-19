/* Life Profile discovery (BL-003 revision): the rules behind the three steps, with no page code.
   Wording for the questions, options, budget bands, the button and the three example headlines is Brickloop's
   own (BL-003 revision spec). Matching uses only what each listing states: its kind of home, configuration,
   starting price, zone and sales stage. It never claims a commute, an EMI that is affordable, or a buyer need
   that was not given. Loads in the browser as window.BLDiscoveryCore and in Node for the tests. */
(function (root) {
  const PRIORITIES = [
    { id: 'time', label: 'More time' },
    { id: 'space', label: 'More space' },
    { id: 'privacy', label: 'More privacy' },
    { id: 'greenery', label: 'More greenery' },
    { id: 'convenience', label: 'More convenience' },
    { id: 'financial', label: 'More financial freedom' },
  ];

  // Step 2: one question, chosen by the first priority
  const CONTEXT = {
    time: { q: 'Where does most of your time go?', options: [['commute', 'Work commute'], ['school', 'School runs'], ['errands', 'Everyday errands']] },
    space: { q: 'What are you missing today?', options: [['bedroom', 'Extra bedroom'], ['office', 'Home office'], ['living', 'Larger living area'], ['outdoors', 'Outdoors']] },
    privacy: { q: 'What does privacy mean to you?', options: [['neighbours', 'Fewer neighbours'], ['quiet', 'Quiet surroundings'], ['independent', 'Independent living']] },
    greenery: { q: 'Where would you spend a Sunday morning?', options: [['garden', 'Private garden'], ['trail', 'Walking trail'], ['park', 'Nearby park']] },
    convenience: { q: 'What should be closer?', options: [['work', 'Work'], ['schools', 'Schools'], ['metro', 'Metro'], ['essentials', 'Everyday essentials']] },
    financial: { q: 'What would put you at ease?', options: [['emi', 'Lower EMI'], ['maintenance', 'Lower maintenance'], ['price', 'Lower purchase price']] },
  };

  // Step 3: lower and upper limits in crore (null means no limit)
  const BUDGETS = [
    { id: 'u1', label: 'Under ₹1 Cr', lo: 0, hi: 1 },
    { id: '1-1.5', label: '₹1–1.5 Cr', lo: 1, hi: 1.5 },
    { id: '1.5-2', label: '₹1.5–2 Cr', lo: 1.5, hi: 2 },
    { id: '2-3', label: '₹2–3 Cr', lo: 2, hi: 3 },
    { id: '3-5', label: '₹3–5 Cr', lo: 3, hi: 5 },
    { id: '5+', label: '₹5 Cr+', lo: 5, hi: null },
    { id: 'exploring', label: "I'm still exploring", lo: null, hi: null },
  ];
  // When the upper limit is not firm, homes that start up to this much above it are shown, and say so.
  const STRETCH = 0.15;

  /* ---------- Results headline ---------- */
  // The three marked "spec" are Brickloop's examples, word for word. The rest follow their pattern and are draft copy.
  const SINGLE = {
    time: 'A little more time.',
    space: 'A little more room.',
    privacy: 'A little more privacy.',
    greenery: 'A little more green.',
    convenience: 'Everything a little closer.',
    financial: 'Within your comfort zone.',
  };
  const PAIR = {
    'space+time': 'A little more time. A little more room.', // spec
    'greenery+privacy': 'A quieter corner of Bengaluru.', // spec
    'financial+space': 'Room to grow, within your comfort zone.', // spec
    'privacy+time': 'More of your day. More of it to yourself.',
    'greenery+time': 'A little more time. A little more green.',
    'convenience+time': 'Less time getting there. More time being there.',
    'financial+time': 'A little more time, within your comfort zone.',
    'privacy+space': 'Room to spread out. Space to yourself.',
    'greenery+space': 'A little more room. A little more green.',
    'convenience+space': 'More room, with everything close by.',
    'convenience+privacy': 'Quiet, with everything close by.',
    'financial+privacy': 'A place of your own, within your comfort zone.',
    'convenience+greenery': 'Green, and close to everything.',
    'financial+greenery': 'A little more green, within your comfort zone.',
    'convenience+financial': 'Everything close by, within your comfort zone.',
  };
  const pairKey = (a, b) => [a, b].sort().join('+');
  function headline(priorities) {
    const p = (priorities || []).filter(id => SINGLE[id]);
    if (!p.length) return 'Homes across Bengaluru.';
    if (p.length === 1) return SINGLE[p[0]];
    return PAIR[pairKey(p[0], p[1])];
  }

  /* ---------- What a listing states ---------- */
  // Starting price in crore from a label such as "₹1.6 Cr" or "₹68 L"; null when the listing gives none.
  function priceCr(label) {
    const m = /([\d][\d,]*(?:\.\d+)?)\s*(cr|crore|crores|l|lakh|lakhs|lac|lacs)\b/i.exec(String(label || ''));
    if (!m) return null;
    const n = parseFloat(m[1].replace(/,/g, ''));
    if (!isFinite(n)) return null;
    return /^c/i.test(m[2]) ? n : n / 100;
  }
  // Largest number of bedrooms the configuration states, or null (plots, or no BHK given)
  function maxBhk(cfg) {
    const s = String(cfg || '');
    if (!/bhk/i.test(s)) return null;
    const nums = (s.match(/\b\d\b/g) || []).map(Number).filter(n => n > 0 && n < 10);
    return nums.length ? Math.max(...nums) : null;
  }
  const KIND = { apartment: 'An apartment', villa: 'A villa', rowvilla: 'A row villa', villament: 'A villament', plot: 'A plotted development' };
  function stageOf(l) {
    const s = l.stage || '';
    if (s === 'ready_to_move' || (l.tags || []).includes('ready') || /ready to move/i.test(l.status || '')) return 'ready';
    if (s === 'pre_launch' || s === 'new_launch' || (l.tags || []).includes('launch') || /launch/i.test(l.status || '')) return 'launch';
    if (s === 'under_construction' || /under construction/i.test(l.status || '')) return 'uc';
    return '';
  }

  /* ---------- How each answer is matched, using listing facts only ---------- */
  // Each rule returns a short reason built from what the listing states, or '' when it does not apply.
  // An answer with no rule here (commute, schools, metro, quiet, trails, parks, maintenance) is not matched,
  // because no listing states it. The results say so instead of guessing.
  const kinds = list => l => list.includes(l.type) ? KIND[l.type] : '';
  const bigger = n => l => { const b = maxBhk(l.cfg); return b && b >= n ? `Has ${b} BHK homes` : ''; };
  const RULES = {
    space: {
      _: l => kinds(['villa', 'rowvilla', 'villament', 'plot'])(l) || bigger(3)(l),
      bedroom: bigger(3), office: bigger(3),
      living: kinds(['villa', 'rowvilla', 'villament']),
      outdoors: kinds(['villa', 'rowvilla', 'villament', 'plot']),
    },
    privacy: {
      _: kinds(['villa', 'rowvilla', 'plot']),
      neighbours: kinds(['villa', 'rowvilla', 'plot']),
      independent: kinds(['villa', 'plot']),
    },
    greenery: { garden: kinds(['villa', 'rowvilla', 'plot']) },
    financial: {},
  };
  function reasonFor(priority, context, l) {
    const r = RULES[priority];
    if (!r) return '';
    const f = context ? r[context] : r._;
    return f ? f(l) : '';
  }
  // Answers the listings cannot speak to, and what the results say about them
  const UNKNOWN = {
    'time:commute': 'commute', 'time:school': 'commute', 'convenience:work': 'commute', 'convenience:schools': 'commute',
    'time:errands': 'none', 'time:': 'commute', 'convenience:metro': 'none', 'convenience:essentials': 'none', 'convenience:': 'none',
    'privacy:quiet': 'none', 'greenery:trail': 'none', 'greenery:park': 'none', 'greenery:': 'none',
    'financial:emi': 'emi', 'financial:maintenance': 'none',
  };
  function gap(priority, context) { return UNKNOWN[`${priority}:${context || ''}`] || ''; }
  const sortsByPrice = (priority, context) => priority === 'financial' && (context === 'price' || context === 'emi' || !context);

  /* ---------- Suggestions ---------- */
  // profile: { priorities: [first, second?], context, budget, firm, refine: { kinds, bhk, zones, stages } }
  function suggest(listings, profile) {
    const p = profile || {}, pr = p.priorities || [], b = BUDGETS.find(x => x.id === p.budget);
    const rf = p.refine || {};
    const out = [];
    for (const l of listings || []) {
      const price = priceCr(l.price), reasons = [];
      let score = 0, above = false;
      // Budget: the listing's stated starting price against the range given
      if (b && b.hi != null && b.lo != null) {
        if (price == null) reasons.push('Price not listed yet');
        else if (price > b.hi * (p.firm ? 1 : 1 + STRETCH)) continue;
        else if (price > b.hi) { above = true; reasons.push(`Starts at ${l.price}, a little above your range`); }
        else if (price < b.lo) reasons.push(`Starts at ${l.price}, under your budget`);
        else reasons.push(`Starts at ${l.price}, within your range`);
      } else if (b && b.id === '5+') {
        if (price != null && price < b.lo) continue;
        reasons.push(price == null ? 'Price not listed yet' : `Starts at ${l.price}`);
      }
      // Refine my choices: hard limits the buyer chose
      if (rf.kinds && rf.kinds.length && !rf.kinds.includes(l.type)) continue;
      if (rf.bhk) { const m = maxBhk(l.cfg); if (!m || m < rf.bhk) continue; }
      if (rf.zones && rf.zones.length && !rf.zones.includes(l.mm)) continue;
      if (rf.stages && rf.stages.length && !rf.stages.includes(stageOf(l))) continue;
      // Priorities: the first counts twice as much as the second
      pr.forEach((id, i) => {
        const why = reasonFor(id, i === 0 ? p.context : '', l);
        if (why) { score += i === 0 ? 2 : 1; if (!reasons.includes(why)) reasons.push(why); }
      });
      if (rf.zones && rf.zones.length) reasons.push(`In ${l.mm}`);
      out.push({ l, score, price, above, reasons });
    }
    const byPrice = pr.some((id, i) => sortsByPrice(id, i === 0 ? p.context : ''));
    out.sort((x, y) =>
      (x.above - y.above) || (y.score - x.score) ||
      (byPrice ? ((x.price == null) - (y.price == null)) || ((x.price || 0) - (y.price || 0)) : 0));
    if (byPrice) out.forEach(o => { if (o.price != null && !o.reasons.some(r => /^Starts at/.test(r))) o.reasons.push(`Starts at ${o.l.price}`); });
    return out;
  }

  /* ---------- Indicative EMI, only from inputs the buyer gives in Refine ---------- */
  // principal in rupees, annual rate in percent, years
  function emi(principal, rate, years) {
    const n = Math.round(years * 12), r = rate / 1200;
    if (!(principal > 0) || !(n > 0) || !(rate >= 0)) return null;
    if (r === 0) return principal / n;
    return principal * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1);
  }

  /* ---------- Analytics: only these fields ever leave the browser ---------- */
  const EVENTS = ['life_profile_viewed', 'discovery_started', 'priority_completed', 'context_completed', 'budget_selected',
    'discovery_skipped', 'discovery_completed', 'results_viewed', 'property_opened', 'preferences_refined', 'enquiry_initiated'];
  const FIELDS = ['session_id', 'event', 'step', 'elapsed_ms', 'result_rank', 'results_count', 'client_version'];
  // Builds the row sent for one event. Anything else passed in (answers, budget, places) is dropped here.
  function eventRow(sessionId, event, extra) {
    if (!EVENTS.includes(event)) return null;
    const e = extra || {}, int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi ? v : undefined;
    const row = {
      session_id: sessionId, event,
      step: int(e.step, 1, 3), elapsed_ms: int(e.elapsed_ms, 0, 86400000),
      result_rank: int(e.result_rank, 1, 100), results_count: int(e.results_count, 0, 500),
      client_version: typeof e.client_version === 'string' ? e.client_version.slice(0, 20) : undefined,
    };
    Object.keys(row).forEach(k => row[k] === undefined && delete row[k]);
    return row;
  }

  const api = { PRIORITIES, CONTEXT, BUDGETS, STRETCH, SINGLE, PAIR, headline, priceCr, maxBhk, stageOf, reasonFor, gap, suggest, emi, EVENTS, FIELDS, eventRow };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BLDiscoveryCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
