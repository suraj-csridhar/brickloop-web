/* Different lives. Different homes. (BL-005 + BL-006): the five stories, the time calculator and the
   hand-over to the Life Profile. Pure data and arithmetic, no page code, so it can be tested in Node.
   The stories are fictional scenarios written to be relatable. They are not customers and never shown as such. */
(function (root) {
  /* ---------- The five stories, word for word from the BL-005 brief ---------- */
  // art: the drawing in img/stories/. final: false marks interim drawings that still need commissioned artwork.
  const STORIES = [
    {
      id: 'time', label: 'Time', headline: 'Home before bedtime.',
      copy: ['They leave before their daughter wakes up.', 'Some evenings, they’re back after she’s asleep.', 'What if the journey home was a little shorter?'],
      cta: 'See what a shorter commute could give you', action: 'calculator', priorities: ['time'],
      art: 'img/stories/time.svg', final: false,
      alt: 'Evening at a Bengaluru home: the front door open to a lit hallway, a school bag and small shoes by the door.',
      brief: 'A father arriving home in the early evening. His young daughter running towards him. Warm domestic details, a schoolbag and an open doorway.',
    },
    {
      id: 'space', label: 'Space', headline: 'A room of her own.',
      copy: ['The dining table became an office.', 'The living room became a playroom.', 'Now, their daughter wants a little space she can call hers.'],
      cta: 'Explore homes with more space', action: 'match', priorities: ['space'],
      art: 'img/stories/space.svg', final: false,
      alt: 'A sunlit child’s bedroom with a study desk under a tall window and a bookshelf being arranged.',
      brief: 'A young girl arranging books beside a bedroom window, with a study desk, a small bookshelf and natural light.',
    },
    {
      id: 'family', label: 'Family', headline: 'Closer to the people who matter.',
      copy: ['His parents are moving in.', 'They’re looking for a home where everyday errands, doctor visits and family dinners feel a little easier.'],
      cta: 'Explore homes with everyday convenience', action: 'match', priorities: ['convenience'],
      art: 'img/stories/family.svg', final: false,
      alt: 'A shaded verandah at dusk with a cane armchair, a walking stick, steel tumblers on a low table and a child’s ball.',
      brief: 'Three generations sharing an evening on a shaded verandah, with subtle Bengaluru residential architecture.',
    },
    {
      id: 'quiet', label: 'Quiet', headline: 'A little less noise.',
      copy: ['She loves Bengaluru.', 'She’d just like to hear the birds in the morning before she hears the traffic.'],
      cta: 'Explore quieter, greener homes', action: 'match', priorities: ['privacy', 'greenery'],
      art: 'img/stories/quiet.svg', final: false,
      alt: 'Morning on a quiet balcony: filter coffee on the ledge, rain trees filling the view and birds against the sun.',
      brief: 'A woman enjoying morning coffee on a quiet balcony surrounded by mature trees and distant architecture.',
    },
    {
      id: 'freedom', label: 'Freedom', headline: 'A home without putting life on hold.',
      copy: ['They want their own home.', 'They also want holidays, weekends away and the freedom to change their plans.'],
      cta: 'Explore homes within your comfort zone', action: 'match', priorities: ['financial'],
      art: 'img/stories/freedom.svg', final: false,
      alt: 'A dining table with a folded road map, two cups of coffee, car keys, and packed bags waiting beside it.',
      brief: 'A young couple planning a road trip at a dining table, with a folded map, coffee cups and travel bags.',
    },
  ];
  const STORY_IDS = STORIES.map(s => s.id);
  const byId = id => STORIES.find(s => s.id === id) || null;
  const words = s => s.copy.join(' ').split(/\s+/).filter(Boolean).length;

  /* ---------- Time calculator (BL-006) ---------- */
  // Commutes are round trips in minutes. The defaults are illustrative assumptions, not checked travel times.
  const FIELDS = {
    current: { label: 'Current daily commute', unit: 'minutes', min: 0, max: 360, step: 1, def: 120 },
    potential: { label: 'Potential daily commute', unit: 'minutes', min: 0, max: 360, step: 1, def: 60 },
    days: { label: 'Days travelling to work each week', unit: 'days', min: 0, max: 7, step: 1, def: 5 },
    weeks: { label: 'Working weeks per year', unit: 'weeks', min: 1, max: 52, step: 1, def: 48 },
  };
  const defaults = () => Object.fromEntries(Object.entries(FIELDS).map(([k, f]) => [k, f.def]));

  // Reads what was typed or dragged. Returns { value } or { error } in plain words; never guesses a number.
  function read(key, raw) {
    const F = FIELDS[key];
    if (!F) return { error: 'Unknown setting.' };
    const s = typeof raw === 'number' ? String(raw) : String(raw == null ? '' : raw).trim();
    if (s === '') return { error: `Enter a number of ${F.unit}.` };
    if (!/^-?\d+(\.\d+)?$/.test(s)) return { error: `Use digits only, for example ${F.def}.` };
    const n = Number(s);
    if (!Number.isFinite(n)) return { error: `Use digits only, for example ${F.def}.` };
    if (n < F.min) return { error: F.min === 0 ? 'This can’t be less than zero.' : `Use at least ${F.min} ${F.unit}.` };
    if (n > F.max) return { error: `Use ${F.max} ${F.unit} or fewer.` };
    return { value: Math.round(n) };
  }

  // The brief's formula, in whole minutes until the last step.
  function calc(v) {
    const daily = v.current - v.potential;               // minutes a working day; negative means more time
    const weekly = daily * v.days;                        // minutes a week
    const annual = weekly * v.weeks;                      // minutes a year
    const hours = annual / 60;
    return { daily, weekly, annual, hours, direction: daily > 0 && v.days > 0 ? 'saved' : daily < 0 && v.days > 0 ? 'more' : 'same' };
  }

  const num = n => (Math.round(n * 10) / 10).toLocaleString('en-IN', { maximumFractionDigits: 1 });
  // 60 → "an hour", 90 → "1 hour 30 minutes", 30 → "30 minutes"
  function duration(min) {
    const m = Math.abs(Math.round(min)), h = Math.floor(m / 60), r = m % 60;
    if (m === 60) return 'an hour';
    if (!h) return `${m} minute${m === 1 ? '' : 's'}`;
    const hs = `${h} hour${h === 1 ? '' : 's'}`;
    return r ? `${hs} ${r} minute${r === 1 ? '' : 's'}` : hs;
  }
  const hoursText = h => Math.abs(h) < 1 ? duration(h * 60) : `${num(Math.abs(h))} hour${Math.abs(h) === 1 ? '' : 's'}`;
  const moreHours = h => Math.abs(h) < 1 ? duration(h * 60).replace(" minute", " more minute") : `${num(Math.abs(h))} more hour${Math.abs(h) === 1 ? '' : 's'}`;

  // Everyday moments for a daily saving. Each is a single ordinary day, never a holiday built from scraps of time.
  const MOMENTS = [
    { min: 60, text: 'An extra hour with your family.' },
    { min: 45, text: 'Breakfast together before school.' },
    { min: 30, text: 'Time for an evening walk.' },
    { min: 20, text: 'Time to pick up something you once enjoyed.' },
  ];

  // Everything the result panel says, from validated values.
  function describe(v) {
    const r = calc(v);
    const basis = `${Math.abs(r.daily)} minutes a day × ${v.days} day${v.days === 1 ? '' : 's'} a week × ${v.weeks} weeks a year ÷ 60.`;
    if (r.direction === 'saved') return {
      ...r, big: hoursText(r.hours), small: 'back in your year.',
      line: `That’s ${duration(r.daily)} back on every commuting day.`,
      weekly: `${hoursText(r.weekly / 60)} a week.`,
      announce: `${hoursText(r.hours)} back in your year. That’s ${duration(r.daily)} back on every commuting day.`,
      moments: MOMENTS.filter(m => r.daily >= m.min).map(m => m.text).slice(0, 3), basis,
    };
    if (r.direction === 'more') return {
      ...r, big: moreHours(r.hours), small: 'on the road each year.',
      line: `This move could mean ${moreHours(r.hours)} on the road each year. That’s ${duration(r.daily)} more on every commuting day.`,
      weekly: `${moreHours(r.weekly / 60)} a week.`,
      announce: `This move could mean ${moreHours(r.hours)} on the road each year.`,
      moments: [], basis,
    };
    return {
      ...r, big: 'No change', small: 'in your time on the road.',
      line: v.days === 0 ? 'With no days travelling to work, the commute makes no difference to your year.' : 'Both commutes take the same time, so this move would not change your time on the road.',
      weekly: '', announce: 'No change in your time on the road.', moments: [], basis: '',
    };
  }

  /* ---------- Hand-over to the Life Profile (BL-003 / BL-004) ---------- */
  // Works out what a story's call to action does to the buyer's saved Life Profile. Never changes the budget,
  // the firm limit or refinements. Returns { kind, next } where kind is:
  //   'fresh'    no profile yet: browse with the story's priorities straight away
  //   'same'     the profile already leads with this story's priorities: nothing to change
  //   'conflict' the profile leads with something else: the buyer chooses (use the story's, or keep theirs)
  function handoff(state, storyId, opts = {}) {
    const s = byId(storyId);
    const S = state || {};
    if (!s) return { kind: 'none', next: S };
    const has = Array.isArray(S.priorities) && S.priorities.length > 0;
    const context = opts.context || '';
    const story = { fromStory: s.id };
    const want = s.priorities.slice(0, 2);
    if (!has) return { kind: 'fresh', next: { ...S, ...story, priorities: want, context, step: 'results' } };
    const lead = S.priorities[0];
    const covers = want.length === 2 ? want.every(p => S.priorities.includes(p)) : lead === want[0];
    const ctxOk = !context || (lead === want[0] && S.context === context);
    if (covers && ctxOk) return { kind: 'same', next: { ...S, ...story, step: 'results' } };
    return { kind: 'conflict', next: { ...S, ...story, step: 'results' }, use: useStory(S, s, context) };
  }
  // The buyer chose the story's priorities. One-priority stories lead and keep the buyer's first pick second.
  // The follow-up answer belongs to the first priority, so it stays only if that priority still leads.
  function useStory(S, s, context = '') {
    const want = s.priorities.slice(0, 2);
    let pri = want.length === 2 ? want : [want[0], ...S.priorities.filter(p => p !== want[0])].slice(0, 2);
    const keepCtx = context || (pri[0] === S.priorities[0] ? S.context : '');
    return { ...S, fromStory: s.id, priorities: pri, context: keepCtx, step: 'results' };
  }

  /* ---------- One story inside the Life Profile (homepage, 23 Dec) ---------- */
  // The Life Profile shows the story that fits the buyer's first priority, with its tool where one exists.
  // More time: "Home before bedtime." and the time calculator. More space: "A room of her own." (no space comparison
  // tool exists yet, so none is shown). Privacy and greenery share "A little less noise."
  const FOR_PRIORITY = { time: 'time', space: 'space', convenience: 'family', privacy: 'quiet', greenery: 'quiet', financial: 'freedom' };
  const TOOL = { time: 'calculator' };
  const forPriority = id => byId(FOR_PRIORITY[id]);
  const toolFor = storyId => TOOL[storyId] || null;

  const api = { STORIES, STORY_IDS, byId, words, forPriority, toolFor, FOR_PRIORITY, FIELDS, defaults, read, calc, describe, duration, MOMENTS, handoff, useStory };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BLStoriesCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
