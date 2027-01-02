/* Brickloop Apple-style prototype. All listing data is invented sample content. */
(() => {
  const BL = window.BL, S = window.Plates.scenes;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Photos and brochure a listing carries, as files in the database's public storage
  const CFG = window.BL_CONFIG || {};
  const fileUrl = (b, p) => (window.BLDemoFiles && window.BLDemoFiles[b + '/' + p]) || `${CFG.url}/storage/v1/object/public/${b}/${String(p).split('/').map(encodeURIComponent).join('/')}`;
  const mb = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  // Only approved files show to visitors. The database already hides the rest from the public; this also keeps a
  // signed-in team member's view of the page honest after an upload in the console.
  // 2 Jan 2027 (Suraj): "Lets remove the render message on listing". Renders show like photos, with no label on the image.
  const KIND_NAME = { photo: 'Photo', render: 'Photo', brickloop_render: 'Photo', floor_plan: 'Floor plan', brochure: 'Brochure' };
  const isRender = k => k === 'render' || k === 'brickloop_render';
  const withMedia = l => {
    const m = (l.media || []).filter(x => !x.review_state || x.review_state === 'approved');
    const img = x => ({
      src: fileUrl('listing-images', x.path), thumb: fileUrl('listing-images', x.thumb_path || x.path), cap: x.caption || '', w: x.width, h: x.height,
      kind: x.kind, render: isRender(x.kind), label: KIND_NAME[x.kind] || 'Photo',
    });
    const ordered = m.filter(x => x.kind !== 'brochure').sort((a, b) => a.position - b.position);
    l.photos = ordered.filter(x => x.kind === 'photo' || isRender(x.kind)).map(img);
    l.plans = ordered.filter(x => x.kind === 'floor_plan').map(img);
    const b = m.find(x => x.kind === 'brochure');
    if (b) {
      const href = fileUrl('listing-brochures', b.path), name = b.file_name || 'Brochure.pdf';
      l.brochure = { href, name, size: b.bytes ? mb(b.bytes) : '', dl: /^blob:/.test(href) ? href : href + '?download=' + encodeURIComponent(name) };
    } else l.brochure = null;
    return l;
  };
  const srcset = p => p.thumb === p.src ? '' : ` srcset="${esc(p.thumb)} 640w, ${esc(p.src)} 1600w"`;
  // BL-026: browsers that size lazy images by their layout (sizes="auto") take the 256px copy where the drawing shows small.
  // The drawing at the top of a page or a home loads straight away, since it is often the largest thing on screen.
  // top: the display sizes of a drawing at the top of the screen.
  const drawing = (name, alt = '', top = '') =>
    `<img class="etch" ${top ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" width="512" height="512" src="drawings/${esc(name)}.webp" srcset="drawings/256/${esc(name)}.webp 256w, drawings/${esc(name)}.webp 512w" sizes="${top ? esc(top) : 'auto, 512px'}" alt="${esc(alt)}">`;
  const homeDrawing = (l, top) => drawing(
    BL.categories.some(c => c.scene === l.scene) ? l.scene : 'apartment',
    'Illustrative sketch, not a photograph of this property', top
  );
  // The cover photo where there is one, otherwise the drawn scene
  const pic = (l, pal, draw) => {
    const c = l.photos && l.photos[0];
    return c ? `<div class="plate photo"><img src="${esc(c.thumb)}" alt="" loading="lazy" decoding="async"></div>`
      : `<div class="plate ${pal}">${draw ? draw() : homeDrawing(l)}</div>`;
  };
  const typeName = id => (BL.categories.find(c => c.id === id) || {}).name || id;
  const single = { apartment: 'Apartment', villa: 'Villa', rowvilla: 'Row villa', villament: 'Villament', plot: 'Plotted development', farm: 'Farm or weekend home' };
  // 1 Jan 2027: property subtypes, grouped under four primary types (Apartment, Villa, Plotted Development, Farm and Weekend).
  const SUBTYPES = [
    ['apartment', 'Apartment', [['apartment', 'Apartment'], ['duplex', 'Duplex'], ['penthouse', 'Penthouse']]],
    ['villa', 'Villa', [['independent_villa', 'Independent villa'], ['row_villa', 'Row villa'], ['villament', 'Villament'], ['courtyard_villa', 'Courtyard villa']]],
    ['plot', 'Plotted development', [['residential_plot', 'Residential plot'], ['villa_plot', 'Villa plot']]],
    ['farm', 'Farm and weekend', [['farmhouse', 'Farmhouse'], ['managed_farmland', 'Managed farmland'], ['weekend_home', 'Weekend home']]],
  ];
  const SUB = Object.fromEntries(SUBTYPES.flatMap(([, , xs]) => xs));
  // The primary type a home belongs to, from its subtype, or from the older project type (villa, rowvilla, villament are villas).
  const primaryOf = l => (l.subtype && (SUBTYPES.find(([, , xs]) => xs.some(x => x[0] === l.subtype)) || [])[0])
    || (['villa', 'rowvilla', 'villament'].includes(l.type) ? 'villa' : l.type || 'apartment');
  const typeLabel = l => SUB[l.subtype] || single[l.type] || 'Home';

  // Display fields and illustrative unit list for each sample (still invented)
  const extra = {
    p01: { cb: '2 to 4', cs: 'BHK homes', units: [['2 BHK', 2], ['3 BHK', 3], ['4 BHK', 4]] },
    p02: { cb: '4', cs: 'BHK row villas', units: [['4 BHK row villa', 4, 'villa']] },
    p03: { cb: '3 and 4', cs: 'BHK duplexes', units: [['3 BHK duplex', 3, 'villa'], ['4 BHK duplex', 4, 'villa']] },
    p04: { cb: '1,200 to 2,400', cs: 'sq ft plots', units: [['1,200 sq ft plot', 0, 'plot'], ['2,400 sq ft plot', 0, 'plot']] },
    p05: { cb: '4 and 5', cs: 'BHK villas', units: [['4 BHK villa', 4, 'villa'], ['5 BHK villa', 5, 'villa']] },
    p06: { cb: '2 and 3', cs: 'BHK homes', units: [['2 BHK', 2], ['3 BHK', 3]] },
    p07: { cb: '3', cs: 'BHK homes', units: [['3 BHK', 3]] },
    p08: { cb: '3 and 4', cs: 'BHK homes', units: [['3 BHK', 3], ['4 BHK', 4]] },
  };
  // Listings added in the console have no hand-made unit list, so one is drawn from the configuration.
  const derive = l => {
    const kind = l.type === 'plot' ? 'plot' : ['villa', 'rowvilla', 'villament'].includes(l.type) ? 'villa' : 'flat';
    const n = Math.min(5, Math.max(1, +((/(\d)\s*BHK/i.exec(l.cfg || '') || [])[1] || 3)));
    return { cb: l.cfg || 'Homes', cs: '', units: [[l.cfg || single[l.type] || 'Home', kind === 'plot' ? 0 : n, kind]] };
  };
  // 1 Jan 2027 (BL-02, BL-03): possession comes from possession.js, one reading for cards, filters, sorting and pages.
  // Ready to move only from a confirmed status; text that is not understood is Not yet confirmed, never Ready.
  const P = window.BLPoss;
  const prep = l => {
    const units = l.sample === false ? derive(l) : extra[l.id] || derive(l);
    return withMedia({ ...l, ...units, pz: P.of(l) });
  };
  const L = BL.listings.map(prep);
  const byId = id => L.find(l => l.id === id);
  // BL-028: a team member previews an unpublished listing on the real property page. It lives only in this tab,
  // never joins the homes list, and is dropped as soon as the page moves elsewhere.
  let PREVIEW = null;
  const preview = row => {
    if (!window.BLHooks || !window.BLHooks.fromDb) return false;
    PREVIEW = prep({ ...window.BLHooks.fromDb(row), preview: true });
    current = '';
    if (location.hash === '#home/' + row.id) route(); else location.hash = '#home/' + row.id;
    return true;
  };
  const catalog = {
    message: BL.source === 'unavailable' ? 'Homes are temporarily unavailable.' : L.length ? '' : 'No homes are currently listed.',
    retry: BL.source === 'unavailable' ? '<button type="button" class="lk" data-catalog-retry>Retry</button>' : '',
    count(homes) { return `${homes.length} ${homes.length && homes.every(l => l.sample !== false) ? 'sample ' : ''}${homes.length === 1 ? 'home' : 'homes'}`; },
  };

  /* ---------- Reveal ---------- */
  let io;
  const observe = root => {
    const els = $$('.rv:not(.in)', root);
    if (reduce || !('IntersectionObserver' in window)) { els.forEach(e => e.classList.add('in')); return; }
    io = io || new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting || e.boundingClientRect.top < 0) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px 30% 0px' });
    els.forEach(e => io.observe(e));
  };

  /* ---------- Plate that grows to full width as it scrolls into place ---------- */
  const grow = () => {
    if (reduce) return;
    const vh = innerHeight;
    $$('[data-grow]').forEach(f => {
      if (!f.offsetParent) return;
      const t = f.getBoundingClientRect().top, p = Math.min(1, Math.max(0, (vh - t) / (vh * 0.85)));
      f.style.setProperty('--s', (0.88 + 0.12 * p).toFixed(4));
    });
  };
  let ticking = false;
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { grow(); ticking = false; }); } }, { passive: true });
  addEventListener('resize', grow);

  /* ---------- Card ----------
     30 Dec 2026 (listing simplification): one card everywhere a home is listed (Homes, the homepage Selection, Life Profile
     results, More homes to consider). Image, name and developer, location, the starting price as indicative, the kinds of
     home, status and expected possession, the short selection reason where Brickloop has written one, and one way in:
     Explore project. No Featured badge, no comparison, no EOI or enquiry buttons, no scarcity or availability words.
     The Sample label stays, because sample data is always labelled. */
  const PAL = ['gold', 'dawn', 'dusk'];
  // Status and possession on one line, without saying the same thing twice ("Ready to move · Ready").
  const statusLine = l => {
    const st = l.statusKnown === false ? '' : l.status || '';
    const poss = l.pz.status === 'expected' ? 'Possession ' + P.card(l.pz) : l.pz.status === 'ready_to_move' && !/ready/i.test(st) ? 'Ready to move' : '';
    return [st, poss].filter(Boolean).join(' · ');
  };
  // 31 Dec 2026 (Suraj): a project in its EOI stage (pre-launch) shows only the developer's expected launch price.
  const preLaunch = l => l.stage === 'pre_launch';
  // 1 Jan 2027 (BL-04): the launch state, from separate fields. Official EOIs only when the developer's window is open,
  // K-RERA is verified and a Super Admin approved it (the database's eoi_open), and today is inside its dates (India time).
  // The homepage launch classification alone never opens EOIs: 'eoi' there means the project is awaiting official EOIs.
  const todayIn = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
  const eoiLive = l => !!l.eoi && (!l.eoiOpens || l.eoiOpens <= todayIn()) && (!l.eoiCloses || l.eoiCloses >= todayIn());
  const launchState = l => eoiLive(l) ? 'eoi_open'
    : l.eoiState === 'closed' || (l.eoi && l.eoiCloses && l.eoiCloses < todayIn()) ? 'eoi_closed'
    : l.launch === 'eoi' || l.stage === 'pre_launch' ? 'eoi_awaiting'
    : l.launch === 'newly_launched' ? 'launched' : '';
  const IMG_LABEL = { eoi_open: 'Accepting EOIs now', launched: 'Newly launched' };
  // Card location: the short display location and the region ("Hoskote · East Bengaluru"). Without a short location the
  // locality's first part is used; the full wording stays on the project page.
  const shortLoc = l => l.short || String(l.loc || '').split(/[,(;]/)[0].trim();
  // Configurations, compact but never implying a size that is not offered: "1, 2, 3 and 4 BHK" -> "1–4 BHK",
  // "2 and 4 BHK" -> "2, 4 BHK". Anything that is not a BHK list stays as written.
  const cfgShort = c => {
    const m = /^([\d.,\s]+(?:and|&)?\s*[\d.]+|\d+(?:\.\d)?)\s*BHK(.*)$/i.exec(String(c || '').trim());
    if (!m) return String(c || '').trim();
    const ns = m[1].split(/\s*(?:,|and|&)\s*/).map(Number).filter(n => n > 0);
    if (!ns.length) return String(c).trim();
    const ints = ns.every(Number.isInteger), run = ints && ns.length > 1 && ns.every((n, i) => !i || n === ns[i - 1] + 1);
    return (run ? `${ns[0]}–${ns[ns.length - 1]}` : ns.join(', ')) + ' BHK' + m[2].replace(/^\s*(homes|apartments)\b/i, '').trimEnd();
  };
  const cardPrice = l => l.priceKnown === false ? `<b>${esc(l.price)}</b>`
    : preLaunch(l) ? `<span class="cp-k">Expected</span> <b>${esc(l.price)}</b> <small>at launch</small>`
    : `<span class="cp-k">${l.lifeQuote ? 'All-in' : 'From'}</span> <b>${esc(l.price)}</b> <small>${l.lifeQuote ? 'quoted' : 'indicative'}</small>`;
  const card = (l, size = 'm', i = 0, cls = '') => {
    const kinds = l.cfg || [l.cb, l.cs].filter(Boolean).join(' '), st = statusLine(l);
    return `<article class="card lc ${size}${cls ? ' ' + cls : ''} rv" data-id="${esc(l.id)}">
    ${pic(l, PAL[i % 3])}
    <div class="body">
      ${l.sample !== false ? '<div class="meta"><span class="label">Sample</span></div>' : ''}
      <h3>${esc(l.name)}</h3>
      <p class="lc-dev">By ${esc(l.dev)}</p>
      <p class="loc">${esc(l.loc)}${l.mm ? ', ' + esc(l.mm) : ''}</p>
      <p class="lc-price">${cardPrice(l)}</p>
      ${kinds ? `<p class="cfgl">${esc(kinds)}</p>` : ''}
      ${st ? `<p class="lc-st">${esc(st)}</p>` : ''}
      <div class="foot"><span class="lk">Explore project</span></div>
    </div>
    <a class="cover" href="#home/${esc(l.id)}" aria-label="Explore ${esc(l.name)}, ${esc(l.loc)}"></a>
  </article>`;
  };

  /* ---------- Collection card (1 Jan 2027, Residential Discovery revamp; simplified the same day, BL-07 and BL-08) ----------
     Image first, then the name, "Hoskote · East Bengaluru", the starting price and "1–4 BHK · Jul 2032". The whole card opens
     the project; the image arrows step through approved images without opening it. On the image, only a launch state that
     applies: Accepting EOIs now (an open, approved official EOI window) or Newly launched. No descriptions or repeated buttons.
     A genuine listing without an approved image shows a plain placeholder, never an ink sketch; samples keep their drawing. */
  const ccPrice = l => l.priceKnown === false ? esc(l.price) : preLaunch(l) ? `Expected ${esc(l.price)} at launch` : `From ${esc(l.price)}`;
  const CC_SIZES = '(max-width: 699px) 64vw, (max-width: 1023px) 32vw, (max-width: 1599px) 24vw, 18vw';
  const ccImg = (l, i) => {
    const p = l.photos || [], c = p[i];
    if (c) return `<img src="${esc(c.thumb)}"${srcset(c)} sizes="${CC_SIZES}" alt="${esc(c.cap || l.name)}" loading="lazy" decoding="async">`;
    return l.sample === false ? '<span class="cc-ph">Images to follow</span>' : `${homeDrawing(l)}<span class="cc-sk">Sketch</span>`;
  };
  // 2 Jan 2027: the heart is the existing Save (account.js, a buyer's saved homes in their account). Signed out, it opens
  // sign-in and saves the home afterwards. window.BLSaved is account.js's set of saved homes once it has loaded.
  const heart = l => {
    const on = !!(window.BLSaved && window.BLSaved.has(l.id));
    return `<button type="button" class="cc-save" data-save="${esc(l.id)}" data-name="${esc(l.name)}" aria-pressed="${on}" aria-label="${on ? 'Saved: ' : 'Save '}${esc(l.name)}"><svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path d="M16 28c7-4.7 14-10 14-17.2A7 7 0 0 0 16 7a7 7 0 0 0-14 3.8C2 18 9 23.3 16 28z"/></svg></button>`;
  };
  const ccard = l => {
    const label = IMG_LABEL[launchState(l)], n = (l.photos || []).length;
    const where = [shortLoc(l), l.mm].filter(Boolean).join(' · ');
    const d = [cfgShort(l.cfg), P.card(l.pz)].filter(Boolean).join(' · ');
    return `<article class="cc" data-id="${esc(l.id)}">
    <div class="cc-img${n ? '' : l.sample === false ? ' cc-none' : ' cc-draw'}" data-at="0">${ccImg(l, 0)}
      ${label ? `<span class="cc-lb">${label}</span>` : ''}
      ${heart(l)}
      ${n > 1 ? `<button type="button" class="cc-nav cc-pv" data-ccimg="-1" aria-label="Previous image of ${esc(l.name)}"><span aria-hidden="true">‹</span></button><button type="button" class="cc-nav cc-nx" data-ccimg="1" aria-label="Next image of ${esc(l.name)}"><span aria-hidden="true">›</span></button><span class="cc-dots" aria-hidden="true">${Array.from({ length: Math.min(n, 5) }, (_, k) => `<i${k ? '' : ' class="on"'}></i>`).join('')}</span>` : ''}
    </div>
    <div class="cc-b">
      ${l.sample !== false ? '<p class="cc-s">Sample</p>' : ''}
      <h3 class="cc-t">${esc(l.name)}</h3>
      ${where ? `<p class="cc-l">${esc(where)}</p>` : ''}
      <p class="cc-p">${ccPrice(l)}</p>
      ${d ? `<p class="cc-d">${esc(d)}</p>` : ''}
    </div>
    <a class="cover" href="#home/${esc(l.id)}" aria-label="${esc(l.name)}, ${esc(where)}${label ? ', ' + label : ''}"></a>
  </article>`;
  };
  // A broken image address shows the placeholder instead of a broken picture (BL-08).
  document.addEventListener('error', e => {
    const img = e.target;
    if (!img || img.tagName !== 'IMG' || img.dataset.failed || !img.closest('.cc-img, .xg')) return;
    img.dataset.failed = '1';
    const box = img.closest('.cc-img');
    if (box) { box.classList.add('cc-none'); img.replaceWith(Object.assign(document.createElement('span'), { className: 'cc-ph', textContent: 'Image unavailable' })); }
    else img.hidden = true;
  }, true);
  // Image browsing inside a card: the arrows step through its approved photos and renders without opening the project.
  // 2 Jan 2027 fix: each card picture has a srcset, and a browser keeps showing the srcset's picture when only src changes,
  // so the arrows moved the dots but never the photo. The next picture is now a new <img> with its own src, srcset and alt.
  // It slides in from the side of the arrow pressed (at once with reduced motion), after a short wait for it to load so the
  // slide never shows an empty frame. A second press during a slide finishes the first one straight away.
  const ccBusy = new WeakMap();
  const ccSwap = (box, l, c, dir) => {
    const busy = ccBusy.get(box); if (busy) busy();
    const old = $('img', box) || $('.cc-ph', box);
    const img = document.createElement('img');
    if (c.thumb !== c.src) { img.srcset = `${c.thumb} 640w, ${c.src} 1600w`; img.sizes = CC_SIZES; }
    img.src = c.thumb; img.alt = c.cap || l.name; img.decoding = 'async';
    if (!old || old.tagName !== 'IMG' || reduce) {
      if (old) old.replaceWith(img); else box.prepend(img);
      box.classList.remove('cc-none'); return;
    }
    Object.assign(img.style, { position: 'absolute', top: '0', left: '0', transform: `translateX(${dir * 100}%)` });
    old.after(img);
    let anims = [], over = false;
    const end = () => {
      if (over) return; over = true; ccBusy.delete(box);
      anims.forEach(a => a.cancel());
      old.remove(); img.removeAttribute('style');
    };
    ccBusy.set(box, end);
    const slide = () => {
      if (over) return;
      const o = { duration: 320, easing: 'cubic-bezier(.2,.7,.2,1)' };
      anims = [img.animate([{ transform: `translateX(${dir * 100}%)` }, { transform: 'translateX(0)' }], o),
        old.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-dir * 100}%)` }], o)];
      anims[0].onfinish = end;
    };
    Promise.race([img.decode().catch(() => {}), new Promise(r => setTimeout(r, 600))]).then(slide);
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-ccimg]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const box = b.closest('.cc-img'), l = byId(b.closest('.cc').dataset.id); if (!l || !l.photos || !l.photos.length) return;
    const n = l.photos.length, dir = +b.dataset.ccimg, at = ((+box.dataset.at || 0) + dir + n) % n;
    box.dataset.at = at;
    ccSwap(box, l, l.photos[at], dir);
    $$('.cc-dots i', box).forEach((d, k) => d.classList.toggle('on', k === at % 5));
  });

  /* ---------- Home ---------- */
  const match = (l, f) => f === 'all' || l.type === f || l.tags.includes(f);
  const categoryHref = id => '#/homes?' + new URLSearchParams({ [['launch', 'ready'].includes(id) ? 'stage' : 'type']: id });
  function renderHome() {


    // 1 Jan 2027: the homepage collections (First Look and six lifestyle collections) replace The Brickloop Selection.
    // collections.js draws them into #discover; a Super Admin's Selection notes now show only on each project page.
    // 30 Dec: the homepage has no form of its own; its buttons open the enquiry flow (lead.js). A copy that still has the box fills it.
    const hl = $('#homeLead');
    if (hl && window.BLLead) hl.innerHTML = window.BLLead.form('shortlist', { title: false, lede: false, alt: false, page: 'home' });

    // 1 Jan 2027: the footer lists All homes and the collections that have homes (First Look too only when it has one, 2 Jan).
    const cols = (BL.homeCollections || []).filter(c => (c.key === 'first_look' || c.visible !== false) && L.some(l => l.coll === c.key));
    $('#fHomes').innerHTML = `<li><a href="#/homes">All homes</a></li>` + cols.map(c => `<li><a href="#c-${esc(c.key)}">${esc(c.name)}</a></li>`).join('');
    const fm = $('#fMarkets'); if (fm) fm.innerHTML = BL.markets.map(m => `<li><a href="#/zones" data-zone="${esc(m)}">${esc(m)}</a></li>`).join('');
  }

  /* ---------- Property view drawings ---------- */
  function plan(name, n, kind) {
    if (kind === 'plot') {
      return `<svg class="plan" viewBox="0 0 600 440" role="img" aria-label="Plot outline for a ${esc(name)}"><rect class="rm" x="40" y="30" width="520" height="360"/><rect class="wall" x="40" y="30" width="520" height="360"/><rect class="dash" x="90" y="80" width="420" height="250"/><text x="300" y="212" text-anchor="middle">Buildable area</text><text class="dim" x="300" y="234" text-anchor="middle">Setbacks to be confirmed</text><text class="dim" x="300" y="418" text-anchor="middle">${esc(name)}. Road frontage to be confirmed</text><rect class="bal" x="40" y="390" width="520" height="8"/></svg>`;
    }
    const W = 560, x0 = 20, y0 = 20, top = 190, bot = 170, bw = W / n;
    let s = `<rect class="rm" x="${x0}" y="${y0}" width="${W}" height="${top + bot}"/>`;
    for (let i = 0; i < n; i++) {
      s += `<rect class="iw" x="${x0 + i * bw}" y="${y0}" width="${bw}" height="${top}"/><text x="${x0 + i * bw + bw / 2}" y="${y0 + top / 2}" text-anchor="middle">Bedroom ${i + 1}</text>`;
      if (i < Math.min(n, 3)) s += `<rect class="wet iw" x="${x0 + i * bw + bw - 70}" y="${y0 + top - 58}" width="70" height="58"/><text class="dim" x="${x0 + i * bw + bw - 35}" y="${y0 + top - 24}" text-anchor="middle">Bath</text>`;
    }
    const ly = y0 + top;
    s += `<rect class="iw" x="${x0}" y="${ly}" width="${W * 0.62}" height="${bot}"/><text x="${x0 + W * 0.31}" y="${ly + bot / 2}" text-anchor="middle">Living and dining</text>`;
    s += `<rect class="iw" x="${x0 + W * 0.62}" y="${ly}" width="${W * 0.22}" height="${bot}"/><text x="${x0 + W * 0.73}" y="${ly + bot / 2}" text-anchor="middle">Kitchen</text>`;
    s += `<rect class="wet iw" x="${x0 + W * 0.84}" y="${ly}" width="${W * 0.16}" height="${bot}"/><text class="dim" x="${x0 + W * 0.92}" y="${ly + bot / 2}" text-anchor="middle">Utility</text>`;
    s += `<rect class="bal" x="${x0}" y="${ly + bot}" width="${W * 0.5}" height="34"/><text class="dim" x="${x0 + W * 0.25}" y="${ly + bot + 22}" text-anchor="middle">${kind === 'villa' ? 'Garden' : 'Balcony'}</text>`;
    s += `<rect class="wall" x="${x0}" y="${y0}" width="${W}" height="${top + bot}"/>`;
    return `<svg class="plan" viewBox="0 0 600 440" role="img" aria-label="Layout for a ${esc(name)}">${s}${kind === 'villa' ? `<text class="dim" x="580" y="432" text-anchor="end">Floors shown together, schematic</text>` : ''}</svg>`;
  }
  function map(l) {
    const C = 300, R1 = 110, R2 = 250, P = Math.PI / 180;
    const pt = (a, r) => `${(C + r * Math.cos(a * P)).toFixed(1)} ${(C + r * Math.sin(a * P)).toFixed(1)}`;
    const sector = (a, b) => `M${pt(a, R1)} A${R1} ${R1} 0 0 1 ${pt(b, R1)} L${pt(b, R2)} A${R2} ${R2} 0 0 0 ${pt(a, R2)}Z`;
    const zones = { 'North Bengaluru': [-135, -45, -90], 'East Bengaluru': [-45, 45, 0], 'South Bengaluru': [45, 135, 90], 'West Bengaluru': [135, 225, 180] };
    let s = Object.entries(zones).map(([m, [a, b]]) => `<path class="zone${m === l.mm ? ' on' : ''}" d="${sector(a, b)}"/>`).join('');
    s += `<circle class="zone${l.mm === 'Central Bengaluru' ? ' on' : ''}" cx="${C}" cy="${C}" r="${R1}"/>`;
    s += [-135, -45, 45, 135].map(a => `<line class="ax" x1="${pt(a, R1).split(' ')[0]}" y1="${pt(a, R1).split(' ')[1]}" x2="${pt(a, R2 + 30).split(' ')[0]}" y2="${pt(a, R2 + 30).split(' ')[1]}"/>`).join('');
    s += `<circle class="ring" cx="${C}" cy="${C}" r="${R1}"/><circle class="ring orr" cx="${C}" cy="${C}" r="${(R1 + R2) / 2}"/><circle class="ring" cx="${C}" cy="${C}" r="${R2}"/>`;
    s += Object.entries(zones).map(([m, [, , c]]) => { const [x, y] = pt(c, R2 + 26).split(' '); return `<text x="${x}" y="${+y + 4}" text-anchor="middle">${m.split(' ')[0].toUpperCase()}</text>`; }).join('');
    s += `<text x="${C}" y="${C + 4}" text-anchor="middle">CENTRAL</text>`;
    const z = zones[l.mm], [px, py] = (z ? pt(z[2] + 12, (R1 + R2) / 2 + 34) : `${C} ${C - 40}`).split(' ').map(Number);
    s += `<g><circle class="pin" cx="${px}" cy="${py}" r="16"/><circle class="pinc" cx="${px}" cy="${py}" r="6"/><text x="${px}" y="${py - 26}" text-anchor="middle" style="fill:#0B0B0B">${esc(l.loc.toUpperCase())}</text></g>`;
    return `<svg class="map" viewBox="-20 -20 640 640" role="img" aria-label="Schematic map placing ${esc(l.loc)} in ${esc(l.mm)}. Not to scale.">${s}</svg>`;
  }

  /* ---------- Property detail (BL-020): only what the listing states ---------- */
  const fmtDay = d => { const t = new Date(d + 'T00:00:00'); return isNaN(t) ? '' : t.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); };
  // A specification may read "Flooring: vitrified tiles"; a short part before the colon becomes its label.
  const specRow = t => { const i = t.indexOf(':'), k = t.slice(0, i).trim(), d = t.slice(i + 1).trim(); return i > 0 && k.length <= 40 && d ? [k, d] : ['', t]; };
  // A real map where the listing has a pin; otherwise the schematic zone map, labelled as such.
  function placeMap(l) {
    if (!l.pin) return `<div class="mapbox">${map(l)}<span class="illus">Schematic, not to scale</span></div>`;
    const [la, lo] = l.pin, d = 0.012, f = n => n.toFixed(6);
    const src = `https://www.openstreetmap.org/export/embed.html?bbox=${f(lo - d)}%2C${f(la - d)}%2C${f(lo + d)}%2C${f(la + d)}&layer=mapnik&marker=${f(la)}%2C${f(lo)}`;
    return `<div class="mapbox mapreal"><iframe src="${src}" title="Map showing where ${esc(l.name)} is" loading="lazy" referrerpolicy="no-referrer"></iframe></div>
      <p class="mapopen"><a class="lk" href="https://www.google.com/maps/search/?api=1&amp;query=${f(la)}%2C${f(lo)}" target="_blank" rel="noopener">Open in Google Maps</a> <span class="mute">Map data © OpenStreetMap contributors</span></p>`;
  }

  // BL-13: brochure and layout availability, set per listing in the console. Unset means an advisor obtains it, so the
  // page never promises a document it may not have. Nothing here claims delivery: the request is tracked until it is sent.
  const DOC = {
    available: { b: 'Email me the brochure', bl: 'Email me the floor plans', p: 'Receive the approved project brochure by email.', pl: 'Receive the approved floor plans by email.' },
    via_advisor: { b: 'Request brochure', bl: 'Request floor plans', p: 'Our advisor will obtain the latest brochure and email it to you.', pl: 'Our advisor will obtain the latest floor plans and email them to you.' },
    unavailable: { b: 'Notify me when available', bl: 'Notify me when available', p: 'The brochure is not available yet. We can let you know when it is.', pl: 'Floor plans are not available yet. We can let you know when they are.' },
  };
  const docState = (l, k) => (l.docs && DOC[l.docs[k]]) ? l.docs[k] : 'via_advisor';
  const collName = l => { const c = l.coll && (BL.homeCollections || []).find(x => x.key === l.coll); return c ? c.name : ''; };

  // 2 Jan 2027: small line icons for the project page (24px, drawn with the text colour, no fill).
  const PD_ICON = {
    home: '<path d="M4 11.5 12 5l8 6.5V20h-5.5v-5h-5v5H4z"/>',
    ruler: '<path d="M3.5 15.5 15.5 3.5l5 5-12 12z"/><path d="m7.5 11.5 2 2M10.5 8.5l2 2M13.5 5.5l2 2"/>',
    calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="1.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
    crane: '<path d="M5 20.5h10M8 20.5V4h2v16.5M10 5.5h10l-2.5 3M10 5.5 6 9.5"/><path d="M17.5 8.5V12"/><rect x="15.8" y="12" width="3.4" height="2.6"/>',
    shield: '<path d="M12 3.5 19 6v5.5c0 4.3-3 7.6-7 9-4-1.4-7-4.7-7-9V6z"/><path d="m8.8 12.2 2.2 2.2 4.3-4.4"/>',
    star: '<path d="m12 4 2.4 5 5.4.7-4 3.7 1 5.4L12 16.2 7.2 18.8l1-5.4-4-3.7 5.4-.7z"/>',
    person: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c.8-3.9 3.8-6 7.5-6s6.7 2.1 7.5 6"/>',
    scale: '<path d="M12 4v16M7 20h10M5 7.5h14"/><path d="M5 7.5 2.8 13a2.6 2.6 0 0 0 4.4 0zM19 7.5 16.8 13a2.6 2.6 0 0 0 4.4 0z"/>',
    check: '<path d="m5 12.5 4.2 4.2L19 7"/>',
    grid: '<rect x="4" y="4" width="6.5" height="6.5"/><rect x="13.5" y="4" width="6.5" height="6.5"/><rect x="4" y="13.5" width="6.5" height="6.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5"/>',
    pin: '<path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
    doc: '<path d="M6.5 3.5h7.5l4 4v13H6.5z"/><path d="M13.5 3.5V8h4.5M9.5 12.5h5M9.5 16h5"/>',
    plan: '<rect x="3.5" y="4.5" width="17" height="15"/><path d="M11 4.5v7H3.5M11 15v4.5M15 11.5h5.5"/>',
    chat: '<path d="M4.5 5.5h15v10h-8l-4.5 3.5v-3.5H4.5z"/>',
    sheet: '<rect x="4.5" y="3.5" width="15" height="17"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  };

  /* ---------- Property view ---------- */
  function renderProp(l) {
    const others = L.filter(o => o.id !== l.id).sort((a, b) => (b.mm === l.mm) - (a.mm === l.mm)).slice(0, 3);
    const tn = single[l.type], ph = l.photos || [], n = ph.length, cover = ph[0], pl = l.plans || [];
    // A home that has stopped taking enquiries offers a call about similar homes instead
    const open = l.enquiries !== false, pj = `data-project="${esc(l.id)}"`;
    const pre = preLaunch(l);
    // 1 Jan 2027 (BL-04): what the project asks of a visitor depends on its launch state, never on the label alone.
    //   awaiting official EOIs -> Notify me when EOIs open; an open, approved window -> Accepting EOIs now;
    //   a closed window -> Speak to an advisor; otherwise the brochure (BL-13) and a call with an advisor.
    const ls = launchState(l), interest = ls === 'eoi_awaiting';
    const bro = docState(l, 'brochure'), lay = docState(l, 'layout');
    const main = !open ? ['callback', 'Ask about similar homes'] : interest ? ['eoi_notify', 'Notify me when EOIs open']
      : ls === 'eoi_open' ? ['eoi_request', 'Request an EOI'] : ls === 'eoi_closed' ? ['callback', 'Speak to an advisor'] : ['brochure', DOC[bro].b];
    const visit = cls => `<button class="${cls}" data-lead="${main[0]}" ${open ? pj : `data-msg="${esc('Please call me about homes like ' + l.name + '.')}"`}${main[0] === 'brochure' ? ' data-doc="brochure"' : ''}${main[0] === 'callback' && open ? ` data-msg="${esc('Please call me about ' + l.name + '.')}"` : ''}>${main[1]}</button>`;
    const v = $('#prop-view');
    // 2 Jan 2027 (Suraj): the project page laid out like an Airbnb details page, adapted to a home. Photos and the title
    // block share the first screen, the key facts sit beside the photos with small line icons, each section below is
    // set apart by a hairline, and the enquiry card stays beside the sections on wide screens. Same data, forms and
    // section ids as before. No render labels (Suraj, 2 Jan 2027).
    const ico = k => `<svg class="pd-i" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">${PD_ICON[k] || ''}</svg>`;
    const paras = t => String(t || '').split(/\n\s*\n/).map(x => x.trim()).filter(Boolean).map(x => `<p>${esc(x)}</p>`).join('');
    // Photo grid: one large photo and up to four beside it (two side by side, or a 2 by 2 grid for four). Every photo
    // opens the full-screen viewer; "Show all" opens it at the first photo.
    const g = n >= 5 ? 5 : n;
    const tile = (p, i) => `<button type="button" class="xg-${i ? 'sm' : 'big'}" data-ph="${i}" aria-label="Open photo ${i + 1} of ${n} full screen${p.cap ? ': ' + esc(p.cap) : ''}"><img src="${esc(i ? p.thumb : p.src)}"${i ? '' : srcset(p) + ' sizes="(max-width:1023px) 100vw, 780px"'} alt="" ${i ? 'loading="lazy"' : 'fetchpriority="high"'} decoding="async"></button>`;
    const gallery = n ? `<div class="xg pd-gal pd-g${g}">${ph.slice(0, g).map(tile).join('')}
        ${n > 1 ? `<button type="button" class="xg-all" data-ph="0">${ico('grid')}Show all ${n} photos</button>` : ''}</div>`
      : l.sample === false ? '' : `<div class="xg pd-gal pd-g1"><div class="xg-big plate gold">${homeDrawing(l, '(max-width: 1023px) 100vw, 780px')}</div></div>`;
    // 30 Dec 2026 (listing simplification): six sections. Overview, Why we selected it, The development, The homes,
    // The neighbourhood, Documents and enquiry. A fact the listing does not state reads "Not yet confirmed", so a visitor
    // can tell it from a checked one. Prices are indicative, never all-inclusive, and nothing promises a particular home.
    // No brochure or floor plan download: both are sent by email on request. The Brickloop Score waits for Phase 2.
    const real = l.sample === false, wa = window.BLLead ? window.BLLead.wa(window.BLLead.waText(l)) : '';
    const NK = '<span class="nk">Not yet confirmed</span>';
    const val = x => x ? esc(x) : NK;
    const kinds = real ? l.cfg : `${l.cb} ${l.cs}`.trim();
    const sqft = (l.sqft || []).filter(Boolean), size = sqft.length ? (sqft.length === 2 && sqft[0] !== sqft[1] ? `${sqft[0].toLocaleString('en-IN')} to ${sqft[1].toLocaleString('en-IN')} sq ft` : `${sqft[0].toLocaleString('en-IN')} sq ft`) + ' carpet area' : '';
    // BL-12: "Expected possession · July 2032" here; the exact (or K-RERA registered) date and any phases under The homes.
    const [possK, possV] = P.overview(l.pz);
    const rera = l.rera ? esc(l.rera).replace(/\//g, '/<wbr>').replace(/\([^)]*\)/g, m => m.replace(/ /g, '&nbsp;')) : '';
    // The facts beside the photos: what a buyer checks first. Each reads "Not yet confirmed" when the listing does not say.
    const hl = [
      ['home', 'Configurations', val(kinds)],
      ...(size ? [['ruler', 'Sizes', esc(size)]] : []),
      ['calendar', possK, l.pz.status === 'not_confirmed' ? NK : val(possV)],
      ['crane', 'Status', l.statusKnown !== false ? val(l.status) : NK],
      ['shield', 'K-RERA', rera || (pre ? 'At launch' : NK)],
    ];
    const checked = l.checked && fmtDay(l.checked);
    const proof = !real ? 'Sample listing. Every detail on this page is invented for illustration.'
      : checked ? `Brickloop checked these details on ${checked}${l.sourceCount ? ` against ${l.sourceCount === 1 ? 'one published source' : l.sourceCount + ' published sources'}` : ''}. Anything marked Not yet confirmed is still to be checked.`
      : 'Brickloop has not yet checked these details against the developer’s published sources.';
    // Up to n items show; the rest open from "Show all", so long lists never push the essentials away.
    const more = (items, n, render, what) => items.length <= n ? render(items)
      : `${render(items.slice(0, n))}<details class="xmore"><summary>Show all ${items.length} ${what}</summary>${render(items.slice(n))}</details>`;
    const ul = cls => xs => `<ul class="${cls}">${xs.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`;
    const checks = xs => `<ul class="pd-am">${xs.map(t => `<li>${ico('check')}<span>${esc(t)}</span></li>`).join('')}</ul>`;
    const facts = rows => `<dl class="pd-facts">${rows.map(([k, d]) => `<div><dt>${esc(k)}</dt><dd>${d}</dd></div>`).join('')}</dl>`;
    const D = l.devt || {}, am = l.amenities || [], sp = l.specs || [];
    const devFacts = [['Project extent', D.extent], ['Towers', D.towers], ['Floors', D.floors], ['Total homes', D.total_homes], ['Density', D.density], ['Open space', D.open_space]];
    const anyDev = devFacts.some(x => x[1]);
    const whyItems = [['star', 'Why we selected it', l.why], ['person', 'Who it is ideal for', l.suits], ['scale', 'What you should consider', l.compromise]].filter(x => x[2]);
    // BL-11: the detailed research sits in closed sections under the neighbourhood, so the page leads with the three answers.
    const R = l.research || {};
    const research = [['Infrastructure', R.infrastructure], ['Employment corridors', D.work_hubs], ['Connectivity', D.connectivity],
      ['Surrounding development', [...(R.surroundings || []), ...(D.social || [])]], ['Market considerations', R.market]];
    const pd = P.detail(l.pz), phases = P.phaseLines(l.pz);
    const tabs = [['p-over', 'Overview'], ['p-why', 'Why Brickloop selected it'], ['p-dev', 'The development'], ['p-homes', 'The homes'], ['p-loc', 'The neighbourhood'], ['p-docs', 'Documents']];
    const spec = t => specRow(String(t).replace(/^[\s•·*\-–]+/, ''));
    v.innerHTML = `
    <div class="lnav"><div class="in"><span class="nm">${esc(l.name)}</span>
      <nav aria-label="On this page">${tabs.map(([id, t]) => `<button data-to="${id}">${t}</button>`).join('')}</nav>
      ${visit('btn go')}</div></div>

    <div class="wrap pd">
      <nav class="crumb" aria-label="Breadcrumb"><a href="#top">Home</a><span aria-hidden="true">/</span><a href="#/homes">All homes</a><span aria-hidden="true">/</span><span aria-current="page">${esc(l.name)}</span></nav>
      <section class="pd-top${gallery ? '' : ' pd-nopic'}" id="p-over" aria-labelledby="p-h">
        ${gallery}
        <div class="pd-head">
          <p class="pd-tags"><span>${real ? esc(typeLabel(l) || tn) : 'Sample listing'}</span>${real ? '' : `<span>${esc(typeLabel(l) || tn)}</span>`}${collName(l) ? `<span>${esc(collName(l))}</span>` : ''}</p>
          <h1 class="pd-t" id="p-h">${esc(l.name)}</h1>
          <p class="pd-loc">${esc(l.loc)}, ${esc(l.mm)}</p>
          <p class="pd-by">By ${esc(l.dev)}</p>
          <p class="pd-price">${l.priceKnown === false ? `<b>${esc(l.price)}</b>` : `<span>${pre ? 'Expected' : 'From'}</span> <b>${esc(l.price)}</b> <small>${pre ? 'Expected launch price' : real ? 'Indicative starting price' : 'Indicative sample price'}</small>`}</p>
          <dl class="pd-hl">${hl.map(([i, k, d]) => `<div>${ico(i)}<dt>${esc(k)}</dt><dd>${d}</dd></div>`).join('')}</dl>
          <p class="pd-note">${pre ? 'This project is in its expression of interest (EOI) stage. The developer has not registered it on K-RERA or released prices yet, so the expected launch price can change. Register your interest and an advisor calls you when it launches.'
            : `${l.priceKnown === false ? '' : 'Prices are indicative and not all-inclusive. The price sheet lists every charge. '}Which homes are still open changes often; an advisor confirms it with the developer before you decide.`}</p>
        </div>
      </section>

      <div class="xp pd-body">
      <div class="xp-main">
        <section class="pd-sec" id="p-why" aria-labelledby="p-why-h">
          <h2 class="h-m" id="p-why-h">Why Brickloop selected it</h2>
          ${whyItems.length ? `<div class="pd-why">${whyItems.map(([i, t, x]) => `<div class="pd-item"><span class="pd-tile">${ico(i)}</span><div><h3>${t}</h3>${paras(x)}</div></div>`).join('')}</div>
          ${l.strengths && l.strengths.length ? `<details class="pd-more"><summary>More on why we selected it <span class="mute">(${l.strengths.length})</span></summary>${checks(l.strengths)}</details>` : ''}`
          : `<p class="pd-note">Brickloop has not yet published its reasons for this home. An advisor can tell you what we know about it, and what we do not yet.</p>`}
        </section>

        <section class="pd-sec" id="p-dev" aria-labelledby="p-dev-h">
          <h2 class="h-m" id="p-dev-h">The development</h2>
          ${anyDev ? facts(devFacts.map(([k, d]) => [k, val(d)])) : '<p class="pd-note">The developer’s figures for land, towers, homes and open space are not yet confirmed.</p>'}
          ${am.length ? `<div class="pd-sub"><h3>What the project offers</h3>${more(am, 10, checks, 'amenities')}</div>` : ''}
          ${sp.length ? `<details class="pd-more pd-specs"><summary>Specifications <span class="mute">(${sp.length})</span></summary><dl class="xspec">${sp.map(spec).map(([k, d]) => `<div${k ? '' : ' class="one"'}>${k ? `<dt>${esc(k)}</dt>` : ''}<dd>${esc(d)}</dd></div>`).join('')}</dl></details>` : ''}
          ${am.length || sp.length ? `<p class="pd-note">As listed for this project. Confirm what applies to your home in the agreement.</p>` : ''}
        </section>

        <section class="pd-sec" id="p-homes" aria-labelledby="p-homes-h">
          <h2 class="h-m" id="p-homes-h">The homes</h2>
          ${facts([['Configurations', val(kinds)], ['Sizes', val(size)],
            ...(phases.length ? phases.map(x => [x.label, `${l.pz.registered ? 'Registered possession date' : 'Expected possession'} · ${esc(x.when)}`]) : pd ? [[pd[0], esc(pd[1])]] : [])])}
          ${pl.length ? `<div class="xplans pd-sub"><h3>Floor plan previews</h3><ul>${pl.map((p, i) => `<li><button type="button" data-fp="${i}" aria-label="Open floor plan ${i + 1} of ${pl.length}${p.cap ? ': ' + esc(p.cap) : ''}"><img src="${esc(p.thumb)}" alt="" loading="lazy" decoding="async"></button>${p.cap ? `<span>${esc(p.cap)}</span>` : ''}</li>`).join('')}</ul><p class="pd-note">Previews from the developer. We email the full plans on request.</p></div>` : ''}
          ${real ? `<div class="pd-sheet"><span class="pd-tile">${ico('sheet')}</span><div><h3>Price sheet</h3><p>${l.type === 'plot' ? 'Plot size, facing, frontage, khata and price' : 'Carpet area, facing, parking and price'} for a particular home come from the developer's current price sheet. We send it with every extra charge listed.</p>
            ${open ? `<button class="btn ghost" data-lead="price" ${pj} data-title="${esc(`Price sheet: ${l.name}`)}">Get the price sheet</button>` : ''}</div></div>`
          : `<p class="pd-note">${pl.length ? 'The drawing below is schematic. The floor plans above are the developer\'s own.' : 'Layouts are schematic until the developer\'s plans are reviewed.'}</p>
          <div class="cfg-tabs" role="group" aria-label="Home type">${l.units.map((u, i) => `<button data-u="${i}" aria-pressed="${!i}">${esc(u[0])}</button>`).join('')}</div>
          <div class="cfg" id="cfg"></div>`}
        </section>

        <section class="pd-sec" id="p-loc" aria-labelledby="p-loc-h">
          <h2 class="h-m" id="p-loc-h">The neighbourhood</h2>
          <p class="pd-loc2">${ico('pin')}<span>${esc(l.loc)}, ${esc(l.mm)}</span></p>
          <div class="locs">
            <div class="mapcol">${placeMap(l)}</div>
            <div class="commute">
              ${research.filter(([, xs]) => xs && xs.length).map(([k, xs]) => `<details class="xres"><summary>${k} <span class="mute">(${xs.length})</span></summary>${ul('xlist')(xs)}</details>`).join('')
                || '<p class="pd-note">Brickloop has not yet published its research on this location.</p>'}
              <details class="xres"><summary>Sources and verification</summary><p class="xp-proof">${esc(proof)}</p></details>
              <p class="pd-note">Tell us where you work or study, and an advisor times the drive at 9 am on a weekday.</p>
              <button class="lk" data-lead="callback" ${pj} data-title="Time my commute" data-msg="Please time the weekday morning commute from this home to my workplace.">Time my commute</button>
            </div>
          </div>
        </section>

        <section class="pd-sec" id="p-docs" aria-labelledby="p-docs-h">
          <h2 class="h-m" id="p-docs-h">Documents and enquiry</h2>
          <dl class="xdev"><div><dt>K-RERA registration</dt><dd>${rera || NK}</dd></div><div><dt>Last checked by Brickloop</dt><dd>${real ? val(checked) : 'Sample listing'}</dd></div></dl>
          ${l.rera ? '<p class="pd-note">Check the registration on the Karnataka RERA website before you pay anything.</p>' : ''}
          <div class="pd-know">
            ${open ? [['brochure', 'Brochure', bro, 'doc'], ['layout', 'Floor plans and layouts', lay, 'plan']].map(([k, t, st, i]) => `<div>${ico(i)}<h3>${t}</h3><p>${DOC[st][k === 'brochure' ? 'p' : 'pl']}</p>
              <button class="btn ghost" data-lead="brochure" data-doc="${k}" ${pj}>${k === 'brochure' ? DOC[st].b : DOC[st].bl}</button></div>`).join('') : ''}
            <div>${ico('chat')}<h3>Speak to an advisor</h3><p>Deciding on this home? An advisor weighs it against your budget, commute and needs, and tells you what is still open.</p>
              ${open ? `<button class="btn" data-lead="second_opinion" data-src="property" ${pj}>Ask for a second opinion</button>` : `<button class="btn" data-lead="callback" data-msg="${esc('Please call me about homes like ' + l.name + '.')}">Ask about similar homes</button>`}</div>
          </div>
          <p class="xtools"><a class="lk" href="#/yes-test/${esc(l.id)}">Take the YES Test</a> <a class="lk" href="#/true-cost/${esc(l.id)}">Work out the true cost</a>${open && wa ? ` <a class="lk wa" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp us</a>` : ''}</p>
        </section>
        <section class="xp-sec xp-said" id="p-said" data-project="${esc(l.id)}" aria-labelledby="p-said-h" hidden></section>
      </div>

      <aside class="xp-ask" id="p-ask" aria-labelledby="p-ask-h">
        <div class="xp-card">
          <h2 id="p-ask-h">${!open ? 'Not taking enquiries' : interest ? 'Notify me when EOIs open' : ls === 'eoi_open' ? 'Accepting EOIs now' : ls === 'eoi_closed' ? 'EOIs have closed' : esc(DOC[bro].b)}</h2>
          <p class="xp-cp">${!open ? 'Tell us what you liked about it and we will find similar homes.'
            : interest ? 'The developer has not opened official expressions of interest (EOIs) yet. We let you know when they open. Nothing is booked or paid, and no home is allocated.'
            : ls === 'eoi_open' ? `The developer is taking official EOIs${l.eoiCloses ? ' until ' + esc(fmtDay(l.eoiCloses)) : ''}. Request one and an advisor calls you to complete it with the developer. Nothing is allocated until the developer confirms.`
            : ls === 'eoi_closed' ? 'The developer’s EOI window has closed. An advisor can tell you what is still open in this project.'
            : esc(DOC[bro].p)}</p>
          ${window.BLLead ? window.BLLead.form(!open ? 'callback' : interest ? 'eoi_notify' : ls === 'eoi_open' ? 'eoi_request' : ls === 'eoi_closed' ? 'callback' : 'brochure',
              !open ? { title: false, lede: false, msg: 'Please call me about homes like ' + l.name + '.', page: 'property' }
              : { project: l.id, title: false, lede: false, page: 'property', doc: 'brochure', docState: bro, msg: ls === 'eoi_closed' ? 'Please call me about ' + l.name + '.' : '' }) : ''}
          ${open && ls !== 'eoi_closed' ? `<div class="xp-alt"><button class="btn ghost" data-lead="callback" ${pj} data-title="${esc('Speak to an advisor about ' + l.name)}" data-msg="${esc('Please call me about ' + l.name + '.')}">Speak to an advisor</button>
            ${interest || ls === 'eoi_open' ? '' : `<button class="lk" data-lead="site_visit" ${pj}>Book a site visit</button>`}</div>` : ''}
          ${ls === 'eoi_open' || interest ? '<p class="xp-more"><button type="button" class="lk" data-eoi>What is an EOI?</button></p>' : ''}
        </div>
      </aside>
      </div>
    </div>

    <section class="sec xp-others">
      <div class="wrap"><h2 class="h-l rv">More homes to consider</h2><div class="more cc-more">${others.map(o => ccard(o)).join('')}</div></div>
    </section>`;

    const drawUnit = i => {
      const open = l.enquiries !== false;
      const [nm, n, kind = 'flat'] = l.units[i];
      $$('.cfg-tabs button', v).forEach(b => b.setAttribute('aria-pressed', +b.dataset.u === i));
      $('#cfg').innerHTML = `<div class="planbox">${plan(nm, n, kind)}</div>
        <div class="unitcta"><h3>${esc(nm)}</h3><p>${kind === 'plot' ? 'Plot size, facing, frontage, khata and price' : 'Carpet area, facing, parking and price'} come from the developer's current price sheet. We send it with every extra charge listed.</p>
        ${open && !preLaunch(l) ? `<button class="btn" data-lead="price" data-project="${esc(l.id)}" data-unit="${esc(nm)}" data-title="${esc(`Price sheet: ${l.name}, ${nm}`)}">Get the price sheet</button>` : ''}</div>`;
    };
    $$('.cfg-tabs button', v).forEach(b => b.addEventListener('click', () => drawUnit(+b.dataset.u)));
    if ($('#cfg', v)) drawUnit(0);
    $$('[data-ph]', v).forEach(b => b.addEventListener('click', () => viewer(ph, +b.dataset.ph, l.name, b)));
    $$('[data-fp]', v).forEach(b => b.addEventListener('click', () => viewer(pl, +b.dataset.fp, l.name, b)));

    const subs = ['p-over', 'p-why', 'p-dev', 'p-homes', 'p-loc', 'p-docs'].filter(id => $('#' + id, v));
    if ('IntersectionObserver' in window) {
      const so = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) $$('.lnav nav button', v).forEach(b => b.classList.toggle('on', b.dataset.to === e.target.id)); }), { rootMargin: '-40% 0px -55% 0px' });
      subs.forEach(id => so.observe($('#' + id)));
    }
    observe(v);
    // Published testimonials linked to this home (BL-022); the slot stays hidden when there are none.
    if (window.BLClients) window.BLClients.prop();
    if (!l.preview) window.BLHooks && window.BLHooks.prop && window.BLHooks.prop(l, v);
  }

  /* ---------- Full-screen photo viewer: arrows, swipe, Escape to close ---------- */
  let lb, lbList = [], lbAt = 0, lbName = '', lbFrom = null;
  function viewer(list, start, name, from) {
    if (!lb) {
      document.body.insertAdjacentHTML('beforeend', `<dialog class="lbox" aria-label="Photo viewer">
        <div class="lbtop"><span class="lbn" aria-live="polite"></span><button type="button" class="lbx" data-lb="0">Close</button></div>
        <figure><img alt=""><figcaption></figcaption></figure>
        <button type="button" class="lbp" data-lb="-1" aria-label="Previous photo"><span aria-hidden="true">‹</span></button>
        <button type="button" class="lbq" data-lb="1" aria-label="Next photo"><span aria-hidden="true">›</span></button></dialog>`);
      lb = $('.lbox');
      lb.addEventListener('click', e => { const b = e.target.closest('[data-lb]'); if (!b) return; +b.dataset.lb ? show(lbAt + +b.dataset.lb) : lb.close(); });
      lb.addEventListener('keydown', e => { if (e.key === 'ArrowRight') show(lbAt + 1); if (e.key === 'ArrowLeft') show(lbAt - 1); });
      let x0 = null;
      lb.addEventListener('pointerdown', e => { x0 = e.clientX; });
      lb.addEventListener('pointerup', e => { if (x0 !== null && Math.abs(e.clientX - x0) > 45) show(lbAt + (e.clientX < x0 ? 1 : -1)); x0 = null; });
      lb.addEventListener('close', () => { document.documentElement.classList.remove('lbopen'); lbFrom && lbFrom.focus(); });
    }
    lbList = list; lbName = name; lbFrom = from;
    document.documentElement.classList.add('lbopen');
    lb.showModal();
    show(start);
  }
  function show(i) {
    const n = lbList.length; lbAt = (i + n) % n;
    const p = lbList[lbAt], img = $('img', lb);
    img.src = p.src; img.alt = p.cap || `${p.label || 'Photo'} ${lbAt + 1} of ${lbName}`;
    $('figcaption', lb).textContent = p.kind === 'floor_plan' ? p.label + (p.cap ? ': ' + p.cap : '') : p.cap;
    $('.lbn', lb).textContent = `${lbAt + 1} of ${n}`;
    $$('.lbp,.lbq', lb).forEach(b => { b.hidden = n < 2; });
    [1, -1].forEach(d => { const q = lbList[(lbAt + d + n) % n]; if (q) new Image().src = q.src; });
  }

  /* ---------- Share and search details for a property page (BL-020) ---------- */
  // Each home has its own address (#home/<id>). Its description, preview tags and structured data follow the page,
  // and are taken off again on every other page. The site keeps its noindex tag while it is under review.
  const DEFAULT_DESC = 'Brickloop Advisors helps you find, assess and buy a home in Bengaluru.';
  const metaTag = (attr, key) => {
    let m = document.head.querySelector(`meta[${attr}="${key}"]`);
    if (!m) { m = document.createElement('meta'); m.setAttribute(attr, key); m.dataset.bl020 = ''; document.head.appendChild(m); }
    return m;
  };
  // The tags written in index.html are the defaults every other page goes back to (BL-026).
  const OG_DEFAULT = {};
  ['og:title', 'og:url', 'og:image'].forEach(k => { const m = document.head.querySelector(`meta[property="${k}"]`); OG_DEFAULT[k] = m ? m.content : ''; });
  function setMeta(l, pageDesc) {
    const desc = l ? [
      `${l.sample === false ? '' : 'Sample listing. '}${l.name} by ${l.dev} in ${l.loc}, ${l.mm}.`,
      l.cfg ? l.cfg + '.' : '', l.priceKnown === false ? '' : `From ${l.price}.`, l.status && l.statusKnown !== false ? l.status + '.' : '',
      l.rera ? `K-RERA ${l.rera}.` : '',
    ].filter(Boolean).join(' ') : pageDesc || DEFAULT_DESC;
    metaTag('name', 'description').content = desc;
    const og = { 'og:title': l ? `${l.name}, ${l.loc}` : document.title || OG_DEFAULT['og:title'], 'og:description': desc, 'og:type': 'website',
      'og:url': l ? location.href.split('#')[0] + '#home/' + l.id : OG_DEFAULT['og:url'] || location.href.split('#')[0],
      // A home without a photo gets no preview picture (BL-020: no stand-in pictures); other pages use the site's own card.
      'og:image': l ? (l.photos && l.photos[0] ? l.photos[0].src : '') : OG_DEFAULT['og:image'] };
    Object.entries(og).forEach(([k, val]) => { const m = metaTag('property', k); val ? m.content = val : m.remove(); });
    let ld = document.getElementById('bl-ld');
    if (!l || l.sample !== false) { if (ld) ld.remove(); return; }
    if (!ld) { ld = document.createElement('script'); ld.type = 'application/ld+json'; ld.id = 'bl-ld'; document.head.appendChild(ld); }
    const data = { '@context': 'https://schema.org', '@type': 'Residence', name: l.name, description: desc, url: og['og:url'],
      address: { '@type': 'PostalAddress', addressLocality: l.loc, addressRegion: 'Karnataka', addressCountry: 'IN' } };
    if (l.photos && l.photos.length) data.image = l.photos.slice(0, 6).map(p => p.src);
    if (l.pin) data.geo = { '@type': 'GeoCoordinates', latitude: l.pin[0], longitude: l.pin[1] };
    ld.textContent = JSON.stringify(data).replace(/</g, '\\u003c');
  }

  /* ---------- Router: #home/p01 opens a property; any other hash is a place on the homepage ---------- */
  let current = '';
  // Moving between views jumps straight to the top; the page's own fade does the rest.
  const jump = f => { const r = document.documentElement, b = r.style.scrollBehavior; r.style.scrollBehavior = 'auto'; f(); r.style.scrollBehavior = b; };
  // The homepage search (#find) was replaced by The Brickloop selection (BL-002); old links land there.
  const HASH_ALIAS = { find: 'discover' };
  // The lifestyle stories moved into the Life Profile, which moved to Homes on 30 Dec and was taken off the customer site on
  // 1 Jan 2027 (the collections replace it). Old links to either land on All homes, and the address says so.
  const MOVED = { 'life-stories': 'life-profile' };
  const PROFILE = '#/homes';
  function route() {
    const moved = MOVED[location.hash.slice(1)] || location.hash.slice(1);
    if (moved === 'life-profile') { try { history.replaceState(history.state, '', PROFILE); } catch (e) { location.hash = PROFILE; return; } }
    const m = /^#home\/([a-z0-9-]+)$/.exec(location.hash), l = m && ((PREVIEW && PREVIEW.id === m[1] && PREVIEW) || byId(m[1]));
    if (!l || l !== PREVIEW) PREVIEW = null;
    const home = $('#home-view'), prop = $('#prop-view'), page = $('#page-view');
    const pg = location.hash.startsWith('#/') && window.BLPages;
    $$('#mainnav a').forEach(a => a.classList.toggle('on', !!pg && location.hash.startsWith(a.getAttribute('href').split('/').slice(0, 2).join('/'))));
    if (pg || (m && !l && window.BLPages)) {
      home.hidden = true; prop.hidden = true; page.hidden = false; current = '';
      document.title = window.BLPages.render(pg ? location.hash.slice(2) : 'missing-home', page) + ' · Brickloop Advisors';
      const lede = $('.phero .lede', page);
      setMeta(null, lede && lede.textContent.trim().length > 40 ? lede.textContent.trim().slice(0, 300) : '');
      jump(() => scrollTo(0, 0));
    } else if (l) {
      page.hidden = true;
      if (current !== l.id) {
        renderProp(l); current = l.id;
        if (l.preview) {
          prop.insertAdjacentHTML('afterbegin', `<div class="pvbar" role="note"><b>Preview.</b> Visitors cannot see this listing until a Super Admin publishes it. Forms on this page send nothing. <a class="lk" href="#/console/listings">Back to Listings</a></div>`);
          $$('[data-lead], [data-save], form [type=submit]', prop).forEach(b => { b.disabled = true; b.setAttribute('aria-disabled', 'true'); });
          current = '';  // draw again next time, so edits made in the console show
        }
      }
      home.hidden = true; prop.hidden = false;
      document.title = `${l.name}${l.sample === false ? '' : ', sample listing'} · Brickloop`;
      setMeta(l);
      jump(() => scrollTo(0, 0));
    } else {
      const wasProp = !prop.hidden || !page.hidden;
      prop.hidden = true; page.hidden = true; home.hidden = false; current = '';
      // BL-026: while the page scripts are still arriving, a shared link to a page lands here first; keep the homepage hidden then.
      const deepLink = /^#(\/|home\/)/.test(location.hash) && !window.BLPages;
      if (!deepLink && window.BLHero) window.BLHero(); // its picture waits while a shared link shows another page
      document.title = 'Brickloop Advisors · Bengaluru homes';
      setMeta(null);
      const id = HASH_ALIAS[location.hash.slice(1)] || MOVED[location.hash.slice(1)] || location.hash.slice(1), el = id && document.getElementById(id);
      if (el && wasProp) jump(() => el.id === 'top' ? scrollTo(0, 0) : el.scrollIntoView());
      else if (el) el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
      else if (wasProp) jump(() => scrollTo(0, 0));
    }
    if (home.hidden || !/^#(\/|home\/)/.test(location.hash) || window.BLPages) document.documentElement.classList.remove('deep');
    $('#mainnav').classList.remove('open'); $('.menu').setAttribute('aria-expanded', 'false');
    // The phone contact bar first draws before the listings are known; a shared #home/<id> link then
    // offered a general call back. Redraw it once the page is in place, so it books a visit to this home (BL-020).
    if (window.BLLead && window.BLLead.bar) window.BLLead.bar();
    grow();
  }

  /* ---------- Events ---------- */
  document.addEventListener('click', e => {
    const t = e.target;
    const retry = t.closest('[data-catalog-retry]');
    if (retry) { retry.disabled = true; location.reload(); return; }
    const to = t.closest('[data-to]');
    if (to) {
      const el = document.getElementById(to.dataset.to);
      if (!el) return;
      e.preventDefault();
      // Keyboard and screen reader users carry on from the section they asked for
      const focusOn = () => { const f = el.id === 'discover' && $('#sel-h'); if (f) f.focus({ preventScroll: true }); };
      // 1 Jan 2027: the menu's Homes link (#discover) on any other page (All homes, a project, the YES Test, About…).
      // The homes are on the homepage, which is hidden there, so scrolling to them did nothing. Go to the homepage first;
      // route() shows it and scrolls to the homes.
      if (el.closest('[hidden]')) {
        if (location.hash === '#' + el.id) { route(); requestAnimationFrame(focusOn); }
        else { addEventListener('hashchange', () => requestAnimationFrame(focusOn), { once: true }); location.hash = el.id; }
        return;
      }
      el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
      focusOn();
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && $('#mainnav').classList.contains('open')) {
      $('.menu').click(); $('.menu').focus();
    }
  });
  $('#mainnav').addEventListener('click', e => {
    if (e.target.closest('a') && $('#mainnav').classList.contains('open')) $('.menu').click();
  });
  $('.menu').addEventListener('click', e => { const o = $('#mainnav').classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', o); });
  addEventListener('hashchange', route);

  window.BLUI = { L, byId, preview, catalog, card, ccard, SUBTYPES, SUB, primaryOf, typeLabel, preLaunch, launchState, eoiLive, IMG_LABEL, shortLoc, cfgShort, DOC, docState, P, drawing, pic, withMedia, fileUrl, mb, esc, observe, grow, S, single, PAL, reduce, $, $$, typeName, redraw: () => { current = ''; } };
  window.BLRoute = route;
  renderHome();
  observe(document);
  route();
})();
