/* Brickloop full-site prototype: the pages beyond the homepage and property page.
   Routes start with #/ (for example #/homes). All listings are invented samples;
   every page marks draft copy and placeholders that need Brickloop's verified text. */
(() => {
  const U = window.BLUI, { L, byId, catalog, esc, observe, grow, S, single, $, $$, reduce } = U;
  const PAL = ['gold', 'dawn', 'dusk'];
  // QA 23 Dec (BL-QA-009): internal review notes are not shown to visitors. Calls stay in the code as markers of copy that
  // Brickloop still has to approve (listed in docs/QA-2026-12-23.md); they render nothing.
  const draft = () => '';

  // Numbers from the sample price labels, for filtering and sorting only
  const lakh = p => { const m = /([\d.]+)\s*(Cr|L)/.exec(p); return m ? +m[1] * (m[2] === 'Cr' ? 100 : 1) : 0; };
  const possKey = l => { const m = /(\w{3}) (\d{4})/.exec(l.poss || ''); return m ? +m[2] * 12 + 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m[1]) / 3 : 0; };

  /* ================= Compare tray (shared by Homes and Compare) ================= */
  const cmp = [];
  function tray() {
    let t = $('#cmpTray');
    if (!t) { t = document.createElement('div'); t.id = 'cmpTray'; t.className = 'tray'; t.setAttribute('role', 'region'); t.setAttribute('aria-label', 'Compare homes'); document.body.appendChild(t); }
    const onPage = location.hash.startsWith('#/homes');
    t.hidden = !cmp.length || !onPage;
    t.innerHTML = `<div class="in"><span class="tl">Compare <b>${cmp.length}</b> of 3</span>
      <div class="picks">${cmp.map(id => `<button data-uncmp="${id}" aria-label="Remove ${esc(byId(id).name)}">${esc(byId(id).name)}<i aria-hidden="true">×</i></button>`).join('')}</div>
      <a class="btn" href="#/compare/${cmp.join(',')}" ${cmp.length < 2 ? 'aria-disabled="true" data-off' : ''}>${cmp.length < 2 ? 'Pick one more' : 'Compare now'}</a></div>`;
    $$('[data-cmp]').forEach(b => { const on = cmp.includes(b.dataset.cmp); b.setAttribute('aria-pressed', on); b.textContent = on ? 'Added' : 'Compare'; });
  }

  /* ================= Shared bits ================= */
  const hero = (eyebrow, title, lede, cls = '', illustration = '') => `<section class="phero ${cls}"><div class="wrap">
      ${illustration ? U.drawing(illustration, '', '(max-width: 640px) 120px, 270px') : ''}<nav class="crumb rv" aria-label="Breadcrumb"><a href="#top">Home</a><span aria-hidden="true">/</span><span aria-current="page">${eyebrow}</span></nav><h1 class="h-hero rv d1">${title}</h1>${lede ? `<p class="lede rv d2">${lede}</p>` : ''}</div></section>`;
  const hcard = (l, i) => `<article class="card m hc rv">
    ${U.pic(l, PAL[i % 3])}
    <div class="body">
      <div class="meta">${l.featured || l.sample !== false ? `<span class="label">${[l.featured && 'Featured', l.sample !== false && 'Sample'].filter(Boolean).join(' · ')}</span>` : ''}<span>${esc(single[l.type])}</span></div>
      <h3>${esc(l.name)}</h3>
      <p class="loc">${esc(l.loc)}, ${esc(l.mm)}</p>
      <p class="cfgl">${esc(l.cb)} ${esc(l.cs)}</p>
      <dl><div><dt>From</dt><dd>${esc(l.price)}</dd></div><div><dt>Possession</dt><dd>${esc(l.pb)}</dd></div></dl>
      <div class="foot"><span class="btns">${window.BLSaved ? window.BLSaved.button(l) : ''}<button class="cmp" data-cmp="${l.id}" aria-pressed="false">Compare</button>${l.eoi ? `<button class="cmp eoib" type="button" data-eoi aria-label="EOI: what it is and how it works">EOI</button>` : ''}</span><span class="lk">View home</span></div>
    </div>
    <a class="cover" href="#home/${l.id}" aria-label="View ${esc(l.name)}, ${esc(l.loc)}"></a>
  </article>`;
  const hrow = (l, i) => `<article class="hrow rv">
    ${U.pic(l, PAL[i % 3])}
    <div class="nm"><span class="label">${l.featured ? 'Featured · ' : ''}${l.sample === false ? '' : 'Sample · '}${esc(single[l.type])}</span><h3>${esc(l.name)}</h3><p>${esc(l.loc)}, ${esc(l.mm)}</p></div>
    <div class="kv"><span>Homes</span><b>${esc(l.cb)} ${esc(l.cs)}</b></div>
    <div class="kv"><span>From</span><b>${esc(l.price)}</b></div>
    <div class="kv"><span>Possession</span><b>${esc(l.pb)}</b></div>
    <div class="act"><span class="btns">${window.BLSaved ? window.BLSaved.button(l) : ''}<button class="cmp" data-cmp="${l.id}" aria-pressed="false">Compare</button>${l.eoi ? `<button class="cmp eoib" type="button" data-eoi aria-label="EOI: what it is and how it works">EOI</button>` : ''}</span><span class="lk">View</span></div>
    <a class="cover" href="#home/${l.id}" aria-label="View ${esc(l.name)}"></a>
  </article>`;
  const cta = (t = 'Want a second pair of eyes on a home?', o = {}) => `<section class="pstrip"><div class="wrap"><p>${t}</p>
      <div class="links"><button class="btn" data-lead="${o.intent || 'callback'}"${o.msg ? ` data-msg="${esc(o.msg)}"` : ''}${o.title ? ` data-title="${esc(o.title)}"` : ''}>${o.button || 'Get a call back'}</button><a class="lk" href="${esc(window.BLLead ? window.BLLead.wa() : 'https://wa.me/916362880197')}" target="_blank" rel="noopener">WhatsApp us</a><a class="lk" href="tel:+916362880197">+91 63628 80197</a></div></div></section>`;

  function catalogPage(v, name, message = catalog.message, actions = catalog.retry) {
    v.innerHTML = hero(name, message, '') +
      (actions ? `<section class="sec"><div class="wrap center">${actions}</div></section>` : '') +
      cta('Tell us what you’re looking for.', { intent: 'shortlist', button: 'Get a shortlist' });
    return name;
  }

  /* ================= Homes ================= */
  const H = {};
  // Brickloop's shortlist, a view of the Homes page. Only the sample shortlist exists so far, so the switch
  // appears only while those sample homes are listed; with real listings it stays hidden instead of showing 0.
  const SHORT = ['p02', 'p03', 'p04', 'p05'].filter(id => byId(id) && byId(id).sample !== false);
  const NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];
  const bands = [['', 'Any budget'], ['0-100', 'Under ₹1 Cr'], ['100-200', '₹1 to 2 Cr'], ['200-400', '₹2 to 4 Cr'], ['400-99999', 'Above ₹4 Cr']];
  const stats = [['', 'Any stage'], ['launch', 'Pre-launch or new launch'], ['uc', 'Under construction'], ['ready', 'Ready to move']];
  const types = [['all', 'All'], ['apartment', 'Apartments'], ['villa', 'Villas'], ['rowvilla', 'Row villas'], ['villament', 'Villaments'], ['plot', 'Plots']];
  const sorts = [['featured', 'Featured'], ['plo', 'Price, low to high'], ['phi', 'Price, high to low'], ['poss', 'Earliest possession']];
  const areas = [['', 'All of Bengaluru'], ...window.BL.markets.map(m => [m, m])];
  const homeFilters = [
    ['type', 'type', types], ['mm', 'area', areas], ['band', 'budget', bands], ['status', 'stage', stats],
    ['sort', 'sort', sorts], ['view', 'view', [['list'], ['grid']]], ['list', 'list', [['all'], ['short']]],
  ];
  const homeSelects = { hmm: 'mm', hband: 'band', hstat: 'status', hsort: 'sort' };
  function readHomeFilters(query) {
    const params = new URLSearchParams(query);
    homeFilters.forEach(([key, name, options]) => {
      const value = params.get(name);
      H[key] = options.some(([option]) => option === value) ? value : options[0][0];
    });
    H.q = (params.get('q') || '').slice(0, 100);
    if (!SHORT.length) H.list = 'all';
  }
  function updateHomeFilters(change) {
    Object.assign(H, change);
    const params = new URLSearchParams();
    homeFilters.forEach(([key, name, options]) => { if (H[key] !== options[0][0]) params.set(name, H[key]); });
    if (H.q.trim()) params.set('q', H.q.trim());
    const query = params.toString();
    history.replaceState(history.state, '', '#/homes' + (query ? '?' + query : ''));
    drawHomes();
  }
  const sel = (id, label, opts, v) => `<label class="sel"><span>${label}</span><select id="${id}">${opts.map(([k, t]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
  function homesList() {
    let list = L.filter(l => (H.list === 'all' || SHORT.includes(l.id)) && (H.type === 'all' || l.type === H.type) && (!H.mm || l.mm === H.mm));
    const terms = H.q.toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length) list = list.filter(l => {
      const text = [l.name, l.dev, l.loc, l.mm, l.rera].join(' ').toLowerCase();
      return terms.every(term => text.includes(term));
    });
    if (H.band) { const [a, b] = H.band.split('-').map(Number); list = list.filter(l => lakh(l.price) >= a && lakh(l.price) < b); }
    if (H.status === 'launch') list = list.filter(l => l.tags.includes('launch'));
    if (H.status === 'ready') list = list.filter(l => l.tags.includes('ready'));
    if (H.status === 'uc') list = list.filter(l => l.tags.includes('uc') || /Under construction|New launch/.test(l.status));
    if (H.sort === 'plo') list.sort((a, b) => lakh(a.price) - lakh(b.price));
    if (H.sort === 'phi') list.sort((a, b) => lakh(b.price) - lakh(a.price));
    if (H.sort === 'poss') list.sort((a, b) => (possKey(a) || 0) - (possKey(b) || 0));
    return list;
  }
  function drawHomes() {
    const list = homesList(), box = $('#hres');
    Object.entries(homeSelects).forEach(([id, key]) => { $('#' + id).value = H[key]; });
    $$('#htype button').forEach(b => b.setAttribute('aria-pressed', b.dataset.ht === H.type));
    $$('#hview button').forEach(b => b.setAttribute('aria-pressed', b.dataset.hv === H.view));
    $$('#hlist button').forEach(b => b.setAttribute('aria-pressed', b.dataset.hl === H.list));
    if ($('#hq').value !== H.q) $('#hq').value = H.q;
    $('#hshort').hidden = H.list !== 'short';
    $('#heoi').hidden = !list.some(l => l.eoi);
    $('#hcount').textContent = catalog.count(list);
    const on = (H.type !== 'all') + !!H.mm + !!H.band + !!H.status;
    $('#hfn').textContent = on ? ` · ${on} on` : '';
    box.className = H.view === 'grid' ? 'hgrid' : 'hlist';
    box.innerHTML = list.length ? list.map(H.view === 'grid' ? hcard : hrow).join('') : `<p class="empty">No homes match these filters. <button class="lk" data-hreset>Clear filters</button> <button class="lk" data-lead="shortlist">Ask us to look for you</button></p>`;
    observe(box); tray();
  }
  // While scrolling the list, only the search row stays pinned under the site bar (wider screens with room for it).
  // Once the filter rows have scrolled away, a Filters button in that row brings them back into view.
  let unstick = null;
  function stickBar() {
    if (unstick) unstick();
    const bar = $('#hstick'), fil = $('#hfil'), btn = $('#hfbtn');
    let raf = 0;
    const check = () => {
      raf = 0;
      if (!document.contains(bar)) return unstick && unstick();
      const pinned = getComputedStyle(bar).position === 'sticky';
      const barBox = bar.getBoundingClientRect(), filBox = fil.getBoundingClientRect();
      const stuck = pinned && filBox.top < barBox.bottom - 1;
      bar.classList.toggle('stuck', stuck);
      btn.hidden = !(pinned && filBox.bottom <= barBox.bottom + 1);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(check); };
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll);
    unstick = () => { removeEventListener('scroll', onScroll); removeEventListener('resize', onScroll); unstick = null; };
    check();
  }
  function homes(v, query) {
    if (catalog.message) return catalogPage(v, 'All homes');
    readHomeFilters(query);
    v.innerHTML = hero('All homes', 'Every home, <em>looked at twice.</em>', `Filter by type, area, budget and stage. Pick up to three to compare side by side.`) + `
    <div class="wrap hsaved"><a class="lk" href="#/saved">Saved homes <i data-saved-count${window.BLSaved && window.BLSaved.ids().length ? '' : ' hidden'}>${window.BLSaved && window.BLSaved.ids().length || ''}</i></a></div>
    <div class="hzone">
    <div class="hbar"><div class="wrap">
      ${SHORT.length ? `<div class="hlist-tog" id="hlist" role="group" aria-label="Show"><button data-hl="short" aria-pressed="false">Our shortlist <i>${SHORT.length}</i></button><button data-hl="all" aria-pressed="true">All homes <i>${L.length}</i></button></div>` : ''}
      <p class="hshort" id="hshort" hidden><span class="eyebrow dk">The shortlist</span> Homes worth <em>a closer look.</em> ${NUM[SHORT.length] || SHORT.length} we would see first.</p>
    </div></div>
    <div class="hstick" id="hstick"><div class="wrap">
      <label class="sel home-search"><span>Search homes</span><input type="search" id="hq" maxlength="100" aria-controls="hres" placeholder="Project, locality, developer or RERA number"></label>
      <button type="button" class="hfbtn" id="hfbtn" data-hfil aria-controls="hfil" hidden>Filters<i id="hfn"></i></button>
    </div></div>
    <div class="hbar hfil" id="hfil"><div class="wrap">
      <div class="filters" id="htype" role="group" aria-label="Type">${types.map(([k, t]) => `<button data-ht="${k}" aria-pressed="${k === H.type}">${t}</button>`).join('')}</div>
      <div class="hsel">
        ${sel('hmm', 'Area', areas, H.mm)}
        ${sel('hband', 'Budget', bands, H.band)}
        ${sel('hstat', 'Stage', stats, H.status)}
        ${sel('hsort', 'Sort', sorts, H.sort)}
        <div class="hview" id="hview" role="group" aria-label="View"><button data-hv="grid" aria-pressed="true">Grid</button><button data-hv="list" aria-pressed="false">List</button></div>
      </div>
      <p class="hcount"><span id="hcount" role="status"></span> · Prices are indicative.</p>
      <p class="eoinote" id="heoi" hidden>Some pre-launch and new-launch homes here take expressions of interest (EOIs) before they open to the public. <button type="button" class="lk" data-eoi>What is an EOI?</button></p>
    </div></div>
    <section class="sec hsec"><div class="wrap"><h2 class="sr">Listed homes</h2><div id="hres"></div></div></section>
    </div>` + cta('Not seeing the right home? Tell us your budget and area.', { intent: 'shortlist', button: 'Get a shortlist' });
    $('#hq').addEventListener('input', e => updateHomeFilters({ q: e.target.value }));
    Object.entries(homeSelects).forEach(([id, key]) => $('#' + id).addEventListener('change', e => updateHomeFilters({ [key]: e.target.value })));
    drawHomes();
    stickBar();
    return 'All homes';
  }

  /* ================= Compare ================= */
  function compare(v, arg) {
    if (catalog.message) return catalogPage(v, 'Compare homes');
    const ids = (arg || '').split(',').filter(id => byId(id)).slice(0, 3);
    cmp.splice(0, cmp.length, ...ids);
    const ls = ids.map(byId);
    const rows = [
      ['Type', l => single[l.type]], ['Area', l => `${l.loc}, ${l.mm}`], ['Homes', l => `${l.cb} ${l.cs}`],
      ['From', l => l.price], ['Possession', l => l.pb], ['Stage', l => l.status], ['Developer', l => l.dev],
    ];
    const pick = L.filter(l => !ids.includes(l.id));
    v.innerHTML = hero('Compare', 'Side by side, <em>nothing hidden.</em>', ids.length ? 'The same questions for every home.' : 'Choose two or three homes to compare.', 'tight') + `
    <section class="sec cmpsec"><div class="wrap">
      ${ids.length < 3 ? `<div class="cmpadd rv"><span>Add a home</span><div>${pick.map(l => `<a href="#/compare/${[...ids, l.id].join(',')}">${esc(l.name)}</a>`).join('')}</div></div>` : ''}
      ${ids.length ? `<label class="diff rv"><input type="checkbox" id="onlyDiff"> Show only what differs</label>
      <h2 class="sr-only">Homes side by side</h2>
      <div class="ctable" style="--n:${ls.length}">
        <div class="ch"><span></span>${ls.map((l, i) => `<div class="cc">${U.pic(l, PAL[i % 3])}<h3>${esc(l.name)}</h3><div class="cx"><a class="lk" href="#home/${l.id}">View home</a><a class="rm" href="#/compare/${ids.filter(x => x !== l.id).join(',')}">Remove</a></div></div>`).join('')}</div>
        ${rows.map(([k, f]) => { const vals = ls.map(f); const same = vals.every(x => x === vals[0]); return `<div class="cr ${same ? 'same' : ''}"><span>${k}</span>${vals.map(x => `<b>${esc(x)}</b>`).join('')}</div>`; }).join('')}
        <div id="cmpAssess" class="cmpa"><div class="cr sub"><span>Brickloop assessment</span>${ls.map(() => '<small class="mute">Loading…</small>').join('')}</div></div>
      </div>
      <p class="fine dk">Only approved assessments appear here. A home we have not reviewed says Score pending. <a class="lk" href="#/how-we-assess">How we assess</a></p>
      ${ls.length > 1 ? `<div class="cmpgo rv"><p>Shortlisted these? See them on one day.</p><button class="btn" data-lead="site_visit" data-home="${esc(ls.map(l => l.name).join(', '))}" data-title="Visit these homes together">Book visits to all ${ls.length}</button></div>` : ''}` : ''}
    </div></section>` + cta();
    const od = $('#onlyDiff'); od && od.addEventListener('change', () => $('.ctable').classList.toggle('od', od.checked));
    if (window.BLAssess) window.BLAssess.compare(ls, $('#cmpAssess'));
    return 'Compare homes';
  }

  /* ================= Zones ================= */
  const Z = [
    { id: 'North Bengaluru', k: 'n', pal: 'gold', illustration: 'north', areas: 'Hebbal · Yelahanka · Devanahalli', t: 'Towards the airport.', d: 'Newer layouts and towers along the airport road, with more land and fewer old neighbourhoods.', q: ['How long is the Hebbal stretch at 9 am on a weekday?', 'Where does water come from in the newer layouts?', 'Is the home under a flight path?'] },
    { id: 'East Bengaluru', k: 'e', pal: 'dawn', illustration: 'east', areas: 'Whitefield · Sarjapur Road · Outer Ring Road', t: 'Where the tech parks are.', d: 'Busy office corridors, gated communities and the longest weekday commutes to match.', q: ['How does the Outer Ring Road commute look at peak hour?', 'Is the society on piped water, borewells or tankers?', 'Has this street flooded in a heavy monsoon?'] },
    { id: 'South Bengaluru', k: 's', pal: 'dusk', illustration: 'south', areas: 'Kanakapura Road · Banashankari · Electronic City', t: 'Old neighbourhoods, new edges.', d: 'Settled areas close in, and newer projects further out along the main roads.', q: ['How far is the nearest working metro station, on foot?', 'Is the plot near a lake buffer zone?', 'What will the drive to Electronic City or the centre take?'] },
    { id: 'West Bengaluru', k: 'w', pal: 'gold', illustration: 'west', areas: 'Rajajinagar · Magadi Road · Mysuru Road', t: 'Established and changing.', d: 'Older, well-connected neighbourhoods where many new homes replace old ones.', q: ['How old are the approvals on a redevelopment?', 'Is the road in front planned for widening?', 'Where will visitors park?'] },
    { id: 'Central Bengaluru', k: 'c', pal: 'dawn', illustration: 'central', areas: 'The centre · MG Road · Shivajinagar', t: 'Few homes, high stakes.', d: 'Very little new housing. Most of what comes up is redevelopment on small plots.', q: ['How old is the building, and its structure?', 'What do the approvals allow on this plot?', 'Is the home inside a heritage or restricted zone?'] },
  ];
  let zone = 'North Bengaluru';
  const arc = (r1, r2, a1, a2) => {
    const P = (r, a) => [300 + r * Math.cos(a * Math.PI / 180), 300 + r * Math.sin(a * Math.PI / 180)].map(n => n.toFixed(1)).join(' ');
    return `M${P(r2, a1)} A${r2} ${r2} 0 0 1 ${P(r2, a2)} L${P(r1, a2)} A${r1} ${r1} 0 0 0 ${P(r1, a1)}Z`;
  };
  function zoneMap() {
    const sec = { n: [-135, -45], e: [-45, 45], s: [45, 135], w: [135, 225] }, lab = { n: [300, 92], e: [508, 304], s: [300, 516], w: [92, 304] };
    const dots = L.map((l, i) => { const z = Z.find(z => z.id === l.mm); const [a1, a2] = sec[z.k] || [0, 0]; const a = (a1 + (a2 - a1) * (0.25 + 0.5 * ((i * 37) % 10) / 10)) * Math.PI / 180, r = 140 + (i * 53) % 90; return `<circle class="dot" cx="${(300 + r * Math.cos(a)).toFixed(1)}" cy="${(300 + r * Math.sin(a)).toFixed(1)}" r="5"><title>${esc(l.name)}, sample</title></circle>`; }).join('');
    return `<svg viewBox="0 0 600 600" role="group" aria-label="Schematic map of Bengaluru in five zones, not to scale">
      ${Object.entries(sec).map(([k, [a, b]]) => `<path class="zone" data-z="${k}" tabindex="0" role="button" aria-label="${Z.find(z => z.k === k).id}" d="${arc(92, 270, a, b)}"/>`).join('')}
      <circle class="zone" data-z="c" tabindex="0" role="button" aria-label="Central Bengaluru" cx="300" cy="300" r="88"/>
      <circle class="ringl" cx="300" cy="300" r="180"/>
      ${Object.entries(lab).map(([k, [x, y]]) => `<text class="zl" x="${x}" y="${y}" text-anchor="middle">${Z.find(z => z.k === k).id.split(' ')[0]}</text>`).join('')}
      <text class="zl" x="300" y="306" text-anchor="middle">Central</text>${dots}
      <text class="zs" x="16" y="590">Schematic, not to scale.${dots ? ' Dots show listed homes.' : ''}</text></svg>`;
  }
  function drawZone() {
    const z = Z.find(x => x.id === zone), hs = L.filter(l => l.mm === zone);
    $$('.zmap .zone').forEach(p => p.classList.toggle('on', p.dataset.z === z.k));
    $('#zpanel').innerHTML = `<div class="plate ${z.pal}">${U.drawing(z.illustration)}</div>
      <p class="eyebrow dk">${esc(z.areas)}</p><h2 class="h-l">${esc(z.id.replace(' Bengaluru', ''))}. <em>${esc(z.t)}</em></h2>
      <p class="zd">${esc(z.d)}</p>
      <h3 class="zq">What we check here</h3><ol>${z.q.map(q => `<li>${esc(q)}</li>`).join('')}</ol>
      <p class="zh">${hs.length ? `${catalog.count(hs)}: ${hs.map(l => `<a class="lk" href="#home/${l.id}">${esc(l.name)}</a>`).join(', ')}` : catalog.message || 'No homes are currently listed in this zone.'} ${catalog.retry}</p>
      <button class="btn" data-lead="shortlist" data-area="${esc(z.id)}" data-title="${esc('A shortlist in ' + z.id)}">Get a shortlist here</button>`;
  }
  function hoods(v) {
    v.innerHTML = hero('Zones', 'Five Bengalurus. <em>One city.</em>', 'Every part of the city asks different questions. Pick a zone to see what we check there.') + `
    <section class="sec zsec"><div class="wrap"><div class="zgrid">
      <div class="zmap rv">${zoneMap()}</div><div class="zpanel rv d1" id="zpanel" aria-live="polite"></div>
    </div>${draft('Area notes are general descriptions for Brickloop to review. No figures are shown until they are checked.')}</div></section>` + cta('Not sure which area fits? Tell us where you work and study.');
    $('.zmap').addEventListener('click', e => { const p = e.target.closest('[data-z]'); if (p) { zone = Z.find(z => z.k === p.dataset.z).id; drawZone(); } });
    $('.zmap').addEventListener('keydown', e => { const p = e.target.closest('[data-z]'); if (p && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); zone = Z.find(z => z.k === p.dataset.z).id; drawZone(); } });
    drawZone();
    return 'Zones';
  }

  /* ================= How we assess ================= */
  /* How we assess and The Yes Test are drawn by assess.js, from the same 32 checks. */

  /* ================= True cost ================= */
  const TC = [
    ['base', 'Quoted price', 'amt', 16000000, ''],
    ['guide', 'Government guidance value', 'amt', '', 'Only if it is higher than the quoted price'],
    ['gst', 'GST', 'pct', 5, 'Applies to homes under construction'],
    ['stamp', 'Stamp duty', 'pct', 5, 'On the higher of price or guidance value'],
    ['reg', 'Registration', 'pct', 2, 'Current rate, in force from 31 Aug 2025'],
    ['cess', 'Cess and surcharge', 'pct', 0.6, 'On the higher of price or guidance value'],
    ['park', 'Car parking', 'amt', 500000, ''],
    ['club', 'Clubhouse and amenities', 'amt', 300000, ''],
    ['dep', 'Maintenance deposit', 'amt', 200000, ''],
    ['legal', 'Legal and loan fees', 'amt', 75000, ''],
    ['int', 'Interiors', 'amt', 1500000, 'Your own estimate'],
  ];
  const fmt = n => n >= 1e7 ? '₹' + (n / 1e7).toFixed(2).replace(/\.?0+$/, '') + ' Cr' : '₹' + (n / 1e5).toFixed(1).replace(/\.0$/, '') + ' L';
  function drawCost() {
    const val = id => +($('#tc-' + id).value || 0);
    const base = val('base'), ready = $('#tcready').checked;
    $('#tc-gst').disabled = ready;
    const errors = [];
    TC.forEach(([id, label, kind]) => {
      const input = $('#tc-' + id);
      const invalid = !input.disabled && !input.validity.valid;
      input.setAttribute('aria-invalid', invalid);
      if (invalid) errors.push(id === 'base' ? 'Enter a quoted price greater than zero.' : kind === 'pct' ? `${label} must be between 0% and 100%.` : `${label} must be zero or greater.`);
    });
    if (errors.length) {
      $('#tcout').innerHTML = `<p class="eyebrow">Check your inputs</p><ul>${errors.map(message => `<li>${message}</li>`).join('')}</ul>`;
      return;
    }
    // Stamp duty, registration and cess are charged on the higher of the price or the guidance value; GST on the price.
    const duty = Math.max(base, val('guide')), onDuty = ['stamp', 'reg', 'cess'];
    const parts = TC.filter(([id]) => id !== 'base' && id !== 'guide').map(([id, t, kind]) => [id, t, id === 'gst' && ready ? 0 : kind === 'pct' ? (onDuty.includes(id) ? duty : base) * val(id) / 100 : val(id)]);
    const total = base + parts.reduce((s, p) => s + p[2], 0);
    if (!Number.isFinite(total)) {
      $('#tcout').innerHTML = '<p class="eyebrow">Check your inputs</p><p>The total is too large to calculate.</p>';
      return;
    }
    $('#tcout').innerHTML = `<p class="eyebrow">All-in cost</p><p class="tcbig">${fmt(total)}</p>
      <p class="tcd">${`${fmt(total - base)} more than the quoted ${fmt(base)}, or ${Math.round((total - base) / base * 100)}% on top.`}</p>
      <div class="tcbar" aria-hidden="true"><i style="flex:${base}" class="b0"></i>${parts.map(([, , a], i) => a ? `<i style="flex:${a}" class="b${(i % 4) + 1}"></i>` : '').join('')}</div>
      <ul class="tcl"><li><span><i class="b0"></i>Quoted price</span><b>${fmt(base)}</b></li>${parts.map(([, t, a], i) => `<li><span><i class="b${(i % 4) + 1}"></i>${t}</span><b>${a ? fmt(a) : '—'}</b></li>`).join('')}</ul>`;
  }
  function cost(v, arg) {
    // From a property page (#/true-cost/<id>): start from that home's stated price, or ask for the quote (BL-020).
    const h = arg && byId(arg);
    v.innerHTML = hero('The true cost', 'The price after <em>the price.</em>', 'The quoted figure is where the bill starts. Change any number to see your own all-in cost.', '', 'cost') + `
    <section class="sec tcsec"><div class="wrap"><div class="tcgrid">
      <form class="tcin rv" onsubmit="return false">
        ${h ? `<p class="tcfor">For <a class="lk" href="#home/${esc(h.id)}">${esc(h.name)}</a>. ${h.priceFrom ? 'Starts from its indicative price. Change it to the price in your quote.' : 'Enter the price in your quote.'}</p>` : ''}
        <label class="tcchk"><input type="checkbox" id="tcready"> The home is ready to move, with an occupancy certificate</label>
        ${TC.map(([id, t, kind, d, note]) => `<label class="tcf" ${id === 'gst' ? 'id="tcgst"' : ''}><span>${t}${note ? `<small>${note}</small>` : ''}</span><div><input id="tc-${id}" type="number" inputmode="decimal" ${id === 'base' ? 'required min="0.01"' : 'min="0"'} ${kind === 'pct' ? 'max="100"' : ''} step="any" value="${d}"><em>${kind === 'pct' ? '%' : '₹'}</em></div></label>`).join('')}
      </form>
      <div class="tcout dark rv d1" id="tcout" aria-live="polite"></div>
    </div>
    <p class="tcnote">Figures use Karnataka’s current rates for homes priced above ₹45 lakh. Stamp duty, registration, and cess and surcharge are charged on the higher of the sale price or the government guidance value. These rates are set by the government and can change; earlier agreements and some exemptions may also be charged differently. The result is an estimate, not financial or legal advice.</p>
    </div></section>` + cta('Have a real quote? We will list every charge in it.', { intent: 'second_opinion', button: 'Check my quote', title: 'Check the charges in my quote', msg: 'Please check the charges in a quote I have.' });
    if (h) {
      $('#tc-base').value = h.priceFrom || '';
      $('#tcready').checked = h.stage === 'ready_to_move';
    }
    $('.tcin').addEventListener('input', drawCost);
    drawCost();
    return 'The true cost';
  }

  /* ================= Journal ================= */
  const J = [
    { s: 'read-a-brochure', t: 'How to read a property brochure', k: 'Guide', m: 6, pal: 'gold', illustration: 'brochure', d: 'Seven lines every brochure uses, and the question that sits behind each.', full: true },
    { s: 'k-rera-in-ten-minutes', t: 'Ten minutes on the K-RERA website', k: 'Guide', m: 5, pal: 'dawn', illustration: 'registry', d: 'What to look up before a site visit, and what to bring back to the sales office.', full: true },
    { s: 'all-in-price', t: 'The all-in price', k: 'Money', m: 4, pal: 'dusk', scene: 'villa', d: 'What gets added after the quote, line by line.' },
    { s: 'commute-first', t: 'Commute first', k: 'Zones', m: 4, pal: 'gold', scene: 'city', d: 'Why the 9 am drive belongs before the site visit.' },
    { s: 'the-water-question', t: 'The water question', k: 'Zones', m: 5, pal: 'dawn', scene: 'rowvilla', d: 'The thing nobody asks in the sales office, and should.' },
    { s: 'uc-or-ready', t: 'Under construction or ready to move?', k: 'Decisions', m: 6, pal: 'dusk', scene: 'launch', d: 'What each choice costs you in money, risk and waiting.' },
  ];
  const ART = {
    'read-a-brochure': [
      ['p', 'A brochure is written to make you say yes. That is its job, and it does it well. Yours is to read past it. Here are the lines you will see most often, and the question to ask each time.'],
      ['h', '“World-class amenities”'], ['p', 'Ask which amenities are built today, which are promised, and when the rest will be finished. Then ask who pays to run them after handover, and how much.'],
      ['h', '“Minutes from everything”'], ['p', 'Minutes at what hour? Drive the route at 9 am on a weekday and again at 7 pm. Write down the real times.'],
      ['q', 'A date in the brochure is a hope. A date in the agreement is a promise.'],
      ['h', '“Possession soon”'], ['p', 'Find the completion date on the project’s K-RERA registration and the date in the agreement for sale. If they differ, ask why, and ask what happens if the later one slips.'],
      ['h', '“Limited inventory”'], ['p', 'Ask how many units are left, in which towers and on which floors, and at what price. Scarcity is a sales line until the numbers say otherwise.'],
      ['h', '“Premium specifications”'], ['p', 'Ask for brands and models, room by room, and ask for them to be written into the agreement. A specification sheet is not a promise unless it is signed.'],
      ['h', '“Approved project”'], ['p', 'Approved by whom, for what? Ask for the approved building plan and the K-RERA registration number, and check them yourself.'],
      ['h', '“Lowest price”'], ['p', 'Compare the all-in price, not the quoted one. Add GST, stamp duty, registration, parking and deposits before you compare two homes.'],
    ],
    'k-rera-in-ten-minutes': [
      ['p', 'Every registered project in Karnataka has a public page on the K-RERA website. Ten minutes there, before a site visit, will change the questions you ask.'],
      ['h', 'Find the registration'], ['p', 'Search by the project’s name or its registration number. If you cannot find it, ask the sales team for the number and search again. A project that should be registered and is not is a reason to stop.'],
      ['h', 'Read the promoter details'], ['p', 'Check the legal name of the developer. It should match the company named in your agreement for sale.'],
      ['q', 'The registration page is the developer’s own filing. Read it as their word, then check it.'],
      ['h', 'Find the completion date'], ['p', 'Note the proposed completion date. Compare it with the date the sales team gave you and the date in the draft agreement.'],
      ['h', 'Look at the documents'], ['p', 'Look for the approved plan and the project’s progress updates. Compare the progress shown with what you see on site.'],
      ['h', 'Bring back three questions'], ['p', 'Why do any dates differ? What has changed since registration? What happens to your money if the project is delayed? Ask them in writing.'],
    ],
  };
  function journal(v, slug) {
    const a = J.find(x => x.s === slug);
    if (a && ART[slug]) {
      const i = J.indexOf(a), nx = J.filter(x => x.full && x.s !== slug)[0];
      v.innerHTML = `<div class="rprog"><i id="rprog"></i></div>
      <article class="art">
        <header class="wrap center"><a class="back" href="#/journal">Journal</a><p class="eyebrow dk rv">${a.k} · ${a.m} min read</p><h1 class="h-hero rv d1">${esc(a.t)}</h1><p class="lede rv d2">${esc(a.d)}</p></header>
        <div class="wrap"><div class="plate ${a.pal} artplate rv">${U.drawing(a.illustration)}</div></div>
        <div class="abody">${ART[slug].map(([k, t], j) => k === 'h' ? `<h2>${esc(t)}</h2>` : k === 'q' ? `<blockquote>${esc(t)}</blockquote>` : `<p${j === 0 ? ' class="dropcap"' : ''}>${esc(t)}</p>`).join('')}
        ${draft('Article written for this prototype. Brickloop to review the wording and facts before publishing.')}</div>
      </article>
      ${nx ? `<section class="sec ivory"><div class="wrap"><a class="tool nextread rv" href="#/journal/${nx.s}"><span class="eyebrow dk">Next read</span><h3>${esc(nx.t)}</h3><p>${esc(nx.d)}</p><span class="lk">Read</span></a></div></section>` : ''}` + cta('Reading a brochure right now? Send it to us before you sign.', { intent: 'second_opinion', button: 'Get a second opinion' });
      const bar = $('#rprog'), art = $('.art');
      const upd = () => { if (!bar.isConnected) return removeEventListener('scroll', upd); const r = art.getBoundingClientRect(); bar.style.transform = `scaleX(${Math.min(1, Math.max(0, -r.top / (r.height - innerHeight))).toFixed(3)})`; };
      addEventListener('scroll', upd, { passive: true }); upd();
      return a.t;
    }
    const [f, ...rest] = J;
    v.innerHTML = hero('Journal', 'Beyond <em>the brochure.</em>', 'Plain guides to buying a home in Bengaluru. Written to be useful, not to sell.') + `
    <section class="sec jsec"><div class="wrap">
      <a class="jfeat rv" href="#/journal/${f.s}"><div class="plate ${f.pal}">${U.drawing(f.illustration)}</div>
        <div class="jt"><span class="eyebrow dk">${f.k} · ${f.m} min read</span><h2 class="h-l">${esc(f.t)}</h2><p>${esc(f.d)}</p><span class="lk">Read</span></div></a>
      <div class="jgrid">${rest.filter(a => ART[a.s]).map((a, i) => `<a href="#/journal/${a.s}" class="jc rv d${i % 3}"><div class="plate ${a.pal}">${U.drawing(a.illustration)}</div>
        <span class="eyebrow dk">${a.k} · ${a.m} min read</span><h3>${esc(a.t)}</h3><p>${esc(a.d)}</p><span class="lk">Read</span></a>`).join('')}</div>
      ${draft('Both articles are written for Brickloop to review.')}
    </div></section>` + cta();
    return 'Journal';
  }

  /* ================= About ================= */
  function about(v, arg) {
    // Section 6: About ▸ Credentials opens #/about/credentials, the registration details further down this page.
    if (arg === 'credentials') requestAnimationFrame(() => { const c = $('#credentials'); if (c) { c.scrollIntoView(); c.focus({ preventScroll: true }); } });
    // Section 9A: #/about/team opens the team profiles, once one is published.
    if (arg === 'team') setTimeout(async () => { await editorial(); const c = $('#team'); if (c && !c.hidden) { c.scrollIntoView(); c.focus({ preventScroll: true }); } }, 0);
    v.innerHTML = hero('About Brickloop', 'How we advise <em>homebuyers.</em>', 'Brickloop Advisors helps people buy homes in Bengaluru with clear, careful advice.') + `
    <section class="sec"><div class="wrap"><div class="plate abplate rv">${U.drawing("advisors")}</div></div></section>
    <section class="sec"><div class="wrap bl-paper"><h2 class="h-l">Who works for you?</h2>
      <article class="bl-note"><dl>
        <div><dt>Selection</dt><dd>We show a small selection of homes in Bengaluru. If none fit, you can ask us to look beyond it.</dd></div>
        <div><dt>Advisor</dt><dd>Your advisor compares the homes against your priorities. Ask for their name, the project relationship and the source behind each claim.</dd></div>
        <div><dt>Review</dt><dd>A second team member reviews findings before publication. Ask a qualified lawyer or engineer to review issues that need specialist advice.</dd></div>
        <div><dt>Who pays us?</dt><dd>For a channel partnership, the developer may pay Brickloop if a purchase goes ahead. This gives us a financial interest in the sale. Ask which homes carry a commission, how much it is and whether you owe a separate advisory fee. Confirm any terms in writing before committing.</dd></div>
        <div><dt>Your information</dt><dd>You choose whether to send us your Life Profile. We don’t need a cheque image or KYC documents for discovery.</dd></div>
      </dl></article><div class="bl-actions"><a class="lk" href="#/how-we-assess">How we assess</a><a class="lk" href="#/decision-note">Example Decision Note</a><button class="lk" data-lead="callback" data-title="Ask about fees and affiliations">Ask about fees</button></div></div></section>
    <section class="sec" id="team" tabindex="-1" aria-labelledby="team-h" hidden><div class="wrap bl-paper" id="teamBody"></div></section>
    <section class="sec" id="credentials" aria-labelledby="cred-h" tabindex="-1"><div class="wrap"><h2 class="h-l" id="cred-h">Credentials</h2><div class="facts">${[['Trade name', 'Brickloop Advisors'], ['GSTIN', '29KENPS1135D1Z6'], ['K-RERA agent registration', 'PRM/KA/RERA/1251/446/AG/250514/005771'], ['Registered address', 'Ground Floor, Building No 7, RNR Meadows, Akash Nagar, B Narayanapura, Bengaluru, 560016'], ['Contact', '+91 63628 80197 · info@brickloop.co.in']].map(([k, d]) => `<div><span>${k}</span><b>${esc(d)}</b></div>`).join('')}</div></div></section>` + cta();
    fillTeam($('#teamBody', v)).then(() => { const s = $('#team', v); if (s) s.hidden = $('#teamBody', v).hidden; });
    return 'About Brickloop';
  }

  /* ================= Contact ================= */
  // Section 6: the contact page asks first what the visit is about: Homes (the call back form as before), Land Acquisition
  // or Retail Leasing. #/contact?service=land or ?service=retail picks one, as the header's Speak to us does on those pages.
  function contact(v, arg, rest, query) {
    const service = new URLSearchParams(query || '').get('service');
    v.innerHTML = hero('Speak to us', 'Tell us what <em>matters.</em>', 'A Brickloop advisor will get back to you. No pressure, no spam.', 'tight', 'advisors') + `
    <section class="sec ctsec"><div class="wrap"><div class="ctgrid">
      <div class="cform rv">${window.BLLead ? window.BLLead.services({ service, page: 'contact' }) : ''}</div>
      <aside class="ctside rv d1"><h2 class="sr">Other ways to reach us</h2>
        <div class="cblock"><span class="eyebrow dk">Call</span><a href="tel:+916362880197">+91 63628 80197</a></div>
        <div class="cblock"><span class="eyebrow dk">WhatsApp</span><a href="https://wa.me/916362880197" target="_blank" rel="noopener">Message us on WhatsApp</a></div>
        <div class="cblock"><span class="eyebrow dk">Email</span><a href="mailto:info@brickloop.co.in">info@brickloop.co.in</a></div>
        <div class="cblock"><span class="eyebrow dk">Registered address</span><span>Ground Floor, Building No 7, RNR Meadows, Akash Nagar, B Narayanapura, Bengaluru, 560016</span></div>
      </aside>
    </div></div></section>`;
    return 'Speak to us';
  }

  /* ================= Section 6: Land Acquisition and Retail Leasing ================= */
  // Short public pages: what Brickloop does, and two ways to start. Each button opens the enquiry form with the service
  // and the visitor's role already chosen (both can be changed there). No mandates, terms or listings are shown here.
  const SERVICE_PAGE = {
    'land-acquisition': {
      eyebrow: 'Land Acquisition', title: 'Land, matched <em>with care.</em>',
      lede: 'We help landowners and developers in and around Bengaluru find each other and agree clear terms.',
      list: [
        ['Land sourcing', 'Finding parcels that fit a developer’s brief.'],
        ['Outright purchases', 'Buying or selling land for one agreed price.'],
        ['Aggregation', 'Bringing neighbouring parcels together into one workable site.'],
        ['Joint development', 'Structuring a partnership between a landowner and a developer.'],
        ['Feasibility review', 'An early look at access, zoning and likely use, before anyone commits.'],
        ['Negotiation', 'Helping both sides reach terms they understand.'],
        ['Transaction coordination', 'Keeping documents, lawyers and timelines moving towards signing.'],
      ],
      acts: [
        ['landowner', 'For landowners', 'Own land, or act for the owner?', 'Tell us where it is and what you have in mind.', 'Offer land'],
        ['developer', 'For developers', 'Looking for land to build on?', 'Tell us the location, the size and the structure you prefer.', 'Share a land requirement'],
      ],
      note: 'We share land details with the other side only after you agree.',
    },
    'retail-leasing': {
      eyebrow: 'Retail Leasing', title: 'The right space, <em>the right frontage.</em>',
      lede: 'We help businesses find locations and help owners find occupiers in Bengaluru.',
      list: [
        ['Site selection', 'Shortlisting locations by catchment, frontage, access and parking.'],
        ['Tenant sourcing', 'Finding suitable occupiers for shops, showrooms and standalone sites.'],
        ['Build-to-suit (BTS)', 'A building planned around one occupier’s needs, on a long lease.'],
        ['Long leases', 'Multi-year leases with clear terms on rent, increases and handover.'],
      ],
      acts: [
        ['occupier', 'For occupiers', 'Need a location for your business?', 'Tell us the area, the size and when you need it.', 'Find a location'],
        ['owner', 'For property owners', 'Have a property to lease?', 'Tell us where it is, its size and the lease you prefer.', 'Offer a property'],
      ],
    },
  };
  const servicePage = key => v => {
    const P = SERVICE_PAGE[key], intent = key === 'land-acquisition' ? 'land_acquisition' : 'retail_leasing';
    v.innerHTML = hero(P.eyebrow, P.title, P.lede, 'tight') + `
    <section class="sec"><div class="wrap"><h2 class="h-l rv">What we do</h2>
      <ul class="svc-list">${P.list.map(([h, d]) => `<li class="rv"><h3>${h}</h3><p>${d}</p></li>`).join('')}</ul></div></section>
    ${serviceRow(key === 'land-acquisition' ? 'land' : 'retail')}
    <section class="sec ivory"><div class="wrap"><h2 class="h-l rv" id="${key}-start">How would you like to start?</h2>
      <div class="svc-acts">${P.acts.map(([role, who, h, d, b]) => `<div class="svc-act rv"><p class="eyebrow dk">${who}</p><h3>${h}</h3><p>${d}</p>
        <button class="btn" type="button" data-lead="${intent}" data-role="${role}" data-title="${esc(b)}">${b}</button></div>`).join('')}</div>
      ${P.note ? `<p class="svc-note">${P.note}</p>` : ''}</div></section>`;
    return P.eyebrow;
  };

  /* ================= Section 6: Our Partners ================= */
  // One record per company, with the groups it belongs to and its place in each group's list. A logo shows only once
  // Brickloop has approved a monochrome file for it (logo: 'img/partners/<file>'); until then the name is shown as text.
  const PARTNER_GROUPS = [
    ['residential', 'Residential channel partners'],
    ['land', 'Land acquisition relationships'],
    ['retail', 'Retail leasing, build-to-suit (BTS) and long lease'],
  ];
  const PARTNER_LISTS = {
    residential: ['Prestige', 'Brigade', 'SOBHA', 'Puravankara', 'Assetz', 'Birla Estates', 'Lodha', 'Bulwark', 'Godrej Properties', 'Sattva Group',
      'Embassy Developments', 'Century Real Estate', 'Mahindra Lifespaces', 'Total Environment', 'Vaishnavi Group', 'Sumadhura Group',
      'Arvind SmartSpaces', 'TVS Emerald', 'Shriram Properties', 'Capstone'],
    land: ['Brigade', 'Puravankara', 'Assetz', 'Birla Estates', 'Saiven Group', 'Fortius Infra', 'Arvind SmartSpaces', 'Nxtra by Airtel',
      'Bhartiya Urban', 'Ramky Estates', 'Sumadhura Group', 'TVS Emerald', 'Casagrand', 'Abhee Ventures', 'NCC Urban', 'Beyond Earth',
      'CapitaLand', 'SNP Foundation', 'Capstone', 'Shriram Properties'],
    retail: ['Jio-BP', 'RoyalOak', 'Bloom'],
  };
  const LOGOS = {}; // name → approved logo path. None approved yet.
  const PARTNERS = (() => {
    const by = new Map();
    Object.entries(PARTNER_LISTS).forEach(([g, names]) => names.forEach((name, i) => {
      if (!by.has(name)) by.set(name, { name, logo: LOGOS[name] || null, groups: {} });
      if (!(g in by.get(name).groups)) by.get(name).groups[g] = i; // a name listed twice in one group shows once
    }));
    return [...by.values()];
  })();
  const inGroup = g => PARTNERS.filter(p => g in p.groups).sort((a, b) => a.groups[g] - b.groups[g]);
  const mark = p => p.logo ? `<img src="${esc(p.logo)}" alt="${esc(p.name)}" loading="lazy" decoding="async">` : esc(p.name);
  function partners(v) {
    v.innerHTML = hero('Our Partners', 'Who we <em>work with.</em>', '') + `
    <section class="sec"><div class="wrap">
      <p class="pt-intro rv">Developers, landowners and brands Brickloop has working relationships with, grouped by the kind of work. A name here does not mean the company endorses Brickloop, works with us exclusively, or has completed a transaction through us.</p>
      ${PARTNER_GROUPS.map(([g, t]) => `<section class="pt-group" aria-labelledby="pt-${g}"><h2 id="pt-${g}">${t}</h2>
        <ul class="pt-grid">${inGroup(g).map(p => `<li>${mark(p)}</li>`).join('')}</ul></section>`).join('')}
    </div></section>` + cta('Want to work with Brickloop?', { title: 'Work with Brickloop' });
    return 'Our Partners';
  }
  // The row above the homepage footer: up to six approved logos, then View all partners. With none approved, the link alone.
  function partnersRow() {
    const ul = $('#ptLogos'); if (!ul) return;
    const shown = PARTNERS.filter(p => p.logo).slice(0, 6);
    ul.innerHTML = shown.map(p => `<li>${mark(p)}</li>`).join('');
    ul.hidden = !shown.length;
  }
  partnersRow();

  /* ================= Section 9 A and B: team profiles and customer cases ================= */
  // Read with the public key: only entries a Super Admin has published, after the person approved the wording. Drafts never
  // reach this code or the public repository. With nothing published, nothing shows: no placeholder, stock face or empty row.
  let edCache = null;
  function editorial() {
    if (edCache) return edCache;
    const C = window.BL_CONFIG || {};
    edCache = (async () => {
      if (window.BL_EDITORIAL_FIXTURE) return window.BL_EDITORIAL_FIXTURE.filter(r => r.state === 'published');
      if (C.previewOnly === true || !C.url || !C.key) return [];
      try {
        const cols = 'id,kind,slug,title,subtitle,body,link_url,source_note,source_checked_on,disclosure,identify,image_path,image_kind,position,state';
        const res = await fetch(`${C.url}/rest/v1/editorial_entries?select=${cols}&state=eq.published&order=position.asc&apikey=${encodeURIComponent(C.key)}`);
        return res.ok ? await res.json() : [];
      } catch (e) { return []; }
    })();
    return edCache;
  }
  const edImg = r => {
    const C = window.BL_CONFIG || {};
    return r.image_path && r.image_kind !== 'none' && C.url ? `${C.url}/storage/v1/object/public/listing-images/${String(r.image_path).split('/').map(encodeURIComponent).join('/')}` : '';
  };
  const paras = t => String(t || '').split(/\n{2,}/).map(p => `<p>${esc(p.trim())}</p>`).join('');
  const dayOf = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  // A profile: text first; a natural monochrome photo or an approved ink portrait only once approved.
  const profileCard = r => `<article class="tm-card${edImg(r) ? ' has-pic' : ''}" id="team-${esc(r.slug)}">${edImg(r) ? `<img class="tm-pic ink-frame ${r.image_kind === 'photo' ? 'mono' : 'ink'}" src="${esc(edImg(r))}" alt="${esc(r.title)}" width="160" height="200" loading="lazy">` : ''}
    <div><h3 class="h-s">${esc(r.title)}</h3>${r.subtitle ? `<p class="mute">${esc(r.subtitle)}</p>` : ''}${paras(r.body)}
    ${r.link_url ? `<a class="lk" href="${esc(r.link_url)}" target="_blank" rel="noopener noreferrer">${esc(r.title)} on LinkedIn<span class="sr"> (opens in a new tab)</span></a>` : ''}</div></article>`;
  // A case: Brickloop's account, never presented as the buyer's words, with the dated source note and the disclosure apart.
  const caseCard = r => `<article class="bl-dcase" aria-labelledby="dc-${esc(r.slug)}"><p class="label">A customer decision · Brickloop’s account</p>
    <h3 class="h-s" id="dc-${esc(r.slug)}">${esc(r.title)}</h3>${paras(r.body)}${edImg(r) ? `<figure class="dc-fig"><img class="dc-pic ink-frame" src="${esc(edImg(r))}" alt="${esc(r.identify ? 'Photograph from the day the purchase was agreed' : 'Photograph from the day')}" loading="lazy"><figcaption class="fine dk">Photograph from the day, shown as taken, with permission.</figcaption></figure>` : ''}
    ${r.disclosure ? `<p class="fine dk"><b>Disclosure:</b> ${esc(r.disclosure)}</p>` : ''}
    ${r.source_note ? `<details class="dc-src"><summary>Source note${r.source_checked_on ? ', checked ' + esc(dayOf(r.source_checked_on)) : ''}</summary>${paras(r.source_note)}</details>` : ''}</article>`;
  async function fillTeam(el) {
    if (!el) return;
    const xs = (await editorial()).filter(r => r.kind === 'team_profile');
    if (!el.isConnected) return;
    el.innerHTML = xs.length ? `<h2 class="h-l" id="team-h">Who advises you</h2>${xs.map(profileCard).join('')}` : '';
    el.hidden = !xs.length;
  }
  async function fillCase(el) {
    if (!el) return;
    const xs = (await editorial()).filter(r => r.kind === 'decision_case').slice(0, 1);
    if (!el.isConnected) return;
    el.innerHTML = xs.map(caseCard).join(''); el.hidden = !xs.length;
  }
  // Homepage: a short link to the profile on About, only once one is published.
  (async () => {
    const t = $('#teamLink'); if (!t) return;
    const xs = (await editorial()).filter(r => r.kind === 'team_profile');
    if (xs.length) { t.innerHTML = `<a class="lk" href="#/about/team">Meet ${esc(xs[0].title)} →</a>`; t.hidden = false; }
  })();

  /* ================= Section 10: credibility by service ================= */
  // One static row of approved relationships after the service explanation on each business page, then View all
  // relationships. No logo is approved yet, so approved names show as text; confidential entries are left out; an empty
  // row is not drawn. Land: up to six land relationships (a channel-partner tie alone does not qualify, so only the land
  // group counts). Retail Leasing: only Jio-BP, RoyalOak and Bloom, without implying a signed lease or a completed deal.
  // APPROVED_DISPLAY: name -> { rows: [groups it may show in on a business page], logo, mono, confidential }.
  // Fill it from Brickloop's approvals; until then the Our Partners lists Brickloop supplied stand as the approved names.
  const APPROVED_DISPLAY = {};
  const RETAIL_ONLY = ['Jio-BP', 'RoyalOak', 'Bloom'];
  function serviceRow(group) {
    const RV = window.BLReviewCore; if (!RV) return '';
    const list = group === 'retail' ? PARTNERS.filter(p => RETAIL_ONLY.includes(p.name)) : PARTNERS;
    const row = RV.partnerRow(group, list, APPROVED_DISPLAY, 6);
    if (!row.length) return '';
    const label = group === 'land' ? 'Land relationships' : 'Retail leasing, BTS and long lease relationships';
    return `<section class="sec svc-rel" aria-labelledby="rel-${group}"><div class="wrap"><h2 class="eyebrow dk" id="rel-${group}">${label}</h2>
      <ul class="svc-row">${row.map(p => `<li>${p.logo ? `<img src="${esc(p.logo)}" alt="${esc(p.name)}"${p.mono ? ' class="mono"' : ''} loading="lazy" decoding="async">` : esc(p.name)}</li>`).join('')}</ul>
      <p class="fine dk">${group === 'retail' ? 'Brands we have worked with on locations. This does not mean a lease has been signed or a deal completed.' : 'Developers and landowners we have working relationships with. A name here does not mean a completed transaction.'} <a class="lk" href="#/partners">View all relationships</a></p></div></section>`;
  }

  function privacy(v) {
    v.innerHTML = hero('Privacy notice', 'How Brickloop uses your information.', '') + `
    <section class="sec"><div class="wrap narrow privacy-copy">
      <h2>What we collect</h2><p>When you contact Brickloop, we collect your name, the mobile number or email address you give us (or both), the details you submit, and your contact choices. If you use an account, we also collect the email address you sign in with.</p>
      <h2>How we respond</h2><p>Brickloop’s authorised team uses your details to handle your request. Your request is stored in Brickloop’s database and may be copied to Brickloop’s customer records so the team can follow up. When you agree on a form, we may contact you about that request by WhatsApp, phone or email, using the details you gave and starting with the way you prefer. If you give only an email address, we reply by email. We never send spam.</p>
      <h2>Expressions of interest</h2><p>Every EOI is completed with a call from a Brickloop advisor. For an online EOI, the developer sends you a one-time password (OTP) and, if the EOI is paid, a secure payment link. For an offline EOI, an advisor meets you to complete the developer’s form and collect a cheque drawn in the developer’s name. We share your details with the developer named on the project only after you agree.</p>
      <p>EOI payments and bankable cheques always go to the developer, never to Brickloop or an advisor, and this website never collects payments, KYC documents or cheque images. If you tell us at any stage that you are no longer interested, we close your EOI and will not contact you about it again.</p>
      <h2>How long we keep your information</h2><p>We keep your request while we handle it, and afterwards for as long as Brickloop needs it for its records or the law requires. You can ask us to delete it at any time. The developer is responsible for its copies after receiving an EOI.</p>
      <h2>Client testimonials</h2><p>We publish a client’s testimonial only after the client agrees to the exact wording, the name shown (full name, first name or initials) and any photograph. We keep a private record of how and when they agreed. We never publish a client’s phone number, email address or other contact details. A client can withdraw consent at any time by emailing <a class="lk" href="mailto:info@brickloop.co.in">info@brickloop.co.in</a>; we then take the testimonial and its photograph off the website.</p>
      <h2>Contact us about your data</h2><p>To ask about your data, request a correction or deletion, or withdraw permission for future contact, email <a class="lk" href="mailto:info@brickloop.co.in">info@brickloop.co.in</a>.</p>
      ${draft('Privacy wording for Brickloop to approve before launch.')}
    </div></section>`;
    return 'Privacy notice';
  }

  /* ================= Client experiences (BL-029) ================= */
  // Every published testimonial. clients.js fills #xp-all; nothing is shown that a client has not approved.
  function experiences(v) {
    v.innerHTML = hero('Client experiences', 'In their <em>own words.</em>', 'Clients describe Brickloop’s advice, published with their consent.') + `
    <section class="sec xp-all"><div class="wrap"><div id="xp-all" aria-live="polite"></div></div></section>` + cta();
    if (window.BLClients) window.BLClients.all();
    return 'Client experiences';
  }

  /* ================= Not found ================= */
  const nf = v => { v.innerHTML = hero('Page not found', 'This page <em>does not exist.</em>', '') + `<section class="sec"><div class="wrap center"><a class="lk" href="#top">Back to the homepage</a></div></section>`; return 'Not found'; };
  const missingHome = v => catalog.message ? catalogPage(v, 'Home listing') :
    catalogPage(v, 'Home listing', 'This home is no longer listed.', '<a class="lk" href="#/homes">See available homes</a>');

  const routes = { homes, compare, 'missing-home': missingHome, zones: hoods, neighbourhoods: hoods, 'how-we-assess': v => window.BLAssess.how(v), 'yes-test': (v,id) => window.BLAssess.yes(v,id), 'decision-note': (v,mode) => window.BLAssess.note(v,mode), 'true-cost': cost, journal, about, contact, privacy, experiences,
    'land-acquisition': servicePage('land-acquisition'), 'retail-leasing': servicePage('retail-leasing'), partners,
    saved: v => window.BLSaved ? window.BLSaved.page(v) : nf(v) };
  window.BLPages = {
    // Other scripts (account.js) add their pages here and reuse the page parts.
    add(name, fn) { routes[name] = fn; },
    parts: { hero, draft, sel, cta },
    partners: { list: PARTNERS, inGroup, groups: PARTNER_GROUPS, serviceRow, APPROVED_DISPLAY },
    editorial: { load: editorial, fillTeam, fillCase, reset: () => { edCache = null; } },
    render(path, v) {
      const [pathname, query] = path.split('?');
      const [k, arg, ...rest] = pathname.split('/');
      const t = k === 'homes' ? homes(v, query) : (routes[k] || nf)(v, arg, rest, query);
      observe(v); grow(); tray();
      // Pages that load data return a promise; the title follows once it settles.
      if (t && t.then) { t.then(x => { document.title = x + ' · Brickloop'; observe(v); }); return 'Loading'; }
      return t;
    },
  };

  /* ================= Events ================= */
  document.addEventListener('click', e => {
    const t = e.target;
    const c = t.closest('[data-cmp]');
    if (c) { e.preventDefault(); const id = c.dataset.cmp, i = cmp.indexOf(id); if (i > -1) cmp.splice(i, 1); else if (cmp.length < 3) cmp.push(id); tray(); return; }
    const u = t.closest('[data-uncmp]'); if (u) { cmp.splice(cmp.indexOf(u.dataset.uncmp), 1); tray(); return; }
    if (t.closest('[data-off]')) { e.preventDefault(); return; }
    const zn = t.closest('[data-zone]');
    if (zn) { zone = zn.dataset.zone; if (location.hash === '#/zones' || location.hash === '#/neighbourhoods') window.BLRoute(); }
    const ht = t.closest('[data-ht]'); if (ht) updateHomeFilters({ type: ht.dataset.ht });
    const hv = t.closest('[data-hv]'); if (hv) updateHomeFilters({ view: hv.dataset.hv });
    const hl = t.closest('[data-hl]'); if (hl) updateHomeFilters({ list: hl.dataset.hl });
    if (t.closest('[data-hfil]')) {
      const fil = $('#hfil');
      fil.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
      const first = $('#htype [aria-pressed="true"]') || $('#htype button');
      if (first) first.focus({ preventScroll: true });
    }
    if (t.closest('[data-hreset]')) updateHomeFilters({ q: '', type: 'all', mm: '', band: '', status: '', list: 'all' });
  });
  addEventListener('hashchange', tray);

  /* Homepage: time-of-day switch on the hero illustration */
  const sw = $('#tod');
  /* Morning and Night load only when someone reaches for the switch */
  const wake = img => {
    if (img && img.dataset.src) { img.srcset = img.dataset.srcset; img.src = img.dataset.src; img.removeAttribute('data-src'); img.removeAttribute('data-srcset'); }
    return !img || img.complete ? Promise.resolve() : new Promise(r => { img.addEventListener('load', r, { once: true }); img.addEventListener('error', r, { once: true }); });
  };
  const wakeAll = () => $$('#heroPlate img[data-src]').forEach(wake);
  if (sw) {
    sw.addEventListener('pointerenter', wakeAll, { once: true });
    sw.addEventListener('focusin', wakeAll, { once: true });
    sw.addEventListener('click', async e => {
      const b = e.target.closest('[data-tod]'); if (!b) return;
      $$('[data-tod]', sw).forEach(x => x.setAttribute('aria-pressed', x === b));
      await wake($(`#heroPlate img.${b.dataset.tod}`));
      if (b.getAttribute('aria-pressed') !== 'true') return;
      const f = $('#heroPlate'); f.classList.remove('gold', 'dawn', 'dusk'); f.classList.add(b.dataset.tod);
    });
  }

  /* Skip link: move focus to whichever main view is showing */
  document.addEventListener('click', e => {
    const k = e.target.closest('[data-skip]'); if (!k) return;
    e.preventDefault();
    const m = $$('main').find(x => !x.hidden); if (!m) return;
    m.setAttribute('tabindex', '-1'); m.focus(); m.scrollIntoView();
  });

  window.BLRoute();
})();
