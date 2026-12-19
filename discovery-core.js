/* Life Profile questions, advisor matching and analytics. */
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
  function stageOf(l) {
    const s = l.stage || '';
    if (s === 'ready_to_move' || (l.tags || []).includes('ready') || /ready to move/i.test(l.status || '')) return 'ready';
    if (s === 'pre_launch' || s === 'new_launch' || (l.tags || []).includes('launch') || /launch/i.test(l.status || '')) return 'launch';
    if (s === 'under_construction' || /under construction/i.test(l.status || '')) return 'uc';
    return '';
  }

  // One reviewed configuration per listing. A generic tag cannot answer a
  // specific follow-up, e.g. a park does not establish a private garden.
  function reasonFor(priority, context, l) {
    const tag = l.life?.tags?.[priority];
    if (typeof tag?.reason !== 'string') return '';
    if (context && !tag.answers?.includes(context)) return '';
    return tag.reason.trim();
  }
  function gap(priority, context) {
    if ((priority === 'time' && context !== 'errands') ||
        (priority === 'convenience' && ['work','schools'].includes(context))) return 'commute';
    return priority === 'financial' && context === 'emi' ? 'emi' : '';
  }
  function suggest(listings, profile = {}, today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' })) {
    const { priorities = [], context, budget, firm, refine = {} } = profile;
    const band = BUDGETS.find(x => x.id === budget);
    const out = [];
    for (const l of listings || []) {
      const life = l.life;
      if (!life?.unit || (l.listing_state && l.listing_state !== 'published')) continue;
      if (refine.kinds?.length && !refine.kinds.includes(l.type)) continue;
      if (refine.bhk && !(life.bhk >= refine.bhk)) continue;
      if (refine.zones?.length && !refine.zones.includes(l.mm)) continue;
      if (refine.stages?.length && !refine.stages.includes(stageOf(l))) continue;

      const reasons = [], missing = [];
      priorities.forEach((id, i) => {
        const answer = i === 0 && context;
        const reason = reasonFor(id, answer, l);
        const title = CONTEXT[id]?.options.find(([key]) => key === answer)?.[1]
          || PRIORITIES.find(p => p.id === id)?.label;
        if (reason) reasons.push(title + ' — ' + reason);
        else missing.push(title);
      });
      if (!reasons.length) continue;
      const primary = Boolean(reasonFor(priorities[0], context, l));
      const priced = Number.isSafeInteger(life.total) && life.total > 0 && life.until >= today;
      const price = priced ? life.total / 1e7 : null;
      const capped = band?.hi != null;
      const above = priced && capped && (price > band.hi || (budget === 'u1' && price === 1));
      if (above && (firm || life.total > Math.round(band.hi * 1e7 * (1 + STRETCH)))) continue;
      if (priced && budget === '5+' && price < 5) continue;
      const pending = !priced && band?.lo != null;
      const group = pending ? 'check' : above ? 'stretch' : missing.length ? 'partial' : 'full';
      reasons.push(priced
        ? 'Quote valid through ' + life.until
        : 'All-in cost needs confirmation');
      if (missing.length) reasons.push('Still to check — ' + missing.join(', '));
      out.push({ l, reasons, group, primary, price, above });
    }
    const order = ['full', 'partial', 'stretch', 'check'];
    return out.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group)
      || b.primary - a.primary || (context === 'price' ? (a.price ?? Infinity) - (b.price ?? Infinity) : 0));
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
    'discovery_skipped', 'discovery_completed', 'results_viewed', 'property_opened', 'preferences_refined', 'enquiry_initiated',
    // BL-005 + BL-006: the lifestyle stories and the time calculator. Never the calculator's numbers.
    'lifestyle_viewed', 'story_viewed', 'story_navigated', 'story_cta_selected', 'calculator_opened', 'calculator_adjusted',
    'calculator_completed', 'story_matches_viewed', 'sourcing_initiated'];
  // Events that only exist once the BL-005 database change is applied. Only these may carry a story.
  const STORY_EVENTS = EVENTS.slice(11);
  const STORIES = ['time', 'space', 'family', 'quiet', 'freedom'];
  const FIELDS = ['session_id', 'event', 'step', 'elapsed_ms', 'result_rank', 'results_count', 'client_version', 'story'];
  // Builds the row sent for one event. Anything else passed in (answers, budget, places) is dropped here.
  function eventRow(sessionId, event, extra) {
    if (!EVENTS.includes(event)) return null;
    const e = extra || {}, int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi ? v : undefined;
    const row = {
      session_id: sessionId, event,
      step: int(e.step, 1, 3), elapsed_ms: int(e.elapsed_ms, 0, 86400000),
      result_rank: int(e.result_rank, 1, 100), results_count: int(e.results_count, 0, 500),
      client_version: typeof e.client_version === 'string' ? e.client_version.slice(0, 20) : undefined,
      // Which of the five stories, by its fixed name. Older events never carry it, so they keep working before the change.
      story: STORY_EVENTS.includes(event) && STORIES.includes(e.story) ? e.story : undefined,
    };
    Object.keys(row).forEach(k => row[k] === undefined && delete row[k]);
    return row;
  }

  const api = { PRIORITIES, CONTEXT, BUDGETS, STRETCH, SINGLE, PAIR, headline, priceCr, maxBhk, stageOf, reasonFor, gap, suggest, emi, EVENTS, STORY_EVENTS, FIELDS, eventRow };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BLDiscoveryCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
