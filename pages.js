/* Brickloop full-site prototype: the pages beyond the homepage and property page.
   Routes start with #/ (for example #/homes). All listings are invented samples;
   every page marks draft copy and placeholders that need Brickloop's verified text. */
(() => {
  const U = window.BLUI, { L, byId, catalog, esc, observe, grow, S, single, $, $$, reduce } = U;
  const PAL = ['gold', 'dawn', 'dusk'];
  const draft = t => `<p class="draftnote"><span>Draft copy</span>${t || 'Wording for Brickloop to review before launch.'}</p>`;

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
  const hero = (eyebrow, title, lede, cls = '') => `<section class="phero ${cls}"><div class="wrap">
      <nav class="crumb rv" aria-label="Breadcrumb"><a href="#top">Home</a><span aria-hidden="true">/</span><span aria-current="page">${eyebrow}</span></nav><h1 class="h-hero rv d1">${title}</h1>${lede ? `<p class="lede rv d2">${lede}</p>` : ''}</div></section>`;
  const hcard = (l, i) => `<article class="card m hc rv">
    ${U.pic(l, PAL[i % 3])}
    <div class="body">
      <div class="meta">${l.sample === false ? '' : '<span class="label">Sample</span>'}<span>${esc(single[l.type])}</span></div>
      <h3>${esc(l.name)}</h3>
      <p class="loc">${esc(l.loc)}, ${esc(l.mm)}</p>
      <p class="cfgl">${esc(l.cb)} ${esc(l.cs)}</p>
      <dl><div><dt>From</dt><dd>${esc(l.price)}</dd></div><div><dt>Possession</dt><dd>${esc(l.pb)}</dd></div></dl>
      <div class="foot"><span class="btns"><button class="cmp" data-cmp="${l.id}" aria-pressed="false">Compare</button>${l.eoi ? `<button class="cmp eoib" type="button" data-eoi aria-label="EOI: what it is and how it works">EOI</button>` : ''}</span><span class="lk">View home</span></div>
    </div>
    <a class="cover" href="#home/${l.id}" aria-label="View ${esc(l.name)}, ${esc(l.loc)}"></a>
  </article>`;
  const hrow = (l, i) => `<article class="hrow rv">
    ${U.pic(l, PAL[i % 3])}
    <div class="nm"><span class="label">${l.sample === false ? '' : 'Sample · '}${esc(single[l.type])}</span><h3>${esc(l.name)}</h3><p>${esc(l.loc)}, ${esc(l.mm)}</p></div>
    <div class="kv"><span>Homes</span><b>${esc(l.cb)} ${esc(l.cs)}</b></div>
    <div class="kv"><span>From</span><b>${esc(l.price)}</b></div>
    <div class="kv"><span>Possession</span><b>${esc(l.pb)}</b></div>
    <div class="act"><span class="btns"><button class="cmp" data-cmp="${l.id}" aria-pressed="false">Compare</button>${l.eoi ? `<button class="cmp eoib" type="button" data-eoi aria-label="EOI: what it is and how it works">EOI</button>` : ''}</span><span class="lk">View</span></div>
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
    ['sort', 'sort', sorts], ['view', 'view', [['grid'], ['list']]], ['list', 'list', [['all'], ['short']]],
  ];
  const homeSelects = { hmm: 'mm', hband: 'band', hstat: 'status', hsort: 'sort' };
  function readHomeFilters(query) {
    const params = new URLSearchParams(query);
    homeFilters.forEach(([key, name, options]) => {
      const value = params.get(name);
      H[key] = options.some(([option]) => option === value) ? value : options[0][0];
    });
    if (!SHORT.length) H.list = 'all';
  }
  function updateHomeFilters(change) {
    Object.assign(H, change);
    const params = new URLSearchParams();
    homeFilters.forEach(([key, name, options]) => { if (H[key] !== options[0][0]) params.set(name, H[key]); });
    const query = params.toString();
    history.replaceState(history.state, '', '#/homes' + (query ? '?' + query : ''));
    drawHomes();
  }
  const sel = (id, label, opts, v) => `<label class="sel"><span>${label}</span><select id="${id}">${opts.map(([k, t]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
  function homesList() {
    let list = L.filter(l => (H.list === 'all' || SHORT.includes(l.id)) && (H.type === 'all' || l.type === H.type) && (!H.mm || l.mm === H.mm));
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
    $('#hshort').hidden = H.list !== 'short';
    $('#heoi').hidden = !list.some(l => l.eoi);
    $('#hcount').textContent = catalog.count(list);
    box.className = H.view === 'grid' ? 'hgrid' : 'hlist';
    box.innerHTML = list.length ? list.map(H.view === 'grid' ? hcard : hrow).join('') : `<p class="empty">No homes match these filters. <button class="lk" data-hreset>Clear filters</button> <button class="lk" data-lead="shortlist">Ask us to look for you</button></p>`;
    observe(box); tray();
  }
  function homes(v, query) {
    if (catalog.message) return catalogPage(v, 'All homes');
    readHomeFilters(query);
    v.innerHTML = hero('All homes', 'Every home, <em>looked at twice.</em>', `Filter by type, area, budget and stage. Pick up to three to compare side by side.`) + `
    <div class="hbar"><div class="wrap">
      ${SHORT.length ? `<div class="hlist-tog" id="hlist" role="group" aria-label="Show"><button data-hl="short" aria-pressed="false">Our shortlist <i>${SHORT.length}</i></button><button data-hl="all" aria-pressed="true">All homes <i>${L.length}</i></button></div>` : ''}
      <p class="hshort" id="hshort" hidden><span class="eyebrow dk">The shortlist</span> Homes worth <em>a closer look.</em> ${NUM[SHORT.length] || SHORT.length} we would see first.</p>
      <div class="filters" id="htype" role="group" aria-label="Type">${types.map(([k, t]) => `<button data-ht="${k}" aria-pressed="${k === H.type}">${t}</button>`).join('')}</div>
      <div class="hsel">
        ${sel('hmm', 'Area', areas, H.mm)}
        ${sel('hband', 'Budget', bands, H.band)}
        ${sel('hstat', 'Stage', stats, H.status)}
        ${sel('hsort', 'Sort', sorts, H.sort)}
        <div class="hview" id="hview" role="group" aria-label="View"><button data-hv="grid" aria-pressed="true">Grid</button><button data-hv="list" aria-pressed="false">List</button></div>
      </div>
      <p class="hcount"><span id="hcount"></span> · Prices are indicative.</p>
      <p class="eoinote" id="heoi" hidden>Some pre-launch and new-launch homes here take expressions of interest (EOIs) before they open to the public. <button type="button" class="lk" data-eoi>What is an EOI?</button></p>
    </div></div>
    <section class="sec hsec"><div class="wrap"><h2 class="sr">Listed homes</h2><div id="hres"></div></div></section>` + cta('Not seeing the right home? Tell us your budget and area.', { intent: 'shortlist', button: 'Get a shortlist' });
    Object.entries(homeSelects).forEach(([id, key]) => $('#' + id).addEventListener('change', e => updateHomeFilters({ [key]: e.target.value })));
    drawHomes();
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
    const checks = ['Title and land records', 'Approvals and K-RERA registration', 'Developer delivery record', 'Construction and quality', 'All-in cost against nearby homes', 'Water, access and flooding'];
    const pick = L.filter(l => !ids.includes(l.id));
    v.innerHTML = hero('Compare', 'Side by side, <em>nothing hidden.</em>', ids.length ? 'The same questions for every home.' : 'Choose two or three homes to compare.', 'tight') + `
    <section class="sec cmpsec"><div class="wrap">
      ${ids.length < 3 ? `<div class="cmpadd rv"><span>Add a home</span><div>${pick.map(l => `<a href="#/compare/${[...ids, l.id].join(',')}">${esc(l.name)}</a>`).join('')}</div></div>` : ''}
      ${ids.length ? `<label class="diff rv"><input type="checkbox" id="onlyDiff"> Show only what differs</label>
      <div class="ctable" style="--n:${ls.length}">
        <div class="ch"><span></span>${ls.map((l, i) => `<div class="cc">${U.pic(l, PAL[i % 3])}<h3>${esc(l.name)}</h3><div class="cx"><a class="lk" href="#home/${l.id}">View home</a><a class="rm" href="#/compare/${ids.filter(x => x !== l.id).join(',')}">Remove</a></div></div>`).join('')}</div>
        ${rows.map(([k, f]) => { const vals = ls.map(f); const same = vals.every(x => x === vals[0]); return `<div class="cr ${same ? 'same' : ''}"><span>${k}</span>${vals.map(x => `<b>${esc(x)}</b>`).join('')}</div>`; }).join('')}
        <div class="cr sub same"><span>Brickloop assessment <small>${checks.length} checks, from title to flooding</small></span>${ls.map(() => '<b class="pend">Pending</b>').join('')}</div>
      </div>
      <p class="fine dk">Assessments appear only after a real review. <a class="lk" href="#/how-we-assess">What we check</a></p>
      ${ls.length > 1 ? `<div class="cmpgo rv"><p>Shortlisted these? See them on one day.</p><button class="btn" data-lead="site_visit" data-home="${esc(ls.map(l => l.name).join(', '))}" data-title="Visit these homes together">Book visits to all ${ls.length}</button></div>` : ''}` : ''}
    </div></section>` + cta();
    const od = $('#onlyDiff'); od && od.addEventListener('change', () => $('.ctable').classList.toggle('od', od.checked));
    return 'Compare homes';
  }

  /* ================= Zones ================= */
  const Z = [
    { id: 'North Bengaluru', k: 'n', pal: 'gold', scene: 'city', areas: 'Hebbal · Yelahanka · Devanahalli', t: 'Towards the airport.', d: 'Newer layouts and towers along the airport road, with more land and fewer old neighbourhoods.', q: ['How long is the Hebbal stretch at 9 am on a weekday?', 'Where does water come from in the newer layouts?', 'Is the home under a flight path?'] },
    { id: 'East Bengaluru', k: 'e', pal: 'dawn', scene: 'ready', areas: 'Whitefield · Sarjapur Road · Outer Ring Road', t: 'Where the tech parks are.', d: 'Busy office corridors, gated communities and the longest weekday commutes to match.', q: ['How does the Outer Ring Road commute look at peak hour?', 'Is the society on piped water, borewells or tankers?', 'Has this street flooded in a heavy monsoon?'] },
    { id: 'South Bengaluru', k: 's', pal: 'dusk', scene: 'villament', areas: 'Kanakapura Road · Banashankari · Electronic City', t: 'Old neighbourhoods, new edges.', d: 'Settled areas close in, and newer projects further out along the main roads.', q: ['How far is the nearest working metro station, on foot?', 'Is the plot near a lake buffer zone?', 'What will the drive to Electronic City or the centre take?'] },
    { id: 'West Bengaluru', k: 'w', pal: 'gold', scene: 'launch', areas: 'Rajajinagar · Magadi Road · Mysuru Road', t: 'Established and changing.', d: 'Older, well-connected neighbourhoods where many new homes replace old ones.', q: ['How old are the approvals on a redevelopment?', 'Is the road in front planned for widening?', 'Where will visitors park?'] },
    { id: 'Central Bengaluru', k: 'c', pal: 'dawn', scene: 'canopy', areas: 'The centre · MG Road · Shivajinagar', t: 'Few homes, high stakes.', d: 'Very little new housing. Most of what comes up is redevelopment on small plots.', q: ['How old is the building, and its structure?', 'What do the approvals allow on this plot?', 'Is the home inside a heritage or restricted zone?'] },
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
    $('#zpanel').innerHTML = `<div class="plate ${z.pal}">${S[z.scene]()}</div>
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
  const Q4 = [
    ['Who is building it?', 'The developer', ['Finished projects, visited in person', 'Promised against actual handover dates', 'Complaints and cases on public records', 'Who runs the building after handover']],
    ['Is the paperwork clean?', 'Title and approvals', ['Title chain and encumbrance certificate, read by a lawyer', 'Khata and the approved building plan', 'K-RERA registration and its filings', 'Commencement and occupancy certificates']],
    ['What will it really cost?', 'The all-in price', ['GST, stamp duty and registration', 'Parking, clubhouse, deposits and charges', 'The payment plan, by stage of construction', 'Prices of nearby homes, resale included']],
    ['Will the neighbourhood hold up?', 'The address', ['The weekday commute at peak hours', 'Water source, in summer as well', 'Flooding and drainage after rain', 'Schools, hospitals and what is being built nearby']],
  ];
  function assess(v) {
    v.innerHTML = hero('How we assess', 'How a home <em>earns a yes.</em>', 'The method behind every listing: who looks, what they check, and how each finding is labelled.') + `
    <section class="sec"><div class="wrap">
      <h2 class="sr">The five steps</h2><ol class="flow">${[['Listen', 'You tell us how you live, work and pay.'], ['Shortlist', 'We cut the market down to homes that fit.'], ['Review', 'Each one faces the four questions below.'], ['Report', 'You get findings with a label on every line.'], ['Stay', 'We are there through the visit, the offer and the agreement.']].map(([t, d], i) => `<li class="rv d${i % 4}"><span class="n">0${i + 1}</span><h3>${t}</h3><p>${d}</p></li>`).join('')}</ol>
      ${draft('Process wording for Brickloop to confirm.')}
    </div></section>
    <section class="sec ivory"><div class="wrap"><div class="center"><p class="eyebrow dk rv">The checklist</p><h2 class="h-xl rv d1">Sixteen things, <em>checked.</em></h2></div>
      <div class="q4g">${Q4.map(([q, k, items], i) => `<div class="q4c rv d${i}"><span class="n">0${i + 1} · ${k}</span><h3>${q}</h3><ul>${items.map(t => `<li>${t}</li>`).join('')}</ul></div>`).join('')}</div></div></section>
    <section class="sec dark"><div class="wrap"><div class="center"><p class="eyebrow rv">Labels</p><h2 class="h-xl rv d1">You always know <em>how sure we are.</em></h2></div>
      <div class="lbls">${[['ver', 'Verified', 'We saw the original document or checked it at the source.'], ['own', 'Owner-provided', 'The developer or seller told us. We say so and do not vouch for it.'], ['est', 'Estimate', 'Our working figure, with the method written beside it.'], ['pen', 'Pending', 'Not checked yet. Nothing is filled in until it is.']].map(([c, t, d], i) => `<div class="lb rv d${i}"><span class="chip ${c}">${t}</span><p>${d}</p></div>`).join('')}</div>
      <div class="verdict rv"><h3>Your decision</h3><p>For every property we advise on, you receive our analysis: what we reviewed, what we found and what deserves a closer look. Whether to proceed is always your call.</p></div>
      ${draft()}</div></section>` + cta();
    return 'How we assess';
  }

  /* ================= The Yes Test ================= */
  const YT = [
    ['The builder', 'Have you walked through a finished project by this developer?', 'Visit one that is five or more years old and talk to the people living there.'],
    ['The builder', 'Do you know how late their recent projects were handed over?', 'Compare promised and actual possession dates in K-RERA records and with residents.'],
    ['The builder', 'Do you know who will run the building after handover?', 'Ask about the maintenance agency, the charges and when the residents’ association takes over.'],
    ['The paperwork', 'Have you looked up the project’s K-RERA registration yourself?', 'Match the registration number, approved plan and completion date with what the sales team told you.'],
    ['The paperwork', 'Has a lawyer read the title documents and encumbrance certificate?', 'Ask for at least thirty years of title history, read by a lawyer who works for you.'],
    ['The paperwork', 'Is the possession date, with a penalty for delay, written into the agreement?', 'A date in the brochure is a hope. A date in the agreement is a promise.'],
    ['The cost', 'Do you know the all-in price, not just the quoted one?', 'Add GST, stamp duty, registration, parking, deposits and charges. The true cost tool helps.'],
    ['The cost', 'Is your payment plan tied to construction stages, not calendar dates?', 'Stage-linked payments mean you pay as the building rises, not before.'],
    ['The cost', 'Could you keep paying the EMI if your income paused for six months?', 'Keep a buffer for the EMI, the rent you pay until possession and the interiors.'],
    ['The address', 'Have you made the commute at 9 am on a weekday?', 'Drive it both ways at peak hours, from the gate to your desk.'],
    ['The address', 'Do you know where the water comes from, in summer too?', 'Piped supply, borewells or tankers. Ask the residents nearby, not only the sales office.'],
    ['The address', 'Have you seen the street after heavy rain?', 'Low-lying roads show themselves within an hour of a downpour.'],
  ];
  let yt = { i: 0, a: [] };
  function drawYes() {
    const box = $('#yt');
    if (yt.i >= YT.length) {
      const open = YT.map((q, i) => ({ q, a: yt.a[i] })).filter(x => x.a !== 'yes');
      const ch = [...new Set(YT.map(q => q[0]))];
      box.innerHTML = `<div class="ytres">
        <p class="eyebrow">Your Yes list</p>
        <h2 class="h-xl">${open.length ? `${open.length} ${open.length === 1 ? 'thing' : 'things'} to settle <em>before you say yes.</em>` : 'You have asked <em>the hard questions.</em>'}</h2>
        <p class="lede">This is a list for you, not a score for any property.</p>
        ${ch.map(c => { const xs = open.filter(x => x.q[0] === c); return xs.length ? `<div class="ytg"><h3>${c}</h3><ul>${xs.map(x => `<li><span class="chip ${x.a === 'no' ? 'no' : 'ns'}">${x.a === 'no' ? 'No' : 'Not sure'}</span><div><b>${esc(x.q[1])}</b><p>${esc(x.q[2])}</p></div></li>`).join('')}</ul></div>` : ''; }).join('')}
        <div class="links">${open.length ? `<button class="btn" data-lead="second_opinion" data-open="${esc(open.map(x => x.q[1].replace(/\?$/, '')).join('; ').slice(0, 200))}" data-title="Go through my list with an advisor">Go through it with an advisor</button>` : '<button class="btn" data-lead="shortlist">Get a shortlist</button>'}<button class="lk" data-ytprint>Print this list</button><button class="lk" data-ytagain>Start again</button></div></div>`;
      return;
    }
    const [c, q, tip] = YT[yt.i];
    box.innerHTML = `<div class="ytq">
      <div class="ytp" aria-hidden="true">${YT.map((_, i) => `<i class="${i < yt.i ? 'd' : i === yt.i ? 'c' : ''}"></i>`).join('')}</div>
      <p class="eyebrow">${c} · ${yt.i + 1} of ${YT.length}</p>
      <h2 class="ytt" tabindex="-1">${esc(q)}</h2>
      <p class="yttip">${esc(tip)}</p>
      <div class="yta" role="group" aria-label="Your answer">${[['yes', 'Yes'], ['ns', 'Not sure'], ['no', 'No']].map(([k, t]) => `<button data-yt="${k}" aria-pressed="${yt.a[yt.i] === k}">${t}</button>`).join('')}</div>
      ${yt.i ? '<button class="ytback" data-ytback>Back</button>' : ''}</div>`;
    const h = $('.ytt'); h && h.focus({ preventScroll: true });
  }
  function yes(v) {
    yt = { i: 0, a: [] };
    v.innerHTML = `<section class="yt dark"><div class="wrap">
      <div class="ythead"><p class="eyebrow">The Yes Test</p><h1 class="h-hero">Twelve questions <em>before yes.</em></h1><p class="lede">Answer honestly. You get a list of what to settle, nothing else. Your answers stay on this page unless you choose to send them to an advisor.</p></div>
      <div id="yt" aria-live="polite"></div></div></section>` + cta('Stuck on one of the twelve? An advisor can work through it with you.');
    drawYes();
    return 'The Yes Test';
  }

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
  function cost(v) {
    v.innerHTML = hero('The true cost', 'The price after <em>the price.</em>', 'The quoted figure is where the bill starts. Change any number to see your own all-in cost.') + `
    <section class="sec tcsec"><div class="wrap"><div class="tcgrid">
      <form class="tcin rv" onsubmit="return false">
        <label class="tcchk"><input type="checkbox" id="tcready"> The home is ready to move, with an occupancy certificate</label>
        ${TC.map(([id, t, kind, d, note]) => `<label class="tcf" ${id === 'gst' ? 'id="tcgst"' : ''}><span>${t}${note ? `<small>${note}</small>` : ''}</span><div><input id="tc-${id}" type="number" inputmode="decimal" ${id === 'base' ? 'required min="0.01"' : 'min="0"'} ${kind === 'pct' ? 'max="100"' : ''} step="any" value="${d}"><em>${kind === 'pct' ? '%' : '₹'}</em></div></label>`).join('')}
      </form>
      <div class="tcout dark rv d1" id="tcout" aria-live="polite"></div>
    </div>
    <p class="tcnote">Figures use Karnataka’s current rates for homes priced above ₹45 lakh. Stamp duty, registration, and cess and surcharge are charged on the higher of the sale price or the government guidance value. These rates are set by the government and can change; earlier agreements and some exemptions may also be charged differently. The result is an estimate, not financial or legal advice.</p>
    </div></section>` + cta('Have a real quote? We will list every charge in it.', { intent: 'second_opinion', button: 'Check my quote', title: 'Check the charges in my quote', msg: 'Please check the charges in a quote I have.' });
    $('.tcin').addEventListener('input', drawCost);
    drawCost();
    return 'The true cost';
  }

  /* ================= Journal ================= */
  const J = [
    { s: 'read-a-brochure', t: 'How to read a property brochure', k: 'Guide', m: 6, pal: 'gold', scene: 'apartment', d: 'Seven lines every brochure uses, and the question that sits behind each.', full: true },
    { s: 'k-rera-in-ten-minutes', t: 'Ten minutes on the K-RERA website', k: 'Guide', m: 5, pal: 'dawn', scene: 'ready', d: 'What to look up before a site visit, and what to bring back to the sales office.', full: true },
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
        <div class="wrap"><div class="plate ${a.pal} artplate rv">${S.wide(['villa', 'rowvilla', 'villament', 'plot', 'launch', 'ready'].includes(a.scene) ? a.scene : 'apartment', 1600, 700)}</div></div>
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
      <a class="jfeat rv" href="#/journal/${f.s}"><div class="plate ${f.pal}">${S.wide('apartment', 1600, 760)}</div>
        <div class="jt"><span class="eyebrow dk">${f.k} · ${f.m} min read</span><h2 class="h-l">${esc(f.t)}</h2><p>${esc(f.d)}</p><span class="lk">Read</span></div></a>
      <div class="jgrid">${rest.filter(a => ART[a.s]).map((a, i) => `<a href="#/journal/${a.s}" class="jc rv d${i % 3}"><div class="plate ${a.pal}">${S[a.scene]()}</div>
        <span class="eyebrow dk">${a.k} · ${a.m} min read</span><h3>${esc(a.t)}</h3><p>${esc(a.d)}</p><span class="lk">Read</span></a>`).join('')}</div>
      ${draft('Both articles are written for Brickloop to review.')}
    </div></section>` + cta();
    return 'Journal';
  }

  /* ================= About ================= */
  function about(v) {
    v.innerHTML = hero('About Brickloop', 'We would rather you say <em>no</em> than say yes too soon.', 'Brickloop Advisors helps people buy homes in Bengaluru with clear, careful advice.') + `
    <section class="sec"><div class="wrap"><div class="plate gold abplate rv" data-grow>${S.city(1600, 720)}</div></div></section>
    <section class="sec dark manifesto"><div class="wrap">
      <p class="eyebrow rv">What we believe</p>
      ${['A home is the biggest yes most people ever say.', 'It should be <em>earned</em>, not sold.', 'So we ask the hard questions first,', 'and we tell you when the answer is <em>no.</em>'].map((t, i) => `<p class="mline rv d${i % 4}">${t}</p>`).join('')}
    </div></section>
    <section class="sec"><div class="wrap"><div class="center"><p class="eyebrow dk rv">Our promises</p><h2 class="h-xl rv d1">What you can <em>hold us to.</em></h2></div>
      <div class="three two">${[['No pressure', 'You set the pace. We never use countdown timers, scarcity claims or pop-ups to hurry a decision.'], ['Clear analysis, your decision', 'For every property we advise on, you receive our analysis: what we reviewed, what we found and what deserves a closer look. Whether to proceed is always your call.']].map(([t, d], i) => `<div class="tc rv d${i + 1}"><span class="n">0${i + 1}</span><h3>${t}</h3><p>${d}</p></div>`).join('')}</div>
      ${draft('Promises for Brickloop to approve before they are published.')}</div></section>
    <section class="sec"><div class="wrap"><div class="facts">${[['Trade name', 'Brickloop'], ['GSTIN', '29KENPS1135D1Z6'], ['K-RERA agent registration', 'PRM/KA/RERA/1251/446/AG/250514/005771'], ['Registered address', 'Ground Floor, Building No 7, RNR Meadows, Akash Nagar, B Narayanapura, Bengaluru, 560016'], ['Contact', '+91 63628 80197 · info@brickloop.co.in']].map(([k, d]) => `<div><span>${k}</span><b>${esc(d)}</b></div>`).join('')}</div></div></section>` + cta();
    return 'About Brickloop';
  }

  /* ================= Contact ================= */
  function contact(v) {
    v.innerHTML = hero('Speak to an advisor', 'Tell us what <em>matters.</em>', 'A Brickloop advisor will call you back. No pressure, no spam.', 'tight') + `
    <section class="sec ctsec"><div class="wrap"><div class="ctgrid">
      <div class="cform rv">${window.BLLead ? window.BLLead.form('callback', { full: true, title: false, lede: false, alt: false, page: 'contact' }) : ''}</div>
      <aside class="ctside rv d1"><h2 class="sr">Other ways to reach us</h2>
        <div class="cblock"><span class="eyebrow dk">Call</span><a href="tel:+916362880197">+91 63628 80197</a></div>
        <div class="cblock"><span class="eyebrow dk">WhatsApp</span><a href="https://wa.me/916362880197" target="_blank" rel="noopener">Message us on WhatsApp</a></div>
        <div class="cblock"><span class="eyebrow dk">Email</span><a href="mailto:info@brickloop.co.in">info@brickloop.co.in</a></div>
        <div class="cblock"><span class="eyebrow dk">Registered address</span><span>Ground Floor, Building No 7, RNR Meadows, Akash Nagar, B Narayanapura, Bengaluru, 560016</span></div>
      </aside>
    </div></div></section>`;
    return 'Speak to an advisor';
  }

  function privacy(v) {
    v.innerHTML = hero('Privacy notice', 'How Brickloop uses your information.', '') + `
    <section class="sec"><div class="wrap narrow privacy-copy">
      <h2>What we collect</h2><p>When you contact Brickloop, we collect your name, mobile number, the details you submit, and your contact choices. If you use an account, we also collect your email address.</p>
      <h2>How we respond</h2><p>Brickloop’s authorised team uses your details to handle your request. Your request is stored in Brickloop’s database and may be copied to Brickloop’s customer records so the team can follow up. When you agree on a form, we may contact you about that request on WhatsApp or by phone, starting with the way you prefer. We never send spam.</p>
      <h2>Expressions of interest</h2><p>Every EOI is completed with a call from a Brickloop advisor. For an online EOI, the developer sends you a one-time password (OTP) and, if the EOI is paid, a secure payment link. For an offline EOI, an advisor meets you to complete the developer’s form and collect a cheque drawn in the developer’s name. We share your details with the developer named on the project only after you agree.</p>
      <p>EOI payments and bankable cheques always go to the developer, never to Brickloop or an advisor, and this website never collects payments, KYC documents or cheque images. If you tell us at any stage that you are no longer interested, we close your EOI and will not contact you about it again.</p>
      <h2>How long we keep your information</h2><p>We keep your request while we handle it, and afterwards for as long as Brickloop needs it for its records or the law requires. You can ask us to delete it at any time. The developer is responsible for its copies after receiving an EOI.</p>
      <h2>Contact us about your data</h2><p>To ask about your data, request a correction or deletion, or withdraw permission for future contact, email <a class="lk" href="mailto:info@brickloop.co.in">info@brickloop.co.in</a>.</p>
      ${draft('Privacy wording for Brickloop to approve before launch.')}
    </div></section>`;
    return 'Privacy notice';
  }

  /* ================= Not found ================= */
  const nf = v => { v.innerHTML = hero('Page not found', 'This page <em>does not exist.</em>', '') + `<section class="sec"><div class="wrap center"><a class="lk" href="#top">Back to the homepage</a></div></section>`; return 'Not found'; };
  const missingHome = v => catalog.message ? catalogPage(v, 'Home listing') :
    catalogPage(v, 'Home listing', 'This home is no longer listed.', '<a class="lk" href="#/homes">See available homes</a>');

  const routes = { homes, compare, 'missing-home': missingHome, zones: hoods, neighbourhoods: hoods, 'how-we-assess': assess, 'yes-test': yes, 'true-cost': cost, journal, about, contact, privacy };
  window.BLPages = {
    // Other scripts (account.js) add their pages here and reuse the page parts.
    add(name, fn) { routes[name] = fn; },
    parts: { hero, draft, sel, cta },
    render(path, v) {
      const [pathname, query] = path.split('?');
      const [k, arg, ...rest] = pathname.split('/');
      const t = k === 'homes' ? homes(v, query) : (routes[k] || nf)(v, arg, rest);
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
    if (t.closest('[data-hreset]')) updateHomeFilters({ type: 'all', mm: '', band: '', status: '', list: 'all' });
    const y = t.closest('[data-yt]'); if (y) { yt.a[yt.i] = y.dataset.yt; yt.i++; drawYes(); $('.yt').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }); }
    if (t.closest('[data-ytback]')) { yt.i = Math.max(0, yt.i - 1); drawYes(); }
    if (t.closest('[data-ytagain]')) { yt = { i: 0, a: [] }; drawYes(); }
    if (t.closest('[data-ytprint]')) print();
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
