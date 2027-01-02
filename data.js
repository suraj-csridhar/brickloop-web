/* Illustrative sample inventory for the concept prototypes only.
   Every project, developer, price and date below is invented. None is a real or listed project. */
window.BL = {
  // note: the editorial line under each kind of home on the homepage (BL-002)
  categories: [
    { id: 'apartment', name: 'Apartments', note: 'A little closer to the life of the city.', scene: 'apartment' },
    { id: 'villa', name: 'Villas', note: 'A front door, a garden and a little more privacy.', scene: 'villa' },
    { id: 'rowvilla', name: 'Row villas', note: 'A home of your own. A neighbourhood to belong to.', scene: 'rowvilla' },
    { id: 'villament', name: 'Villaments', note: 'Room to spread out, with a community close by.', scene: 'villament' },
    { id: 'plot', name: 'Plotted developments', note: 'A place to build life on your own terms.', scene: 'plot' },
    { id: 'launch', name: 'New launches', note: 'An opportunity to plan your next chapter early.', scene: 'launch' },
    { id: 'ready', name: 'Ready to move', note: 'See the home. Walk through it. Imagine tomorrow.', scene: 'ready' },
  ],
  markets: ['North Bengaluru', 'East Bengaluru', 'South Bengaluru', 'West Bengaluru', 'Central Bengaluru'],
  listings: [
    { id: 'p01', name: 'Raintree Court', dev: 'Sample Developer One', loc: 'Hebbal', mm: 'North Bengaluru', type: 'apartment', cfg: '2, 3 and 4 BHK', price: '₹1.6 Cr', status: 'Under construction', poss: 'Possession Dec 2028', tags: ['launch'], scene: 'apartment', size: 'xl', coll: 'long_view' },
    { id: 'p02', name: 'Cubbon Row', dev: 'Sample Developer Two', loc: 'Sarjapur Road', mm: 'East Bengaluru', type: 'rowvilla', cfg: '4 BHK row villas', price: '₹3.1 Cr', status: 'Ready to move', poss: 'Occupancy certificate received', stage: 'ready_to_move', tags: ['ready'], scene: 'rowvilla', size: 'm', coll: 'world_of_your_own' },
    { id: 'p03', name: 'Lalbagh Terraces', dev: 'Sample Developer Three', loc: 'Kanakapura Road', mm: 'South Bengaluru', type: 'villament', cfg: '3 and 4 BHK duplexes', price: '₹2.2 Cr', status: 'Under construction', poss: 'Possession Jun 2028', tags: [], scene: 'villament', size: 'l', coll: 'room_to_grow' },
    { id: 'p04', name: 'Gulmohar Plots', dev: 'Sample Developer Four', loc: 'Devanahalli', mm: 'North Bengaluru', type: 'plot', cfg: '1,200 to 2,400 sq ft plots', price: '₹68 L', status: 'Plots registered on purchase', poss: '', tags: ['launch'], scene: 'plot', size: 'm', coll: 'first_look', launch: 'eoi' },
    { id: 'p05', name: 'Honge House', dev: 'Sample Developer Five', loc: 'Whitefield', mm: 'East Bengaluru', type: 'villa', cfg: '4 and 5 BHK villas', price: '₹5.4 Cr', status: 'Under construction', poss: 'Possession Mar 2028', tags: [], scene: 'villa', size: 'l', coll: 'world_of_your_own' },
    { id: 'p06', name: 'Tabebuia Heights', dev: 'Sample Developer Six', loc: 'Yelahanka', mm: 'North Bengaluru', type: 'apartment', cfg: '2 and 3 BHK', price: '₹98 L', status: 'Ready to move', poss: 'Occupancy certificate received', stage: 'ready_to_move', tags: ['ready'], scene: 'ready', size: 'm', coll: 'first_address' },
    { id: 'p07', name: 'Basavanagudi Lane', dev: 'Sample Developer Seven', loc: 'Banashankari', mm: 'South Bengaluru', type: 'apartment', cfg: '3 BHK', price: '₹2.4 Cr', status: 'New launch', poss: 'Possession Dec 2029', tags: ['launch'], scene: 'launch', size: 'l', coll: 'first_look', launch: 'newly_launched' },
    { id: 'p08', name: 'Peepal Square', dev: 'Sample Developer Eight', loc: 'Rajajinagar', mm: 'West Bengaluru', type: 'apartment', cfg: '3 and 4 BHK', price: '₹2.9 Cr', status: 'Under construction', poss: 'Possession Sep 2027', tags: [], scene: 'apartment', size: 'm', coll: 'closer_to_life' },
  ],
  // 1 Jan 2027: the seven homepage collections, as seeded in the database (20270101130000_homepage_collections.sql).
  // boot.js replaces this with the database's copy, which a Super Admin edits; this copy is used if that request fails.
  // 2 Jan 2027: customer-facing descriptions in Suraj's words (six collections). Beyond the City keeps its own line; he gave none.
  homeCollections: [
    { key: 'first_look', name: 'First Look', write: 'Explore upcoming projects, expressions of interest (EOIs) and newly launched homes.', accent: 'Newly Arrived. Carefully Considered.', order: 0, visible: true },
    { key: 'first_address', name: 'The First Address', write: 'Buying your first home? Explore homes between ₹60 lakh and ₹2 crore.', accent: '', order: 1, visible: true },
    { key: 'closer_to_life', name: 'Closer to Life', write: 'Homes closer to workplaces, schools, hospitals and everyday conveniences.', accent: '', order: 2, visible: true },
    { key: 'room_to_grow', name: 'Room to Grow', write: 'Larger homes for growing families, with extra bedrooms, open spaces and family-friendly amenities.', accent: '', order: 3, visible: true },
    { key: 'world_of_your_own', name: 'A World of Your Own', write: 'Independent villas, row houses, villaments, residential plots and farmhouses offering greater privacy.', accent: '', order: 4, visible: true },
    { key: 'beyond_the_city', name: 'Beyond the City', write: 'Somewhere to slow down. Something to make your own.', accent: '', order: 5, visible: true },
    { key: 'long_view', name: 'The Long View', write: 'Apartments, villas and plots selected for their long-term investment and appreciation potential.', accent: '', order: 6, visible: true },
  ],
  collections: [
    { n: 'Collection 01', t: 'Homes under the canopy', d: 'Addresses where mature tree cover is part of the daily walk.' },
    { n: 'Collection 02', t: 'Ready before school starts', d: 'Homes with an occupancy certificate in hand.' },
    { n: 'Collection 03', t: 'Room to build', d: 'Approved plots for people who would rather design than choose.' },
  ],
  priceBands: ['Under ₹1 Cr', '₹1 to 2 Cr', '₹2 to 4 Cr', 'Above ₹4 Cr'],
};

