/* Loads published listings before starting the site. Bundled listings are
   only displayed when the deployment explicitly enables preview mode. */
(() => {
  const C = window.BL_CONFIG || {}, BL = window.BL;
  window.BLHooks = window.BLHooks || {};
  const TYPES = ['apartment', 'villa', 'rowvilla', 'villament', 'plot'];
  const cols = 'id,name,developer,locality,micro_market,home_type,configuration,price_label,construction_status,possession,is_sample,eoi_open,eoi_route,accepts_enquiries,rera_number,checked_on,created_at,listing_media(kind,path,thumb_path,caption,position,width,height,bytes,file_name)';

  const fromDb = (r, old) => {
    const type = TYPES.includes(r.home_type) ? r.home_type : 'apartment';
    const st = r.construction_status || '';
    const tags = old ? old.tags : [/launch/i.test(st) ? 'launch' : '', /ready/i.test(st) ? 'ready' : ''].filter(Boolean);
    return {
      ...(old || {}),
      id: r.id, name: r.name, dev: r.developer, loc: r.locality, mm: r.micro_market, type,
      cfg: r.configuration || '', price: r.price_label || 'Price on request', status: st || 'Status to be confirmed',
      poss: r.possession || '', tags,
      scene: old ? old.scene : type === 'apartment' ? (tags[0] || 'apartment') : type,
      size: old ? old.size : 'm',
      sample: r.is_sample, eoi: r.eoi_open, eoiRoute: r.eoi_route, enquiries: r.accepts_enquiries,
      rera: r.rera_number, checked: r.checked_on, live: true, media: r.listing_media || [],
    };
  };

  async function listings() {
    if (C.previewOnly === true) { BL.source = 'preview'; return; }
    const samples = BL.listings;
    BL.listings = [];
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 2500);
    try {
      // The public key goes in the address, so the browser makes a plain request with no preflight.
      const res = await fetch(`${C.url}/rest/v1/projects?select=${cols}&listing_state=eq.published&order=created_at.asc&apikey=${encodeURIComponent(C.key)}`,
        { signal: ctl.signal, cache: 'no-store' });
      if (!res.ok) throw new Error(res.status);
      const rows = await res.json(), known = new Map(samples.map(l => [l.id, l]));
      const kept = samples.filter(l => rows.some(r => r.id === l.id)).map(l => fromDb(rows.find(r => r.id === l.id), l));
      const added = rows.filter(r => !known.has(r.id)).map(r => fromDb(r));
      BL.listings = [...kept, ...added];
      BL.source = 'live';
    } catch (e) {
      BL.source = 'unavailable';
    } finally { clearTimeout(timer); }
  }

  // Scripts appended with async=false run in order, while downloading side by side.
  // The later scripts carry the same version tag as this one, so a new release is never mixed with an old one.
  const ver = (document.currentScript && new URL(document.currentScript.src).search) || '';
  const add = src => { const s = document.createElement('script'); s.src = src + ver; s.async = false; document.body.appendChild(s); };
  // The site's own scripts download while the listings load, so nothing waits twice.
  const FIRST = ['lead.js', 'app.js', 'pages.js', 'v5.js'], LATER = ['vendor/supabase-2.120.0.js', 'account.js'];
  FIRST.forEach(src => { const l = document.createElement('link'); l.rel = 'preload'; l.as = 'script'; l.href = src + ver; document.head.appendChild(l); });
  // Accounts (about 240 KB) load once the page is showing, unless this visit needs them straight away:
  // an account page or the return from a sign-in link. A property page gets Save and interest forms when they arrive.
  const h = location.hash, now = /^#\/(account|console|brief|for|work-with-us)/.test(h) || /access_token|error_code|error=/.test(h);
  const later = () => LATER.forEach(add);
  listings().then(() => {
    if (window.BLLoad) window.BLLoad.done('data');
    const tag = document.getElementById('blSource'); // only in the test copy
    if (tag) tag.textContent = { live: ' Listings: from the database.', preview: ' Listings: bundled samples.', unavailable: ' Listings: temporarily unavailable.' }[BL.source];
    return 0;
  }).then(() => {
    FIRST.forEach(add);
    if (now) return later();
    const idle = window.requestIdleCallback || (f => setTimeout(f, 1200));
    const go = () => idle(later, { timeout: 2500 });
    document.readyState === 'complete' ? go() : addEventListener('load', go, { once: true });
  });
})();
