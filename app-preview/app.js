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
  const withMedia = l => {
    const m = l.media || [];
    l.photos = m.filter(x => x.kind === 'photo').sort((a, b) => a.position - b.position).map(x => ({
      src: fileUrl('listing-images', x.path), thumb: fileUrl('listing-images', x.thumb_path || x.path), cap: x.caption || '', w: x.width, h: x.height,
    }));
    const b = m.find(x => x.kind === 'brochure');
    if (b) {
      const href = fileUrl('listing-brochures', b.path), name = b.file_name || 'Brochure.pdf';
      l.brochure = { href, name, size: b.bytes ? mb(b.bytes) : '', dl: /^blob:/.test(href) ? href : href + '?download=' + encodeURIComponent(name) };
    } else l.brochure = null;
    return l;
  };
  const srcset = p => p.thumb === p.src ? '' : ` srcset="${esc(p.thumb)} 640w, ${esc(p.src)} 1600w"`;
  // The cover photo where there is one, otherwise the drawn scene
  const pic = (l, pal, draw) => {
    const c = l.photos && l.photos[0];
    return c ? `<div class="plate photo"><img src="${esc(c.thumb)}" alt="" loading="lazy" decoding="async"></div>`
      : `<div class="plate ${pal}">${draw ? draw() : S[l.scene]()}</div>`;
  };
  const typeName = id => (BL.categories.find(c => c.id === id) || {}).name || id;
  const single = { apartment: 'Apartment', villa: 'Villa', rowvilla: 'Row villa', villament: 'Villament', plot: 'Plotted development' };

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
  const L = BL.listings.map(l => {
    const pb = /Possession (.+)/.exec(l.poss);
    return withMedia({ ...l, ...(extra[l.id] || derive(l)), pb: pb ? pb[1] : (l.poss ? 'Ready' : 'Not applicable'), ps: pb ? 'Expected possession' : (l.poss || 'Plotted development') });
  });
  const byId = id => L.find(l => l.id === id);

  /* ---------- Reveal ---------- */
  let io;
  const observe = root => {
    const els = $$('.rv:not(.in)', root);
    if (reduce || !('IntersectionObserver' in window)) { els.forEach(e => e.classList.add('in')); return; }
    io = io || new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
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

  /* ---------- Card ---------- */
  const PAL = ['gold', 'dawn', 'dusk'];
  const card = (l, size = l.size, i = 0) => `<article class="card ${size} rv">
    ${pic(l, PAL[i % 3])}
    <div class="body">
      <div class="meta">${l.sample === false ? '' : '<span class="label">Sample</span>'}<span>${esc(single[l.type])}</span></div>
      <h3>${esc(l.name)}</h3>
      <p class="loc">${esc(l.loc)}, ${esc(l.mm)}</p>
      <p class="cfgl">${esc(l.cb)} ${esc(l.cs)}</p>
      <dl><div><dt>From</dt><dd>${esc(l.price)}</dd></div><div><dt>Possession</dt><dd>${esc(l.pb)}</dd></div></dl>
      <div class="foot"><span class="st">${esc(l.status)} · ${esc(l.dev)}</span><span class="lk">View home</span></div>
    </div>
    <a class="cover" href="#home/${l.id}" aria-label="View ${esc(l.name)}, ${esc(l.loc)}"></a>
  </article>`;

  /* ---------- Home ---------- */
  const match = (l, f) => f === 'all' || l.type === f || l.tags.includes(f);
  function renderHome() {

    $('#rail').innerHTML = BL.categories.map((c, ci) => {
      const n = L.filter(l => match(l, c.id)).length;
      return `<a class="tile" href="#/homes" data-hcat="${c.id}"><div class="plate ${PAL[ci % 3]}">${S[c.scene]()}</div><div class="tx"><h3>${esc(c.name)}</h3><p>${esc(c.note)}</p><span class="count lk">${n ? `${n} sample ${n === 1 ? 'home' : 'homes'}` : 'No sample homes yet'}</span></div></a>`;
    }).join('');

    const steps = [
      ['Who is building it?', 'Their delivery record, past projects and how they handled delays.', 'Developer', [61, 25]],
      ['Is the paperwork clean?', 'Title, approvals and the K-RERA registration, read line by line.', 'Approvals', [72, 87]],
      ['What will it really cost?', 'The price after charges, parking, GST and the payment plan, set against nearby homes.', 'Value', [64, 56]],
      ['Will the neighbourhood hold up?', 'Water, roads, flooding, schools and the commute, checked at the address.', 'Neighbourhood', [20, 70]],
    ];
    $('#steps').innerHTML = steps.map((s, i) => `<article class="qcard rv${i ? ' d' + i : ''}"><p class="n">0${i + 1}</p><h3>${s[0]}</h3><p>${s[1]}</p><div class="slot"><b aria-hidden="true">—</b><span>${s[2]} score<br><span class="mute">Published after review</span></span></div></article>`).join('');

    const lines = [
      ['World-class amenities.', 'Which ones are built, which are promised, and who pays to run them?'],
      ['Minutes from everything.', 'How long is the drive at 9 am on a weekday?'],
      ['Limited inventory. Book now.', 'What is actually left, and at what price?'],
    ];
    $('#vs').insertAdjacentHTML('beforeend', lines.map(([a, b]) => `<div class="row"><s>${a}</s><p>${b}</p></div>`).join(''));

    $('#fHomes').innerHTML = BL.categories.map(c => `<li><a href="#/homes" data-hcat="${c.id}">${esc(c.name)}</a></li>`).join('');
    $('#fMarkets').innerHTML = BL.markets.map(m => `<li><a href="#/neighbourhoods" data-zone="${esc(m)}">${esc(m)}</a></li>`).join('');
  }

  /* ---------- Search with grouped suggestions ---------- */
  function setupSearch() {
    const q = $('#q'), box = $('#sugg');
    let scope = 'all', items = [], act = -1;
    const index = [
      ...L.map(l => ({ g: 'Projects', t: l.name, s: l.loc, go: () => (location.hash = 'home/' + l.id) })),
      ...[...new Set(L.map(l => l.dev))].map(d => ({ g: 'Developers', t: d, s: L.filter(l => l.dev === d).length + ' sample', go: () => (location.hash = 'home/' + L.find(l => l.dev === d).id) })),
      ...[...new Set(L.map(l => l.loc))].map(c => ({ g: 'Locations', t: c, s: L.find(l => l.loc === c).mm, go: () => (location.hash = 'home/' + L.find(l => l.loc === c).id) })),
      ...BL.markets.map(m => ({ g: 'Micro-markets', t: m, s: `${L.filter(l => l.mm === m).length} sample`, go: () => showMarket(m) })),
    ];
    const close = () => { box.hidden = true; q.setAttribute('aria-expanded', 'false'); act = -1; };
    const draw = () => {
      const v = q.value.trim().toLowerCase();
      if (!v) return close();
      items = index.filter(i => (scope === 'all' || i.g === scope) && (i.t.toLowerCase().includes(v) || i.s.toLowerCase().includes(v))).slice(0, 12);
      const groups = [...new Set(items.map(i => i.g))];
      box.innerHTML = items.length ? groups.map(g => `<h4>${g}</h4>` + items.map((i, k) => i.g === g ? `<button role="option" data-k="${k}" class="${k === act ? 'act' : ''}">${esc(i.t)}<span>${esc(i.s)}</span></button>` : '').join('')).join('') : `<p>No sample matches for “${esc(q.value)}”.</p>`;
      box.hidden = false; q.setAttribute('aria-expanded', 'true');
    };
    q.addEventListener('input', () => { act = -1; draw(); });
    q.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!items.length) return; act = (act + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; draw(); }
      else if (e.key === 'Enter' && items.length) { e.preventDefault(); items[Math.max(act, 0)].go(); close(); }
      else if (e.key === 'Escape') close();
    });
    box.addEventListener('click', e => { const b = e.target.closest('button[data-k]'); if (b) { items[+b.dataset.k].go(); close(); } });
    document.addEventListener('click', e => { if (!e.target.closest('.box')) close(); });
    $$('.scopes button').forEach(b => b.addEventListener('click', () => { scope = b.dataset.scope; $$('.scopes button').forEach(x => x.setAttribute('aria-pressed', x === b)); draw(); q.focus(); }));
  }
  function showMarket(m) { window.BLPages && window.BLPages.filterHomes({ mm: m }); location.hash = '#/homes'; }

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

  /* ---------- Property view ---------- */
  function renderProp(l) {
    const others = L.filter(o => o.id !== l.id).sort((a, b) => (b.mm === l.mm) - (a.mm === l.mm)).slice(0, 3);
    const tn = single[l.type], ph = l.photos || [], n = ph.length, cover = ph[0];
    const v = $('#prop-view');
    v.innerHTML = `
    <div class="lnav"><div class="in"><span class="nm">${esc(l.name)}</span>
      <nav aria-label="On this page"><button data-to="p-over">Overview</button>${n ? '<button data-to="p-photos">Photos</button>' : ''}<button data-to="p-homes">Homes</button><button data-to="p-assess">Assessment</button><button data-to="p-loc">Location</button></nav>
      <button class="lk ask" data-to="p-ask">Ask about it</button></div></div>

    <section class="ph-hero" id="p-over">
      <div class="wrap">
        <a class="back" href="#/homes">All homes</a>
        <p class="eyebrow dk rv">${l.sample === false ? 'Listing' : 'Sample listing'} · ${esc(tn)}</p>
        <h1 class="h-hero rv d1">${esc(l.name).replace(/^(\S+)/, '<em>$1</em>')}.</h1>
        <p class="lede rv d2">${esc(l.loc)}, ${esc(l.mm)}. By ${esc(l.dev)}.</p>
        <div class="links rv d3"><button class="lk" data-to="p-homes">See the homes</button><button class="lk" data-to="p-assess">Read the assessment</button>${l.brochure ? `<a class="lk" href="${esc(l.brochure.dl)}" download="${esc(l.brochure.name)}" target="_blank" rel="noopener">Download the brochure${l.brochure.size ? ` <span class="mute">(PDF, ${l.brochure.size})</span>` : ''}</a>` : ''}</div>
      </div>
      <div style="padding:0 var(--pad)">${cover ? `<div class="frame photo" data-grow><img src="${esc(cover.src)}"${srcset(cover)} sizes="100vw" alt="${esc(cover.cap || 'Cover photo of ' + l.name)}" fetchpriority="high" decoding="async"></div>` : `<div class="frame plate gold" data-grow>${S.wide(l.type === 'apartment' && l.tags.includes('ready') ? 'ready' : l.type === 'apartment' && l.tags.includes('launch') ? 'launch' : l.type, 1600, 760)}</div>`}</div>
    </section>

    <section class="on-light" style="padding:clamp(40px,5vw,64px) 0 clamp(70px,8vw,110px)">
      <div class="wrap"><div class="specs rv">
        <div><span class="big">${esc(l.price)}</span><span class="sm">Indicative starting price</span></div>
        <div><span class="big">${esc(l.cb)}</span><span class="sm">${esc(l.cs)}</span></div>
        <div><span class="big">${esc(l.pb)}</span><span class="sm">${esc(l.ps)}</span></div>
        <div><span class="big" style="font-size:clamp(1.4rem,1rem + 1.4vw,2.25rem);padding-top:.35em">${esc(l.status)}</span><span class="sm">Status, to be checked against the K-RERA filing</span></div>
      </div></div>
    </section>


    ${n ? `<section class="sec dark" id="p-photos">
      <div class="wrap center">
        <h2 class="h-xl rv">See it for yourself.</h2>
        <p class="lede rv d1">${n === 1 ? 'One photo' : n + ' photos'}. Tap a photo to see it full screen.</p>
      </div>
      <div class="wrap"><div class="gal photos" tabindex="0" aria-label="Photos of ${esc(l.name)}">${ph.map((p, i) => `<figure class="rv${i < 3 && i ? ' d' + i : ''}"><button type="button" data-ph="${i}" aria-label="Open photo ${i + 1} of ${n} full screen"><img src="${esc(p.thumb)}"${srcset(p)} sizes="(max-width:1200px) 86vw, 1040px" alt="${esc(p.cap || 'Photo ' + (i + 1) + ' of ' + l.name)}" loading="${i < 2 ? 'eager' : 'lazy'}" decoding="async"></button>${p.cap ? `<figcaption>${esc(p.cap)}</figcaption>` : ''}</figure>`).join('')}</div></div>
    </section>` : `<section class="sec dark">
      <div class="wrap center">
        <h2 class="h-xl rv">See it from every side.</h2>
        <p class="lede rv d1">The same sample home at three times of day.</p>
      </div>
      <div class="wrap"><div class="gal" tabindex="0" aria-label="Gallery">
        <figure class="rv"><div class="plate dawn">${S.wide(l.type, 1600, 900)}</div><figcaption><b>Morning.</b> The home in its street.</figcaption></figure>
        <figure class="rv d1"><div class="plate gold">${S.wide(l.type, 1600, 900)}</div><figcaption><b>Golden hour.</b> Late light on the front.</figcaption></figure>
        <figure class="rv d2"><div class="plate dusk">${S.wide(l.type, 1600, 900)}</div><figcaption><b>Evening.</b> Lights on, as the street might feel.</figcaption></figure>
      </div></div>
    </section>`}

    <section class="sec ivory" id="p-homes">
      <div class="wrap">
        <div class="center"><h2 class="h-xl rv">Choose a home.</h2><p class="lede rv d1">${esc(l.cfg)}. Layouts here are schematic until the developer's plans are reviewed.</p></div>
        <div class="cfg-tabs rv" role="group" aria-label="Home type">${l.units.map((u, i) => `<button data-u="${i}" aria-pressed="${!i}">${esc(u[0])}</button>`).join('')}</div>
        <div class="cfg rv" id="cfg"></div>
      </div>
    </section>

    <section class="sec dark" id="p-assess">
      <div class="wrap">
        <div class="center"><p class="eyebrow rv">Brickloop assessment</p><h2 class="h-xl rv d1">Our view, once<br>the review is done.</h2><p class="lede rv d2">Six checks, each published with its label. <a class="lk" href="#/how-we-assess">How we assess</a></p></div>
        <div class="scale rv" aria-label="Recommendation scale, no recommendation yet"><div>PROCEED</div><div>PROCEED WITH CONDITIONS</div><div>HOLD</div><div>DECLINE</div></div>
        <p class="scale-cap rv">No recommendation yet. It is published after review.</p>
        <div class="ev">${[
          ['Title and land records', 'Ownership chain and encumbrances'],
          ['Approvals and K-RERA registration', 'Plan sanction, registration and filed dates'],
          ['Developer delivery record', 'Past projects and how delays were handled'],
          ['Construction and quality', 'Progress against the filed schedule'],
          ['Price against nearby homes', 'All-in cost compared with recent deals'],
          ['Water, access and flooding', 'Checked at the address, in season'],
        ].map(([a, b]) => `<div class="r rv"><div><h3>${a}</h3><p>${b}</p></div><span class="pend">PENDING</span></div>`).join('')}</div>
        <div class="why"><div class="rv"><h3>Reasons to proceed</h3><p>Published after review.</p></div><div class="rv d1"><h3>Reasons to pause</h3><p>Published after review.</p></div></div>
      </div>
    </section>

    <section class="sec" id="p-loc">
      <div class="wrap">
        <div class="center"><h2 class="h-xl rv">Where it sits.</h2><p class="lede rv d1">${esc(l.loc)}, ${esc(l.mm)}.</p></div>
        <div class="locs">
          <div class="mapbox rv">${map(l)}<span class="illus">Schematic, not to scale</span></div>
          <div class="rv d1"><h3 class="h-m">Distances to be measured, not guessed.</h3><p class="mute">Until they are checked at the address:</p>
            <table class="dist"><tbody>${['Nearest metro station', 'Kempegowda International Airport', 'Your workplace', 'Schools within 3 km'].map(t => `<tr><td>${t}</td><td><span class="tbc">To be confirmed</span></td></tr>`).join('')}</tbody></table>
          </div>
        </div>
      </div>
    </section>

    <section class="sec ivory" id="p-ask">
      <div class="wrap center">
        <h2 class="h-xl rv">Ask about ${esc(l.name)}.</h2>
        <p class="lede rv d1">Get a second opinion before making one of life's biggest property decisions.</p>
        <form class="form rv d2" data-form novalidate>
          <div class="two"><label class="inp"><span>Your name</span><input name="name" autocomplete="name" required></label><label class="inp"><span>Mobile number</span><input name="mobile" type="tel" inputmode="tel" autocomplete="tel" required pattern="[0-9+ ]{10,15}"></label></div>
          <label class="consent"><input type="checkbox" name="consent" required><span>I agree that Brickloop may call or message me about this home. <span class="ph">[Consent wording to be approved]</span></span></label>
          <button class="btn" type="submit">Speak to an Advisor</button>
          <p class="done" role="status" hidden></p>
        </form>
      </div>
    </section>

    <section class="sec">
      <div class="wrap"><h2 class="h-l rv">More homes to consider.</h2><div class="more">${others.map((o, i) => card(o, 'm', i)).join('')}</div></div>
    </section>`;

    const drawUnit = i => {
      const [nm, n, kind = 'flat'] = l.units[i];
      $$('.cfg-tabs button', v).forEach(b => b.setAttribute('aria-pressed', +b.dataset.u === i));
      $('#cfg').innerHTML = `<div class="planbox">${plan(nm, n, kind)}</div>
        <div><h3>${esc(nm)}.</h3><table><tbody>
          <tr><th>Carpet area</th><td><span class="tbc">To be confirmed</span></td></tr>
          <tr><th>Indicative price</th><td><span class="tbc">To be confirmed</span></td></tr>
          <tr><th>${kind === 'plot' ? 'Facing and frontage' : 'Facing options'}</th><td><span class="tbc">To be confirmed</span></td></tr>
          <tr><th>${kind === 'plot' ? 'Khata and approvals' : 'Car parking'}</th><td><span class="tbc">To be confirmed</span></td></tr>
        </tbody></table><div class="links" style="justify-content:flex-start"><button class="lk" data-to="p-ask">Ask about this home</button></div></div>`;
    };
    $$('.cfg-tabs button', v).forEach(b => b.addEventListener('click', () => drawUnit(+b.dataset.u)));
    drawUnit(0);
    $$('[data-ph]', v).forEach(b => b.addEventListener('click', () => viewer(ph, +b.dataset.ph, l.name, b)));

    const subs = ['p-over', ...(n ? ['p-photos'] : []), 'p-homes', 'p-assess', 'p-loc'];
    if ('IntersectionObserver' in window) {
      const so = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) $$('.lnav nav button', v).forEach(b => b.classList.toggle('on', b.dataset.to === e.target.id)); }), { rootMargin: '-40% 0px -55% 0px' });
      subs.forEach(id => so.observe($('#' + id)));
    }
    observe(v);
    window.BLHooks && window.BLHooks.prop && window.BLHooks.prop(l, v);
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
    img.src = p.src; img.alt = p.cap || `Photo ${lbAt + 1} of ${lbName}`;
    $('figcaption', lb).textContent = p.cap;
    $('.lbn', lb).textContent = `${lbAt + 1} of ${n}`;
    $$('.lbp,.lbq', lb).forEach(b => { b.hidden = n < 2; });
    [1, -1].forEach(d => { const q = lbList[(lbAt + d + n) % n]; if (q) new Image().src = q.src; });
  }

  /* ---------- Router: #home/p01 opens a property; any other hash is a place on the homepage ---------- */
  let current = '';
  function route() {
    const m = /^#home\/([a-z0-9-]+)$/.exec(location.hash), l = m && byId(m[1]);
    const home = $('#home-view'), prop = $('#prop-view'), page = $('#page-view');
    const pg = location.hash.startsWith('#/') && window.BLPages;
    $$('#mainnav a').forEach(a => a.classList.toggle('on', !!pg && location.hash.startsWith(a.getAttribute('href').split('/').slice(0, 2).join('/'))));
    if (pg) {
      home.hidden = true; prop.hidden = true; page.hidden = false; current = '';
      document.title = window.BLPages.render(location.hash.slice(2), page) + ' · Brickloop prototype';
      scrollTo(0, 0);
    } else if (l) {
      page.hidden = true;
      if (current !== l.id) { renderProp(l); current = l.id; }
      home.hidden = true; prop.hidden = false;
      document.title = `${l.name}${l.sample === false ? '' : ', sample listing'} · Brickloop`;
      scrollTo(0, 0);
    } else {
      const wasProp = !prop.hidden || !page.hidden;
      prop.hidden = true; page.hidden = true; home.hidden = false; current = '';
      document.title = 'Brickloop homepage, Apple-style prototype';
      const id = location.hash.slice(1), el = id && document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: wasProp || reduce ? 'auto' : 'smooth' });
      else if (wasProp) scrollTo(0, 0);
    }
    $('#mainnav').classList.remove('open'); $('.menu').setAttribute('aria-expanded', 'false');
    grow();
  }

  /* ---------- Events ---------- */
  document.addEventListener('click', e => {
    const t = e.target;
    const to = t.closest('[data-to]');
    if (to) { e.preventDefault(); const el = document.getElementById(to.dataset.to); el && el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }); }
    const r = t.closest('[data-rail]');
    if (r) { const rail = $('#rail'); rail.scrollBy({ left: +r.dataset.rail * rail.clientWidth * 0.8, behavior: reduce ? 'auto' : 'smooth' }); }
  });
  $('#rail').addEventListener('scroll', () => {
    const rail = $('#rail'), [p, n] = $$('[data-rail]');
    p.disabled = rail.scrollLeft < 4; n.disabled = rail.scrollLeft + rail.clientWidth > rail.scrollWidth - 4;
  }, { passive: true });
  $('.menu').addEventListener('click', e => { const o = $('#mainnav').classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', o); });
  document.addEventListener('submit', e => {
    const fm = e.target.closest('[data-form]'); if (!fm) return;
    e.preventDefault();
    const done = $('.done', fm), bad = [...fm.elements].find(x => x.willValidate && !x.checkValidity());
    done.hidden = false;
    if (bad) { done.textContent = bad.type === 'checkbox' ? 'Please tick the consent box to continue.' : bad.name === 'mobile' ? 'Please enter a 10-digit mobile number.' : 'Please add your name.'; bad.focus(); return; }
    done.textContent = 'Prototype only: nothing was sent. On the live site this request reaches a Brickloop advisor.';
  });
  addEventListener('hashchange', route);

  window.BLUI = { L, byId, card, pic, withMedia, fileUrl, mb, esc, observe, grow, S, single, PAL, reduce, $, $$, typeName, redraw: () => { current = ''; } };
  window.BLRoute = route;
  renderHome();
  setupSearch();
  observe(document);
  $('[data-rail="-1"]').disabled = true;
  route();
})();
