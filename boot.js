/* Loads published listings before starting the site.
   Featured listings come first, in the position a Super Admin gave them; the rest follow, oldest first (BL-019).
   Real listings win: once any real listing is published, samples are left out.
   Until then the published samples show, each one labelled Sample.
   BL_CONFIG.previewOnly shows the bundled samples without asking the database. */
(() => {
  const C = window.BL_CONFIG || {}, BL = window.BL;
  window.BLHooks = window.BLHooks || {};
  // Phone test of the homepage: ?browse=shortcuts puts four shortcuts in place of the card carousel
  if (/[?&]browse=shortcuts(&|$)/.test(location.search)) document.documentElement.classList.add('bshort');
  const TYPES = ['apartment', 'villa', 'rowvilla', 'villament', 'plot', 'farm'];
  const cols = 'id,name,developer,locality,micro_market,home_type,configuration,price_label,price_from_inr,construction_status,sales_stage,possession,is_sample,eoi_open,eoi_route,accepts_enquiries,rera_number,checked_on,suits,carpet_sqft_min,carpet_sqft_max,sources,created_at,listing_media(kind,path,thumb_path,caption,position,width,height,bytes,file_name)';

  const text = x => typeof x === 'string' && x.trim() ? x.trim() : '';
  const list = x => Array.isArray(x) ? x.filter(t => typeof t === 'string' && t.trim()).map(t => t.trim()) : [];
  // Only the keys the database allows, each a short text or a list of short texts (30 Dec 2026).
  const DEVT_TEXT = ['extent', 'towers', 'floors', 'total_homes', 'density', 'open_space'], DEVT_LIST = ['connectivity', 'work_hubs', 'social'];
  const devt = d => {
    const o = d && typeof d === 'object' && !Array.isArray(d) ? d : {}, out = {};
    DEVT_TEXT.forEach(k => { if (text(o[k])) out[k] = text(o[k]); });
    DEVT_LIST.forEach(k => { const xs = list(o[k]); if (xs.length) out[k] = xs; });
    return out;
  };
  const fromDb = (r, old) => {
    const type = TYPES.includes(r.home_type) ? r.home_type : 'apartment';
    const st = r.construction_status || '';
    const STAGE_TAG = { pre_launch: 'launch', new_launch: 'launch', under_construction: 'uc', ready_to_move: 'ready' };
    const tags = old ? old.tags : STAGE_TAG[r.sales_stage] ? [STAGE_TAG[r.sales_stage]] : [/launch/i.test(st) ? 'launch' : '', /ready/i.test(st) ? 'ready' : ''].filter(Boolean);
    return {
      ...(old || {}),
      life: r.life_profile ?? (r.is_sample && old?.name === r.name && old.cfg === r.configuration ? old.life : null),
      id: r.id, name: r.name, dev: r.developer, loc: r.locality, mm: r.micro_market, type,
      cfg: r.configuration || '', price: r.price_label || 'Price on request', status: st || 'Status to be confirmed',
      poss: r.possession || '', tags,
      scene: old ? old.scene : type === 'apartment' ? (tags[0] || 'apartment') : type,
      size: old ? old.size : 'm',
      sample: r.is_sample, stage: r.sales_stage, eoi: r.eoi_open && ['pre_launch', 'new_launch'].includes(r.sales_stage), eoiRoute: r.eoi_route, enquiries: r.accepts_enquiries,
      rera: r.rera_number, checked: r.checked_on, live: true, media: r.listing_media || [], featured: r.featured === true,
      priceFrom: r.price_from_inr || null, priceKnown: !!r.price_label, statusKnown: !!st,
      // Property page detail (BL-020). Missing on an older database, so the page shows none of it.
      amenities: list(r.amenities), specs: list(r.specifications),
      pin: r.map_lat != null && r.map_lng != null ? [Number(r.map_lat), Number(r.map_lng)] : null,
      // The Brickloop Selection's editorial notes, written by a Super Admin. Missing on an older database, so no home qualifies.
      why: text(r.selection_reason), compromise: text(r.selection_compromise),
      // 30 Dec 2026 (listing simplification): the project page's Development, Neighbourhood and Why we selected it facts.
      // Missing on an older database, so those sections say what is not yet confirmed instead.
      devt: devt(r.development), strengths: list(r.strengths).slice(0, 8), suits: text(r.suits),
      sqft: [r.carpet_sqft_min, r.carpet_sqft_max].map(n => Number.isFinite(+n) && +n > 0 ? +n : null),
      sourceCount: Array.isArray(r.sources) ? r.sources.filter(x => typeof x === 'string' && x.trim()).length : 0,
      // 1 Jan 2027 (Residential Discovery revamp): the homepage collection, First Look's launch classification, the order
      // inside the collection and the property subtype. Missing on an older database, so the home shows under All homes only.
      coll: r.homepage_collection !== undefined ? r.homepage_collection || null : old ? old.coll || null : null,
      launch: r.launch_classification !== undefined ? r.launch_classification || null : old ? old.launch || null : null,
      corder: Number.isFinite(+r.collection_order) && r.collection_order !== null ? +r.collection_order : null,
      subtype: r.property_subtype || (old && old.subtype) || null,
      // 1 Jan 2027 (defect resolution). Left undefined on an older database, so possession.js reads the old text strictly.
      possStatus: r.possession_status !== undefined ? r.possession_status : old ? old.possStatus : undefined,
      possDate: r.possession_date || null, possPrec: r.possession_precision || null, possReg: r.possession_registered === true,
      possPhases: Array.isArray(r.possession_phases) ? r.possession_phases : [],
      short: text(r.display_location) || (old && old.short) || '',
      reraVerified: r.rera_verified_on || null,
      eoiState: r.developer_eoi_status || (old && old.eoiState) || 'not_open', eoiOpens: r.eoi_opens_on || null, eoiCloses: r.eoi_closes_on || null,
      docs: { brochure: r.brochure_availability || null, layout: r.layout_availability || null },
      research: (o => ({ infrastructure: list(o.infrastructure), surroundings: list(o.surroundings), market: list(o.market) }))(r.research && typeof r.research === 'object' && !Array.isArray(r.research) ? r.research : {}),
    };
  };

  // BL-028: the console previews an unpublished listing with the same mapping the site uses.
  window.BLHooks.fromDb = fromDb;

  // One try can be slow on mobile data, so wait up to 8 seconds and try once more before giving up.
  async function fetchRows() {
    const base = `${C.url}/rest/v1/projects?listing_state=eq.published&apikey=${encodeURIComponent(C.key)}`;
    // Newest database first. An older one without the Selection notes, the property detail (BL-020), featured columns or Life Profile still lists homes.
    // 30 Dec 2026: brochures are sent by email on request, never linked from the site, so the public query leaves them out.
    const media = '&listing_media.kind=neq.brochure';
    // 1 Jan 2027 (defect resolution): structured possession, short display location, the developer's EOI window,
    // document availability and the customer research. An older database answers 400 and the next address is tried.
    const NEW = 'possession_status,possession_date,possession_precision,possession_registered,possession_phases,display_location,rera_verified_on,developer_eoi_status,eoi_opens_on,eoi_closes_on,brochure_availability,layout_availability,research';
    const urls = [
      `${base}&select=${NEW},homepage_collection,launch_classification,collection_order,property_subtype,development,strengths,selection_reason,selection_compromise,amenities,specifications,map_lat,map_lng,featured,featured_order,life_profile,${cols}&order=featured.desc,featured_order.asc.nullslast,created_at.asc${media}`,
      `${base}&select=homepage_collection,launch_classification,collection_order,property_subtype,development,strengths,selection_reason,selection_compromise,amenities,specifications,map_lat,map_lng,featured,featured_order,life_profile,${cols}&order=featured.desc,featured_order.asc.nullslast,created_at.asc${media}`,
      `${base}&select=development,strengths,selection_reason,selection_compromise,amenities,specifications,map_lat,map_lng,featured,featured_order,life_profile,${cols}&order=featured.desc,featured_order.asc.nullslast,created_at.asc${media}`,
      `${base}&select=selection_reason,selection_compromise,amenities,specifications,map_lat,map_lng,featured,featured_order,life_profile,${cols}&order=featured.desc,featured_order.asc.nullslast,created_at.asc`,
      `${base}&select=amenities,specifications,map_lat,map_lng,featured,featured_order,life_profile,${cols}&order=featured.desc,featured_order.asc.nullslast,created_at.asc`,
      `${base}&select=featured,featured_order,life_profile,${cols}&order=featured.desc,featured_order.asc.nullslast,created_at.asc`,
      `${base}&select=life_profile,${cols}&order=created_at.asc`,
      `${base}&select=${cols}&order=created_at.asc`,
    ];
    let url = urls.shift(), last;
    for (const wait of [8000, 8000]) {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), wait);
      try {
        // The public key goes in the address, so the browser makes a plain request with no preflight.
        let res = await fetch(url, { signal: ctl.signal });
        while ([400, 403].includes(res.status) && urls.length) {
          url = urls.shift();
          res = await fetch(url, { signal: ctl.signal });
        }
        if (!res.ok) throw new Error(res.status);
        return await res.json();
      } catch (e) { last = e; } finally { clearTimeout(timer); }
    }
    throw last;
  }

  // 1 Jan 2027: the seven homepage collections' names, write-ups, order and visibility, edited by a Super Admin.
  // On an older database, or if the request fails, the bundled copy in data.js is used, so the homepage still draws.
  async function collections() {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
    try {
      const res = await fetch(`${C.url}/rest/v1/homepage_collections?select=key,name,write_up,accent,display_order,visible&order=display_order.asc&apikey=${encodeURIComponent(C.key)}`, { signal: ctl.signal });
      if (!res.ok) return;
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length) BL.homeCollections = rows.map(r => ({ key: r.key, name: text(r.name), write: text(r.write_up), accent: text(r.accent), order: +r.display_order || 0, visible: r.visible !== false }));
    } catch (e) { /* keep the bundled copy */ } finally { clearTimeout(timer); }
  }

  async function listings() {
    if (C.previewOnly === true) { BL.source = 'preview'; return; }
    const meta = collections();
    const bundled = new Map(BL.listings.map(l => [l.id, l]));
    BL.listings = [];
    try {
      const rows = await fetchRows();
      const real = rows.filter(r => r.is_sample === false);
      BL.listings = real.length ? real.map(r => fromDb(r)) : rows.filter(r => r.is_sample === true).map(r => fromDb(r, bundled.get(r.id)));
      BL.source = 'live';
    } catch (e) {
      BL.source = 'unavailable';
    }
    await meta;
  }

  // Scripts appended with async=false run in order, while downloading side by side.
  // The later scripts carry the same version tag as this one, so a new release is never mixed with an old one.
  const ver = (document.currentScript && new URL(document.currentScript.src).search) || '';
  const add = src => { const s = document.createElement('script'); s.src = src + ver; s.async = false; document.body.appendChild(s); return s; };
  // The site's own scripts download while the listings load, so nothing waits twice.
  // BL-026: a shared link to a page or a home (#/..., #home/...) needs only the first four to draw that page.
  // The rest (EOI explainer, header effects, Life Profile, client stories) draw themselves when they arrive,
  // so on those links they are fetched once the page is showing, leaving the phone's connection to the page itself.
  const CORE = ['possession.js', 'lead.js', 'opinion.js', 'app.js', 'collections.js', 'assess.js', 'pages.js'], REST = ['eoi.js', 'v5.js', 'discovery-core.js', 'discovery.js', 'clients.js'];
  // Account and console pages use the client stories and Life Profile scripts themselves, so they load everything as before.
  const deep = /^#(\/|home\/)/.test(location.hash) && !/^#\/(account|console|brief|for|work-with-us|opinion)/.test(location.hash);
  const FIRST = deep ? CORE : CORE.concat(REST), LATER = ['vendor/supabase-2.120.0.js', 'account.js', 'assess-console.js'];
  FIRST.forEach(src => { const l = document.createElement('link'); l.rel = 'preload'; l.as = 'script'; l.href = src + ver; document.head.appendChild(l); });
  // Accounts (about 240 KB) load once the page is showing, unless this visit needs them straight away:
  // an account page or the return from a sign-in link. A property page gets Save and interest forms when they arrive.
  const h = location.hash, now = /^#\/(account|console|brief|for|work-with-us|opinion)/.test(h) || /access_token|error_code|error=/.test(h);
  const later = () => LATER.forEach(add);
  listings().then(() => {
    if (window.BLLoad) window.BLLoad.done('data');
    const tag = document.getElementById('blSource'); // only in the test copy
    if (tag) tag.textContent = { live: ' Listings: from the database.', preview: ' Listings: bundled samples.', unavailable: ' Listings: temporarily unavailable.' }[BL.source];
    return 0;
  }).then(() => {
    const last = FIRST.map(add).pop();
    if (deep) { const rest = () => REST.forEach(add); last.addEventListener('load', rest, { once: true }); last.addEventListener('error', rest, { once: true }); }
    if (now) return later();
    const idle = window.requestIdleCallback || (f => setTimeout(f, 1200));
    const go = () => idle(later, { timeout: 2500 });
    document.readyState === 'complete' ? go() : addEventListener('load', go, { once: true });
  });
})();
