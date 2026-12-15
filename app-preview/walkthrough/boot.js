/* Demo build: no database. The listings take their database settings (EOI open on Basavanagudi Lane),
   then the site starts with a stand-in for the database that lives only in this page. */
(() => {
  const BL = window.BL;
  window.BLHooks = window.BLHooks || {};
  BL.listings = BL.listings.map(l => ({
    ...l, sample: true, live: true, enquiries: true,
    eoi: l.id === 'p07', eoiRoute: l.id === 'p07' ? 'Sample EOI (refundable)' : null,
  }));
  BL.source = 'demo';
  if (!location.hash) history.replaceState(null, '', '#/for');
  try { localStorage.setItem('bl-view-walkthrough', 'buyers'); } catch (e) { /* fine without it */ }
  const add = src => { const s = document.createElement('script'); s.src = src + '?v=4'; s.async = false; document.body.appendChild(s); };
  ['app.js', 'pages.js', 'demo-db.js', 'account.js', 'demo-tour.js'].forEach(add);
})();
