/* Possession, one way everywhere (1 Jan 2027, defect resolution BL-02, BL-03, BL-12).
   A listing's possession is a status (Ready to move, Expected possession, Not yet confirmed, Not applicable), a date kept as
   the last day of the stated period (31 Jul 2032 for July 2032; 31 Dec 2030 for Q4 2030 or 2030), its precision (day,
   month, quarter or year), whether the date is K-RERA's registered one, and optional phase timelines.
   Ready to move comes only from a confirmed status, never from text and never because a date has passed.
   Older databases without the structured fields are read from the free text with the same strict rules as the database's
   private.parse_possession: anything unclear is Not yet confirmed. Used by app.js, collections.js, pages.js and account.js. */
(() => {
  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const STATUS = { ready_to_move: 'Ready to move', expected: 'Expected possession', not_confirmed: 'Not yet confirmed', not_applicable: 'Not applicable' };
  const PREC = ['day', 'month', 'quarter', 'year'];
  const pad = n => String(n).padStart(2, '0');
  const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();   // m is 1-12
  const endOf = (y, m) => iso(y, m, lastDay(y, m));
  const validDay = (y, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= lastDay(y, m);
  const parts = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? [+m[1], +m[2], +m[3]] : null; };

  // Read the old free text. Returns { status, date, precision, phases, review } with the database's rules.
  function parse(text, stage) {
    const t = String(text || '').trim(), s = t.toLowerCase();
    if (stage === 'ready_to_move') return { status: 'ready_to_move', date: null, precision: null, phases: [], review: s && !/ready|occupancy/.test(s) ? 'stage and text disagree' : null };
    if (!s) return { status: 'not_confirmed', date: null, precision: null, phases: [], review: null };
    const ds = [], dm = [], dq = [];
    for (const m of s.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/g)) { const [d, mo, y] = [+m[1], +m[2], +m[3]]; if (validDay(y, mo, d)) ds.push(iso(y, mo, d)); }
    for (const m of s.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(\d{4})\b/g)) dm.push(endOf(+m[2], MON.indexOf(m[1]) + 1));
    for (const m of s.matchAll(/\bq([1-4])[\s-]*(\d{4})\b/g)) dq.push(endOf(+m[2], +m[1] * 3));
    for (const m of s.matchAll(/\b(\d{4})[\s-]*q([1-4])\b/g)) dq.push(endOf(+m[1], +m[2] * 3));
    const lab = (/^\s*(phase[^:]{0,60}):/i.exec(t) || [])[1];
    const all = new Set([...ds, ...dm, ...dq]);
    const sameMonth = ds.length === 1 && !dq.length && dm.every(x => x.slice(0, 7) === ds[0].slice(0, 7));
    const none = review => ({ status: null, date: null, precision: null, phases: [], review });
    if (/\bto\b|–|—|\bby phase|\bphases\b|;/.test(s) || (all.size > 1 && !sameMonth)) return none('several dates');
    const one = (date, precision) => ({ status: 'expected', date, precision, review: lab ? 'phase only' : null,
      phases: lab ? [{ label: lab.trim(), date, precision }] : [] });
    if (ds.length === 1) return one(ds[0], 'day');
    if (dm.length === 1) return one(dm[0], 'month');
    if (dq.length === 1) return one(dq[0], 'quarter');
    const y = /^(possession\s*(in|by)?\s*)?(20\d\d)$/.exec(s);
    if (y) return one(iso(+y[3], 12, 31), 'year');
    return none('unreadable');
  }

  // The possession of a listing (l, as the site maps it): the structured fields when the database has them,
  // otherwise the old text read strictly.
  function of(l) {
    if (l.possStatus !== undefined && l.possStatus !== null) {
      const phases = Array.isArray(l.possPhases) ? l.possPhases.filter(p => p && typeof p === 'object') : [];
      return { status: l.possStatus, date: l.possDate || null, precision: l.possPrec || null, registered: l.possReg === true, phases };
    }
    const p = parse(l.poss, l.stage);
    return { ...p, status: p.status || 'not_confirmed', registered: false };
  }

  // Labels. card: "Jul 2032" (short); overview: "July 2032"; exact: "31 July 2032".
  function when(p, style = 'overview') {
    const d = parts(p && p.date); if (!d) return '';
    const [y, m, day] = d;
    if (p.precision === 'year') return String(y);
    if (p.precision === 'quarter') return `Q${Math.ceil(m / 3)} ${y}`;
    if (style === 'card') return `${SHORT[m - 1]} ${y}`;
    if (style === 'exact' && p.precision === 'day') return `${day} ${LONG[m - 1]} ${y}`;
    return `${LONG[m - 1]} ${y}`;
  }
  const card = p => p.status === 'ready_to_move' ? 'Ready to move' : p.status === 'expected' ? when(p, 'card') : '';
  // Project overview: [label, value], e.g. ['Expected possession', 'July 2032'] or ['Possession', 'Ready to move'].
  const overview = p => p.status === 'expected' ? ['Expected possession', when(p, 'overview')] : ['Possession', STATUS[p.status] || STATUS.not_confirmed];
  // Detailed project information: the exact date, called registered only when the K-RERA date is verified.
  const detail = p => p.status === 'expected' && p.precision === 'day' ? [p.registered ? 'Registered possession date' : 'Expected possession date', when(p, 'exact')] : null;
  const phaseLines = p => (p.phases || []).map(x => ({ label: String(x.label || '').trim(), when: when({ date: x.date, precision: x.precision || 'month' }, x.precision === 'day' ? 'exact' : 'overview') })).filter(x => x.label && x.when);

  // Sort: Ready to move first, then dated homes by date (the more exact first on the same day), unknown last.
  function key(p) {
    const rank = p.status === 'ready_to_move' ? 0 : p.status === 'expected' && p.date ? 1 : 2;
    return [rank, rank === 1 ? p.date : '', rank === 1 ? PREC.indexOf(p.precision) : 0];
  }
  const compare = (a, b) => { const x = key(a), y = key(b); return x[0] - y[0] || (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0) || x[2] - y[2]; };
  const ready = p => p.status === 'ready_to_move';
  // Years from today to the stated date (for the homepage filter); null when there is no date.
  const yearsAway = (p, now = new Date()) => { const d = parts(p.date); return d ? (Date.UTC(d[0], d[1] - 1, d[2]) - now.getTime()) / (365.25 * 864e5) : null; };
  const overdue = (p, now = new Date()) => p.status === 'expected' && yearsAway(p, now) !== null && yearsAway(p, now) < 0;

  window.BLPoss = { parse, of, when, card, overview, detail, phaseLines, compare, key, ready, yearsAway, overdue, STATUS, endOf };
})();