// Fictional examples for the preview only. Never attach by ID to real projects.
(() => {
  const tag = (reason, ...answers) => ({ reason, answers });
  const sample = (unit, bhk, total, tags) => ({ unit, bhk, total, until: total ? '2027-12-31' : null, tags });
  const examples = {
    p01: sample('3 BHK', 3, 19200000, {
      space: tag('The study has a door, so calls can carry on after the children come home.', 'office'),
      time: tag('The office shuttle to Manyata stops at the gate. Check your shift timings.', 'commute') }),
    p02: sample('4 BHK row villa', 4, 35600000, {
      privacy: tag('Each home has its own street entrance.', 'independent'),
      greenery: tag('The kitchen opens onto a private garden.', 'garden') }),
    p03: sample('3 BHK duplex', 3, 25200000, {
      greenery: tag('A walking loop runs through the landscaped courtyard.', 'trail'),
      space: tag('The living room opens onto a private terrace.', 'outdoors') }),
    p04: sample('1,200 sq ft plot', null, 7800000, {
      financial: tag('This quote covers the plot alone. Building the house costs extra.', 'price') }),
    p05: sample('4 BHK villa', 4, 62500000, {
      privacy: tag('The bedrooms face an internal garden away from the main road. Check noise on a visit.', 'quiet'),
      greenery: tag('A private garden runs along the rear of the villa.', 'garden') }),
    p06: sample('2 BHK', 2, 11200000, {
      time: tag('A school bus picks up inside the compound. Confirm your school’s route.', 'school'),
      convenience: tag('A grocer and pharmacy operate next to the entrance.', 'essentials') }),
    p07: sample('3 BHK', 3, null, {
      greenery: tag('A public park is across the road from the pedestrian gate.', 'park'),
      privacy: tag('Only two apartments share a landing.', 'neighbours') }),
    p08: sample('3 BHK', 3, 33000000, {
      convenience: tag('The pedestrian gate faces the operating metro station entrance.', 'metro'),
      space: tag('The third bedroom is separate from the living room.', 'bedroom') })
  };
  for (const l of window.BL.listings) { l.sample = true; l.life = examples[l.id]; }
})();

/* Section 6 of the 24 Dec review: the one fictional Decision Note. The homepage preview (opinion.js) and the full note at
   #/decision-note (assess.js) both draw from this, so the two never drift apart. The homes and figures are invented:
   they are labelled fictional wherever they show and are never copied into a buyer's second-opinion request.
   Replace with an approved, consented case only when one exists; never with private client notes. */
window.BL.decisionExample = {
  label: 'Decision Note · Fictional example',
  recommendation: 'Visit the smaller home first.',
  brief: 'The family wanted a study, a school run under 30 minutes and a total price within ₹1.80 Cr.',
  homes: [
    { name: 'Home A', price: '₹1.74 Cr', note: 'A desk fits in the smaller bedroom. The school run took 22 minutes. Parking is included.' },
    { name: 'Home B', price: '₹1.79 Cr quoted', note: 'A separate study, but the school run took 39 minutes. Parking is still unpriced.' },
  ],
  changeQ: 'What could change our view?',
  change: 'A school bus that brings the journey under 30 minutes and a written total for Home B within budget.',
  // Only in the full note
  tradeoff: 'Home A gives up a separate study. Home B misses the school-run limit and may go over the budget.',
  scope: 'This recommends which home to visit first. It does not clear either home for payment.',
  beforePaying: 'Repeat the school run on a term-time weekday. Get a complete written quote for the unit and a written legal review. Pay nothing until both are in hand.',
};
