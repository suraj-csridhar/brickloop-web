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
  // signed-in team member's view of the page honest after an upload in the console. A render is always labelled.
  const KIND_NAME = { photo: 'Photo', render: 'Developer render', floor_plan: 'Floor plan', brochure: 'Brochure' };
  const withMedia = l => {
    const m = (l.media || []).filter(x => !x.review_state || x.review_state === 'approved');
    const img = x => ({
      src: fileUrl('listing-images', x.path), thumb: fileUrl('listing-images', x.thumb_path || x.path), cap: x.caption || '', w: x.width, h: x.height,
      kind: x.kind, render: x.kind === 'render', label: KIND_NAME[x.kind] || 'Photo',
    });
    const ordered = m.filter(x => x.kind !== 'brochure').sort((a, b) => a.position - b.position);
    l.photos = ordered.filter(x => x.kind === 'photo' || x.kind === 'render').map(img);
    l.plans = ordered.filter(x => x.kind === 'floor_plan').map(img);
    // BL-030: brochures are private files. The page only says one exists; it is sent by email on request.
    const b = m.find(x => x.kind === 'brochure');
    l.brochure = b ? { size: b.bytes ? mb(b.bytes) : '' } : null;
    return l;
  };

  /* ---------- BL-030: possession, from an explicit status ----------
     ready, expected (a year, with a month or a quarter if the developer confirmed one), tbc or not_applicable.
     No status means nobody has confirmed one yet, so it reads To be confirmed. Ready to move is never worked out from
     other words. One function gives every place the same wording: cards, Homes, Compare, the property page and the preview. */
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // A listing read from a database without the status columns: only the exact older form "Possession Dec 2028" counts,
  // and an empty plot is Not applicable, as the database change converts them. Everything else is To be confirmed.
  const legacyPossession = l => {
    const m = /^\s*Possession\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(20\d{2})\s*$/.exec(l.poss || '');
    if (m) return { possStatus: 'expected', possYear: +m[2], possMonth: MON.indexOf(m[1]) + 1, possQuarter: null };
    return { possStatus: !String(l.poss || '').trim() && l.type === 'plot' ? 'not_applicable' : null, possYear: null, possMonth: null, possQuarter: null };
  };
  const possession = l => {
    const x = 'possStatus' in l ? l : { ...l, ...legacyPossession(l) };
    const y = +x.possYear, mo = +x.possMonth, q = +x.possQuarter;
    if (x.possStatus === 'expected' && y >= 2000 && y <= 2100) {
      const when = mo >= 1 && mo <= 12 ? `${MON[mo - 1]} ${y}` : q >= 1 && q <= 4 ? `Q${q} ${y}` : String(y);
      // Sorts by the last month the date could mean
      const last = mo >= 1 && mo <= 12 ? mo : q >= 1 && q <= 4 ? q * 3 : 12;
      return { label: 'Expected possession', value: when, text: 'Expected ' + when, sort: y * 12 + last };
    }
    if (x.possStatus === 'ready') return { label: 'Possession', value: 'Ready to move', text: 'Ready to move', sort: 0 };
    if (x.possStatus === 'not_applicable') return { label: 'Possession', value: 'Not applicable', text: 'Not applicable', sort: 1e6 };
    return { label: 'Possession', value: 'To be confirmed', text: 'To be confirmed', sort: 2e6 };
  };
  const renderTag = p => p && p.render ? '<span class="mtag">Developer render</span>' : '';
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
    return c ? `<div class="plate photo"><img src="${esc(c.thumb)}" alt="" loading="lazy" decoding="async">${renderTag(c)}</div>`
      : `<div class="plate ${pal}">${draw ? draw() : homeDrawing(l)}</div>`;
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
  const prep = l => {
    const units = l.sample === false ? derive(l) : extra[l.id] || derive(l);
    const p = possession(l);
    // ps: the label, pb: the value, possText: both in a few words, possSort: for Earliest possession (BL-030)
    return withMedia({ ...l, ...units, ps: p.label, pb: p.value, possText: p.text, possSort: p.sort });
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

  /* ---------- Card ---------- */
  const PAL = ['gold', 'dawn', 'dusk'];
  const card = (l, size = l.size, i = 0) => `<article class="card ${size} rv">
    ${pic(l, PAL[i % 3])}
    <div class="body">
      <div class="meta">${l.featured || l.sample !== false ? `<span class="label">${[l.featured && 'Featured', l.sample !== false && 'Sample'].filter(Boolean).join(' · ')}</span>` : ''}<span>${esc(single[l.type])}</span></div>
      <h3>${esc(l.name)}</h3>
      <p class="loc">${esc(l.loc)}, ${esc(l.mm)}</p>
      <p class="cfgl">${esc(l.cb)} ${esc(l.cs)}</p>
      <dl><div><dt>${l.lifeQuote ? 'All-in' : 'From'}</dt><dd>${esc(l.price)}</dd></div><div><dt>${esc(l.ps)}</dt><dd>${esc(l.pb)}</dd></div></dl>
      <div class="foot"><span class="st">${l.statusKnown === false ? '' : esc(l.status) + ' · '}${esc(l.dev)}</span><span class="lk">View home</span></div>
    </div>
    <a class="cover" href="#home/${l.id}" aria-label="View ${esc(l.name)}, ${esc(l.loc)}"></a>
  </article>`;

  /* ---------- Home ---------- */
  const match = (l, f) => f === 'all' || l.type === f || l.tags.includes(f);
  const categoryHref = id => '#/homes?' + new URLSearchParams({ [['launch', 'ready'].includes(id) ? 'stage' : 'type']: id });
  // A home qualifies for The Brickloop Selection only when a Super Admin has featured it and written both notes.
  // Sample homes are never shown there, except in the bundled preview (previewOnly), where they carry the Sample label.
  const selection = list => list.filter(l => l.featured && l.why && l.compromise && (l.sample === false || BL.source === 'preview')).slice(0, 3);
  const priceWith = l => l.priceKnown === false ? esc(l.price) : `<span class="sel-q">From</span> ${esc(l.price)}`;
  const selCard = (l, i) => `<article class="card sel-card rv" data-id="${esc(l.id)}">
    ${pic(l, PAL[i % 3])}
    <div class="body">
      ${l.sample !== false ? '<div class="meta"><span class="label">Sample</span></div>' : ''}
      <h3>${esc(l.name)}</h3>
      <p class="loc">${esc(l.loc)}${l.mm ? ', ' + esc(l.mm) : ''}</p>
      <p class="cfgl">${esc(l.cfg || [l.cb, l.cs].filter(Boolean).join(' '))}</p>
      <p class="sel-price">${priceWith(l)}</p>
      <dl class="sel-notes"><div><dt>Why we selected it</dt><dd>${esc(l.why)}</dd></div><div><dt>The compromise</dt><dd>${esc(l.compromise)}</dd></div></dl>
      <div class="foot"><span class="lk">View home</span></div>
    </div>
    <a class="cover" href="#home/${esc(l.id)}" aria-label="View ${esc(l.name)}, ${esc(l.loc)}"></a>
  </article>`;
  function renderHome() {

    // Kinds of home with at least one published home. The homepage no longer shows them as a carousel; the footer
    // still lists them, and the full filters stay on Homes.
    const kinds = catalog.message ? [] : BL.categories.filter(c => L.some(l => match(l, c.id)));

    // The Brickloop Selection: up to three published homes from the editorial shortlist (featured, in the position a
    // Super Admin gave them; boot.js sorts them), each with both editorial notes written. Nothing fills a gap.
    const picks = selection(L);
    const box = $('#selHomes');
    box.innerHTML = picks.map(selCard).join('');
    box.hidden = !picks.length;
    box.dataset.count = picks.length;
    $('#selAll').hidden = !picks.length;
    const st = $('#catalog-status');
    if (!picks.length) {
      // A load failure keeps its own message and Retry. Otherwise the buyer is asked what they need.
      st.innerHTML = (BL.source === 'unavailable' ? `<p class="sel-err">${catalog.message} ${catalog.retry}</p>` : `<h3 class="sel-eh">We're preparing our next selection.</h3>`)
        + `<a class="sel-ec" href="#advisor" data-jump>Tell us what you need <span aria-hidden="true">→</span></a>`;
      st.hidden = false;
      $('#discover').classList.add('sel-none');
    } else { st.hidden = true; st.innerHTML = ''; $('#discover').classList.remove('sel-none'); }

    const hl = $('#homeLead');
    if (hl && window.BLLead) hl.innerHTML = window.BLLead.form('shortlist', { title: false, lede: false, alt: false, page: 'home' });

    $('#fHomes').innerHTML = kinds.length ? kinds.map(c => `<li><a href="${categoryHref(c.id)}">${esc(c.name)}</a></li>`).join('') : '<li><a href="#/contact">Speak to an advisor</a></li>';
    $('#fMarkets').innerHTML = BL.markets.map(m => `<li><a href="#/zones" data-zone="${esc(m)}">${esc(m)}</a></li>`).join('');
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
  /* ---------- BL-030: Email me the brochure ----------
     Shown only when the home has an approved brochure and takes enquiries. The visitor gives an email address and nothing
     else; a signed-in visitor's address is filled in. The Edge Function "brochure-request" emails a link that works for 7 days.
     Every answer is said as it is: nothing is called sent unless the email service took it. */
  const brochureBox = l => `<div class="bro" data-bro="${esc(l.id)}">
      <p class="bro-h"><b>Brochure</b>${l.brochure.size ? ` <span class="mute">PDF, ${esc(l.brochure.size)}</span>` : ''}</p>
      <button type="button" class="lk" data-bro-open aria-expanded="false" aria-controls="bro-f">Email me the brochure</button>
      <form class="bro-f" id="bro-f" novalidate hidden>
        <label class="inp"><span>Your email</span><input type="email" name="email" autocomplete="email" inputmode="email" maxlength="254" required aria-describedby="bro-use"></label>
        <label class="bro-hp" aria-hidden="true">Leave this empty<input name="website" tabindex="-1" autocomplete="off"></label>
        <button class="btn" type="submit">Email me the brochure</button>
        <p class="fine dk" id="bro-use">We use this address only to send this brochure. No account, no phone number and no marketing.</p>
        <p class="fine dk">Brochures can be out of date. For today's prices and which homes are still available, ask an advisor.</p>
        <p class="done" role="status" aria-live="polite" hidden></p>
      </form>
    </div>`;
  const BRO_SAYS = {
    sent: e => `Sent to ${e}. Look for an email from Brickloop. Its link works for 7 days.`,
    already_sent: e => `We emailed this brochure to ${e} in the last day. Check your inbox and spam folder. If it has not arrived, ask an advisor.`,
    sending: e => `The brochure is already on its way to ${e}. Check your inbox in a few minutes.`,
    rate_limited: () => 'Too many brochure requests just now. Please try again in an hour.',
    no_brochure: () => 'This brochure cannot be emailed right now. An advisor can help.',
    bad_email: () => 'Check the email address, for example name@example.com.',
    bad_request: () => 'Check the email address, for example name@example.com.',
    unavailable: () => 'We could not send the brochure just now, so nothing was sent. Please try again later.',
    failed: () => 'The email did not go through, so nothing was sent. Please try again.',
    error: () => 'Something went wrong, so nothing was sent. Please try again.',
    lost: () => 'We could not confirm whether the email went. Check your inbox in a few minutes, or try again.',
  };
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16)));
  async function session() {
    try { return window.BLDB ? (await window.BLDB.auth.getSession()).data.session : null; } catch (e) { return null; }
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-bro-open]'); if (!b) return;
    const f = $('#bro-f'), open = f.hidden;
    f.hidden = !open; b.setAttribute('aria-expanded', open);
    if (!open) return;
    const input = f.elements.email;
    input.focus();
    const s = await session();
    if (s && s.user && s.user.email && !input.value) input.value = s.user.email;
  });
  document.addEventListener('submit', async e => {
    const f = e.target.closest && e.target.closest('.bro-f'); if (!f) return;
    e.preventDefault();
    const box = f.closest('[data-bro]'), msg = $('.done', f), btn = $('button[type=submit]', f), input = f.elements.email;
    const say = (t, retry) => { msg.hidden = false; msg.textContent = t; btn.textContent = retry ? 'Try again' : 'Email me the brochure'; };
    const email = input.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) { say(BRO_SAYS.bad_email()); input.focus(); return; }
    if (btn.disabled || !CFG.url) return;
    // The same address again after a lost answer reuses the request id, so the reply says what really happened.
    if (f.dataset.ridFor !== email.toLowerCase()) { f.dataset.rid = uuid(); f.dataset.ridFor = email.toLowerCase(); }
    btn.disabled = true; btn.textContent = 'Sending…'; msg.hidden = true;
    const s = await session();
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 25000);
    let status = 'lost';
    try {
      const r = await fetch(CFG.url.replace(/\/+$/, '') + '/functions/v1/brochure-request', {
        method: 'POST', signal: ac.signal,
        headers: { 'Content-Type': 'application/json', apikey: CFG.key, Authorization: 'Bearer ' + (s && s.access_token ? s.access_token : CFG.key) },
        body: JSON.stringify({ project_id: box.dataset.bro, email, request_id: f.dataset.rid, website: f.elements.website.value }),
      });
      const j = await r.json().catch(() => ({}));
      status = BRO_SAYS[j && j.status] ? j.status : r.ok ? 'lost' : 'error';
    } catch (err) { status = 'lost'; } finally { clearTimeout(timer); }
    btn.disabled = false;
    // A definite failure gets a new request id, so trying again really tries again.
    if (['failed', 'unavailable', 'error'].includes(status)) delete f.dataset.ridFor;
    say(BRO_SAYS[status](email), ['failed', 'unavailable', 'error', 'lost'].includes(status));
    if (['sent', 'already_sent', 'sending'].includes(status)) btn.textContent = 'Send to another address';
  });

  function features(l) {
    const am = l.amenities || [], sp = l.specs || [];
    if (!am.length && !sp.length) return '';
    return `<section class="xp-sec" id="p-feat" aria-labelledby="p-feat-h">
          <h2 class="h-m" id="p-feat-h">${am.length && sp.length ? 'Amenities and specifications' : am.length ? 'Amenities' : 'Specifications'}</h2>
          <p class="xp-note">As listed for this project${l.checked && fmtDay(l.checked) ? `, checked ${esc(fmtDay(l.checked))}` : ''}. Confirm what applies to your home in the agreement.</p>
          ${am.length ? `<div class="xfeat">${sp.length ? '<h3 class="h-s">Amenities</h3>' : ''}<ul class="xam">${am.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
          ${sp.length ? `<div class="xfeat">${am.length ? '<h3 class="h-s">Specifications</h3>' : ''}<dl class="xspec">${sp.map(specRow).map(([k, d]) => `<div${k ? '' : ' class="one"'}>${k ? `<dt>${esc(k)}</dt>` : ''}<dd>${esc(d)}</dd></div>`).join('')}</dl></div>` : ''}
        </section>`;
  }
  // A real map where the listing has a pin; otherwise the schematic zone map, labelled as such.
  function placeMap(l) {
    if (!l.pin) return `<div class="mapbox">${map(l)}<span class="illus">Schematic, not to scale</span></div>`;
    const [la, lo] = l.pin, d = 0.012, f = n => n.toFixed(6);
    const src = `https://www.openstreetmap.org/export/embed.html?bbox=${f(lo - d)}%2C${f(la - d)}%2C${f(lo + d)}%2C${f(la + d)}&layer=mapnik&marker=${f(la)}%2C${f(lo)}`;
    return `<div class="mapbox mapreal"><iframe src="${src}" title="Map showing where ${esc(l.name)} is" loading="lazy" referrerpolicy="no-referrer"></iframe></div>
      <p class="mapopen"><a class="lk" href="https://www.google.com/maps/search/?api=1&amp;query=${f(la)}%2C${f(lo)}" target="_blank" rel="noopener">Open in Google Maps</a> <span class="mute">Map data © OpenStreetMap contributors</span></p>`;
  }

  /* ---------- Property view ---------- */
  function renderProp(l) {
    const others = L.filter(o => o.id !== l.id).sort((a, b) => (b.mm === l.mm) - (a.mm === l.mm)).slice(0, 3);
    const tn = single[l.type], ph = l.photos || [], n = ph.length, cover = ph[0], pl = l.plans || [];
    // A home that has stopped taking enquiries offers a call about similar homes instead
    const open = l.enquiries !== false, pj = `data-project="${esc(l.id)}"`;
    const visit = (cls, t) => open ? `<button class="${cls}" data-lead="site_visit" ${pj}>${t}</button>` : `<button class="${cls}" data-lead="callback" data-msg="${esc('Please call me about homes like ' + l.name + '.')}">Ask about similar homes</button>`;
    const v = $('#prop-view');
    // Photo mosaic: one large photo and up to two beside it. Every photo opens the full-screen viewer.
    const word = ph.some(p => p.render) ? (ph.every(p => p.render) ? 'renders' : 'images') : 'photos';
    const tile = (p, i, big) => `<button type="button" class="xg-${big ? 'big' : 'sm'}" data-ph="${i}" aria-label="Open ${p.render ? 'developer render' : 'photo'} ${i + 1} of ${n} full screen${p.cap ? ': ' + esc(p.cap) : ''}"><img src="${esc(big ? p.src : p.thumb)}"${big ? srcset(p) + ' sizes="(max-width:1023px) 100vw, 760px"' : ''} alt="" ${i ? 'loading="lazy"' : 'fetchpriority="high"'} decoding="async">${renderTag(p)}</button>`;
    const gallery = n ? `<div class="xg xg-${Math.min(n, 3)}">${tile(cover, 0, true)}${ph.slice(1, 3).map((p, i) => tile(p, i + 1, false)).join('')}
        ${n > 1 ? `<button type="button" class="xg-all" data-ph="0">See all ${n} ${word}</button>` : ''}</div>`
      : l.sample === false ? '' : `<div class="xg xg-1"><div class="xg-big plate gold">${homeDrawing(l, '(max-width: 1023px) 100vw, 760px')}</div></div>`;
    // Facts the listing does not state are left out, not shown as placeholders (BL-020).
    const real = l.sample === false, wa = window.BLLead ? window.BLLead.wa(window.BLLead.waText(l)) : '';
    const facts = [
      real ? ['Configuration', l.cfg] : ['Homes', `${l.cb} ${l.cs}`.trim()],
      [l.ps, l.pb],
      l.statusKnown !== false && l.status ? ['Status', l.status] : null,
      l.rera ? ['K-RERA', l.rera] : null,
    ].filter(x => x && x[1]);
    const feat = features(l);
    v.innerHTML = `
    <div class="lnav"><div class="in"><span class="nm">${esc(l.name)}</span>
      <nav aria-label="On this page"><button data-to="p-over">Overview</button><button data-to="p-homes">Homes</button>${feat ? '<button data-to="p-feat">Amenities</button>' : ''}<button data-to="p-assess">Assessment</button><button data-to="p-loc">Location</button></nav>
      ${open && wa ? `<a class="lk wa" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}${visit('btn go', 'Book a visit')}</div></div>

    <div class="wrap xp">
      <div class="xp-main">
        <section class="xp-top" id="p-over" aria-labelledby="p-h">
          <nav class="crumb" aria-label="Breadcrumb"><a href="#top">Home</a><span aria-hidden="true">/</span><a href="#/homes">All homes</a><span aria-hidden="true">/</span><span aria-current="page">${esc(l.name)}</span></nav>
          <div class="xp-head">
            <div><p class="eyebrow dk">${l.sample === false ? 'Listing' : 'Sample listing'} · ${esc(tn)}</p>
              <h1 class="xp-t" id="p-h">${esc(l.name)}</h1>
              <p class="xp-l">${esc(l.loc)}, ${esc(l.mm)} · By ${esc(l.dev)}</p></div>
            <p class="xp-price">${l.priceKnown === false ? `<b>${esc(l.price)}</b>` : `<span>From</span><b>${esc(l.price)}</b><small>${real ? 'Indicative price' : 'Indicative sample price'}</small>`}</p>
          </div>
          ${gallery}
          ${facts.length ? `<dl class="xp-facts" style="--n:${facts.length}">${facts.map(([k, d]) => `<div><dt>${esc(k)}</dt><dd>${esc(d)}</dd></div>`).join('')}</dl>` : ''}
          ${l.brochure && open ? brochureBox(l) : ''}
        </section>

        <section class="xp-sec" id="p-homes" aria-labelledby="p-homes-h">
          <h2 class="h-m" id="p-homes-h">${real ? 'Homes and prices' : 'Choose a home'}</h2>
          ${pl.length ? `<div class="xplans"><h3 class="h-s">Floor plans from the developer</h3><ul>${pl.map((p, i) => `<li><button type="button" data-fp="${i}" aria-label="Open floor plan ${i + 1} of ${pl.length} full screen${p.cap ? ': ' + esc(p.cap) : ''}"><img src="${esc(p.thumb)}" alt="" loading="lazy" decoding="async"></button>${p.cap ? `<span>${esc(p.cap)}</span>` : ''}</li>`).join('')}</ul></div>` : ''}
          ${real ? `<div class="unitcta">${l.cfg ? `<h3>${esc(l.cfg)}</h3>` : ''}<p>${l.type === 'plot' ? 'Plot size, facing, frontage, khata and price' : 'Carpet area, facing, parking and price'} come from the developer's current price sheet. We send it with every extra charge listed.</p>
            ${open ? `<button class="btn" data-lead="price" ${pj} data-title="${esc(`Price sheet: ${l.name}`)}">Get the price sheet</button>` : ''}</div>`
          : `<p class="xp-note">${esc(l.cfg)}. ${pl.length ? 'The drawing below is schematic. The floor plans above are the developer\'s own.' : 'Layouts are schematic until the developer\'s plans are reviewed.'}</p>
          <div class="cfg-tabs" role="group" aria-label="Home type">${l.units.map((u, i) => `<button data-u="${i}" aria-pressed="${!i}">${esc(u[0])}</button>`).join('')}</div>
          <div class="cfg" id="cfg"></div>`}
        </section>
        ${feat}

        <section class="xp-sec xp-assess" id="p-assess" aria-labelledby="p-assess-h">
          <p class="eyebrow dk">Brickloop assessment</p>
          <h2 class="h-m" id="p-assess-h">Brickloop Score, and what is still open</h2>
          <p class="xp-note">32 checks, each with a colour and how we know it, approved by a second person. <a class="lk" href="#/how-we-assess">How we assess</a></p>
          <p class="bl-after xtools"><a class="lk" href="#/yes-test/${esc(l.id)}">Take the YES Test for this home</a><a class="lk" href="#/compare/${esc(l.id)}">Compare it with other homes</a><a class="lk" href="#/true-cost/${esc(l.id)}">Work out the true cost</a></p>
          <div id="p-assess-body">${window.BLAssess ? '' : '<p class="pendb">Score pending</p>'}</div>
          ${open ? `<div class="acta"><p>Deciding on this home? An advisor can weigh this assessment against your budget, commute and needs.</p><button class="btn" data-lead="second_opinion" data-src="property" ${pj}>Ask for a second opinion</button></div>` : ''}
        </section>

        <section class="xp-sec" id="p-loc" aria-labelledby="p-loc-h">
          <h2 class="h-m" id="p-loc-h">Where it sits</h2>
          <div class="locs">
            <div class="mapcol">${placeMap(l)}</div>
            <div class="commute"><h3>How far is it, really?</h3><p>Tell us where you work or study. An advisor times the drive at 9 am on a weekday and tells you what it takes.</p>
              <button class="lk" data-lead="callback" ${pj} data-title="Time my commute" data-msg="Please time the weekday morning commute from this home to my workplace.">Time my commute</button>
            </div>
          </div>
        </section>
        <section class="xp-sec xp-said" id="p-said" data-project="${esc(l.id)}" aria-labelledby="p-said-h" hidden></section>
      </div>

      <aside class="xp-ask" id="p-ask" aria-labelledby="p-ask-h">
        <div class="xp-card">
          <h2 id="p-ask-h">${open ? `See ${esc(l.name)} in person` : 'Not taking enquiries'}</h2>
          <p class="xp-cp">${open ? 'An advisor confirms the time by phone and comes along with you.' : 'Tell us what you liked about it and we will find similar homes.'}</p>
          ${window.BLLead ? window.BLLead.form(open ? 'site_visit' : 'callback', open ? { project: l.id, title: false, lede: false, page: 'property' } : { title: false, lede: false, msg: 'Please call me about homes like ' + l.name + '.', page: 'property' }) : ''}
          ${l.eoi ? `<p class="xp-more">This launch is taking expressions of interest. <button type="button" class="lk" data-eoi>What is an EOI?</button></p>` : ''}
        </div>
      </aside>
    </div>

    <section class="sec xp-others">
      <div class="wrap"><h2 class="h-l rv">More homes to consider</h2><div class="more">${others.map((o, i) => card(o, 'm', i)).join('')}</div></div>
    </section>`;

    const drawUnit = i => {
      const open = l.enquiries !== false;
      const [nm, n, kind = 'flat'] = l.units[i];
      $$('.cfg-tabs button', v).forEach(b => b.setAttribute('aria-pressed', +b.dataset.u === i));
      $('#cfg').innerHTML = `<div class="planbox">${plan(nm, n, kind)}</div>
        <div class="unitcta"><h3>${esc(nm)}</h3><p>${kind === 'plot' ? 'Plot size, facing, frontage, khata and price' : 'Carpet area, facing, parking and price'} come from the developer's current price sheet. We send it with every extra charge listed.</p>
        ${open ? `<button class="btn" data-lead="price" data-project="${esc(l.id)}" data-unit="${esc(nm)}" data-title="${esc(`Price sheet: ${l.name}, ${nm}`)}">Get the price sheet</button>` : ''}</div>`;
    };
    $$('.cfg-tabs button', v).forEach(b => b.addEventListener('click', () => drawUnit(+b.dataset.u)));
    if ($('#cfg', v)) drawUnit(0);
    $$('[data-ph]', v).forEach(b => b.addEventListener('click', () => viewer(ph, +b.dataset.ph, l.name, b)));
    $$('[data-fp]', v).forEach(b => b.addEventListener('click', () => viewer(pl, +b.dataset.fp, l.name, b)));

    const subs = ['p-over', 'p-homes', 'p-feat', 'p-assess', 'p-loc'].filter(id => $('#' + id, v));
    if ('IntersectionObserver' in window) {
      const so = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) $$('.lnav nav button', v).forEach(b => b.classList.toggle('on', b.dataset.to === e.target.id)); }), { rootMargin: '-40% 0px -55% 0px' });
      subs.forEach(id => so.observe($('#' + id)));
    }
    if (window.BLAssess) window.BLAssess.prop(l, $('#p-assess-body', v));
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
    $('figcaption', lb).textContent = p.render || p.kind === 'floor_plan' ? p.label + (p.cap ? ': ' + p.cap : '') : p.cap;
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
  // The lifestyle stories moved into the Life Profile: old links to them land there, and the address says so.
  const MOVED = { 'life-stories': 'life-profile' };
  function route() {
    const moved = MOVED[location.hash.slice(1)];
    if (moved) { try { history.replaceState(history.state, '', '#' + moved); } catch (e) { /* the alias below still scrolls there */ } }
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
      e.preventDefault();
      const el = document.getElementById(to.dataset.to);
      if (el) {
        el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
        // Keyboard and screen reader users carry on from the section they asked for
        const f = el.id === 'discover' && $('#sel-h'); if (f) f.focus({ preventScroll: true });
      }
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

  window.BLUI = { L, byId, preview, catalog, card, drawing, pic, withMedia, fileUrl, mb, esc, observe, grow, S, single, PAL, reduce, $, $$, typeName, possession, redraw: () => { current = ''; } };
  window.BLRoute = route;
  renderHome();
  observe(document);
  route();
})();
