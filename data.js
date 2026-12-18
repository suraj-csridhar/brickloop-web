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
    { id: 'p01', name: 'Raintree Court', dev: 'Sample Developer One', loc: 'Hebbal', mm: 'North Bengaluru', type: 'apartment', cfg: '2, 3 and 4 BHK', price: '₹1.6 Cr', status: 'Under construction', poss: 'Possession Dec 2028', tags: ['launch'], scene: 'apartment', size: 'xl' },
    { id: 'p02', name: 'Cubbon Row', dev: 'Sample Developer Two', loc: 'Sarjapur Road', mm: 'East Bengaluru', type: 'rowvilla', cfg: '4 BHK row villas', price: '₹3.1 Cr', status: 'Ready to move', poss: 'Occupancy certificate received', tags: ['ready'], scene: 'rowvilla', size: 'm' },
    { id: 'p03', name: 'Lalbagh Terraces', dev: 'Sample Developer Three', loc: 'Kanakapura Road', mm: 'South Bengaluru', type: 'villament', cfg: '3 and 4 BHK duplexes', price: '₹2.2 Cr', status: 'Under construction', poss: 'Possession Jun 2028', tags: [], scene: 'villament', size: 'l' },
    { id: 'p04', name: 'Gulmohar Plots', dev: 'Sample Developer Four', loc: 'Devanahalli', mm: 'North Bengaluru', type: 'plot', cfg: '1,200 to 2,400 sq ft plots', price: '₹68 L', status: 'Plots registered on purchase', poss: '', tags: ['launch'], scene: 'plot', size: 'm' },
    { id: 'p05', name: 'Honge House', dev: 'Sample Developer Five', loc: 'Whitefield', mm: 'East Bengaluru', type: 'villa', cfg: '4 and 5 BHK villas', price: '₹5.4 Cr', status: 'Under construction', poss: 'Possession Mar 2028', tags: [], scene: 'villa', size: 'l' },
    { id: 'p06', name: 'Tabebuia Heights', dev: 'Sample Developer Six', loc: 'Yelahanka', mm: 'North Bengaluru', type: 'apartment', cfg: '2 and 3 BHK', price: '₹98 L', status: 'Ready to move', poss: 'Occupancy certificate received', tags: ['ready'], scene: 'ready', size: 'm' },
    { id: 'p07', name: 'Basavanagudi Lane', dev: 'Sample Developer Seven', loc: 'Banashankari', mm: 'South Bengaluru', type: 'apartment', cfg: '3 BHK', price: '₹2.4 Cr', status: 'New launch', poss: 'Possession Dec 2029', tags: ['launch'], scene: 'launch', size: 'l' },
    { id: 'p08', name: 'Peepal Square', dev: 'Sample Developer Eight', loc: 'Rajajinagar', mm: 'West Bengaluru', type: 'apartment', cfg: '3 and 4 BHK', price: '₹2.9 Cr', status: 'Under construction', poss: 'Possession Sep 2027', tags: [], scene: 'apartment', size: 'm' },
  ],
  collections: [
    { n: 'Collection 01', t: 'Homes under the canopy', d: 'Addresses where mature tree cover is part of the daily walk.' },
    { n: 'Collection 02', t: 'Ready before school starts', d: 'Homes with an occupancy certificate in hand.' },
    { n: 'Collection 03', t: 'Room to build', d: 'Approved plots for people who would rather design than choose.' },
  ],
  priceBands: ['Under ₹1 Cr', '₹1 to 2 Cr', '₹2 to 4 Cr', 'Above ₹4 Cr'],
};
