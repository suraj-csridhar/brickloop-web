/* Brickloop enquiries: book a site visit, get a call back, the price sheet, a shortlist or a second opinion.
   A visitor gives a name and a mobile number or an email address (QA 23 Dec, BL-QA-002: either one is enough).
   Someone signed in only ticks the consent box: the account's name, mobile and email are used. Each request is saved in
   the Brickloop database through one public function (submit_lead), which checks it and limits repeats.
   This file loads before the rest of the site, so pages can draw its forms while they render. */
(() => {
  const C = window.BL_CONFIG || {};
  const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const home = id => (id && window.BLUI && window.BLUI.byId(id)) || null;

  const TEL = '+916362880197', TEL_TXT = '+91 63628 80197';
  const wa = t => 'https://wa.me/916362880197?text=' + encodeURIComponent(t || 'Hi Brickloop, I am looking for a home in Bengaluru.');
  const consentVersion = () => (window.BL_CONFIG && window.BL_CONFIG.consentVersion) || 'draft-1';
  // One consent line covers both ways of reaching someone. The WhatsApp or call choice only says which comes first.
  // The no-spam reassurance sits under the box as a note, because it is a promise from Brickloop, not something to agree to.
  const CONSENT = 'I agree that Brickloop may contact me about this request by WhatsApp, phone or email.';
  const NO_SPAM = 'No spam. We contact you only about this request.';
  const BUDGETS = ['Under ₹1 Cr', '₹1 to 2 Cr', '₹2 to 4 Cr', 'Above ₹4 Cr', 'Not decided yet'];
  const AREAS = () => [...((window.BL && window.BL.markets) || []), 'Anywhere in Bengaluru'];
  const KINDS = ['Apartment', 'Villa', 'Row villa', 'Villament', 'Plot', 'Not sure yet'];
  // BL-024: the requirement form. Only name, mobile and consent are needed; every answer below is optional.
  const PURPOSE = [['self_use', 'To live in'], ['investment', 'As an investment']];
  const TYPES = ['Apartment', 'Villa', 'Row villa', 'Villament', 'Plot'];
  const SIZES = ['1 BHK', '2 BHK', '3 BHK', '4 BHK or more'];
  const BUY = ['Within 3 months', 'Within 6 months', 'Within a year', 'Just exploring'];

  // What each kind of request is called, what it promises, and its button
  const INTENT = {
    site_visit: {
      h: l => l ? `Book a visit to ${l.name}` : 'Book a site visit',
      p: 'Pick a time that suits you. An advisor will follow up to confirm it.',
      b: 'Request the visit', ok: 'Your visit request is in.',
    },
    callback: {
      h: () => 'Get a call back',
      p: 'An advisor calls you to understand what you need. No pressure, no spam.',
      b: 'Request a call back', ok: 'Your call back request is in.',
    },
    price: {
      h: l => l ? `Price sheet for ${l.name}` : 'Get the price sheet',
      p: 'An advisor shares the current price sheet and floor plans, with every extra charge listed.',
      b: 'Send me the price sheet', ok: 'Your request for the price sheet is in.',
    },
    shortlist: {
      h: () => 'Tell us what you need',
      p: 'Your budget and areas are enough to start. An advisor looks across our selection and beyond, and tells you what we know about each home and what we do not yet.',
      b: 'Send my requirements', ok: 'Your requirements are in. An advisor will go through them with you. We look beyond our current selection, so finding the right home can take some time.',
    },
    second_opinion: {
      h: l => l ? `A second opinion on ${l.name}` : 'Get a second opinion',
      p: 'Tell us what you are weighing up. An advisor goes through it with you before you commit.',
      b: 'Ask for a second opinion', ok: 'Your request for a second opinion is in.',
    },
    // Section 6: the two business services. Their questions are in SERVICE_Q below.
    land_acquisition: {
      h: () => 'Land Acquisition',
      p: 'Tell us about the land you have or the land you need. An advisor gets back to you to talk it through.',
      b: 'Send to Brickloop', ok: 'Your land enquiry is in. An advisor will get back to you.',
    },
    retail_leasing: {
      h: () => 'Retail Leasing',
      p: 'Tell us about the location you need or the property you have. An advisor gets back to you to talk it through.',
      b: 'Send to Brickloop', ok: 'Your retail leasing enquiry is in. An advisor will get back to you.',
    },
  };

  /* ---------- Section 6: what each service asks. Role first; property details are always optional; no uploads. ---------- */
  const SERVICE_Q = {
    land_acquisition: {
      roles: [['landowner', 'I own land, or act for the owner'], ['developer', 'I am a developer looking for land']],
      loc: { landowner: 'Where is the land?', developer: 'Where do you need land?' },
      size: { landowner: 'Extent of the land', developer: 'Extent you need' },
      units: ['Acres', 'Guntas', 'Sq ft', 'Sq m'],
      structure: ['Outright sale or purchase', 'Joint development', 'Joint venture', 'Land aggregation', 'Open to options'],
      details: 'Survey number, road access, title or anything else that helps. Please do not send documents here.',
    },
    retail_leasing: {
      roles: [['occupier', 'I need a location for my business'], ['owner', 'I own a property to lease']],
      loc: { occupier: 'Preferred location', owner: 'Where is the property?' },
      size: { occupier: 'Area needed (sq ft)', owner: 'Area available (sq ft)' },
      lease: ['Standard lease', 'Long lease', 'Build-to-suit (BTS)', 'Open to options'],
      timeline: ['Within 3 months', '3 to 6 months', '6 to 12 months', 'Flexible'],
      details: 'Frontage, floor, parking, current use or anything else that helps. Please do not send documents here.',
    },
  };
  const isService = intent => intent in SERVICE_Q;

  /* ---------- Remember the person for the rest of this visit, so a second request is one tap ---------- */
  const me = () => { try { return JSON.parse(sessionStorage.getItem('bl-lead') || '{}'); } catch (e) { return {}; } };
  const keep = o => { try { sessionStorage.setItem('bl-lead', JSON.stringify(o)); } catch (e) { /* fine without it */ } };

  /* ---------- Signed in (BL-QA-002): the account's name, mobile and email, so the visitor is not asked for them again.
     The database fills the same gaps from the account, so a form sent with these fields left empty still works. ---------- */
  let acct = null;
  async function loadAcct() {
    const db = window.BLDB;
    if (!db) return;
    let s = null;
    try { s = (await db.auth.getSession()).data.session; } catch (e) { s = null; }
    if (!s) {
      acct = null;
      // Signed out on a shared device: no form keeps the last account's contact.
      $$('form.lead[data-acct]').forEach(f => { delete f.dataset.acct; const w = $('.lwho', f); if (w) w.hidden = true; $('.lme', f).hidden = false; f.elements.contact.required = true; sync(f); });
      return;
    }
    let p = {};
    try { const r = await db.from('profiles').select('full_name, phone').eq('id', s.user.id).maybeSingle(); p = (r && r.data) || {}; } catch (e) { p = {}; }
    acct = { name: (p.full_name || '').trim(), phone: (p.phone || '').trim(), email: (s.user.email || '').trim() };
    $$('form.lead').forEach(signedIn);
  }
  // Enough on file to send without typing: a verified sign-in email, or a mobile on the account (the name is optional now).
  const acctReady = () => !!(acct && (acct.phone || acct.email));
  document.addEventListener('bl-session', loadAcct);
  /* ---------- Where this visit came from (BL-024): the campaign tags on the first page of the visit, and the site that sent it.
     Kept for the visit only, sent with any request, and never the full address of the other site (no query string). ---------- */
  const ATTR = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'];
  function source() {
    try { const had = JSON.parse(sessionStorage.getItem('bl-src') || 'null'); if (had) return had; } catch (e) { /* read it again */ }
    const a = {}, q = new URLSearchParams(location.search), hq = new URLSearchParams((location.hash.split('?')[1]) || '');
    ATTR.forEach(k => { const v = (q.get(k) || hq.get(k) || '').trim(); if (v) a[k] = v.slice(0, 200); });
    try { if (document.referrer) { const u = new URL(document.referrer); if (u.host && u.host !== location.host) a.referrer = (u.origin + u.pathname).slice(0, 200); } } catch (e) { /* no referrer */ }
    a.landing_page = (location.pathname + location.hash.split('?')[0]).slice(0, 200);
    try { sessionStorage.setItem('bl-src', JSON.stringify(a)); } catch (e) { /* fine without it */ }
    return a;
  }
  source();

  /* ---------- BL-025: once an enquiry is saved, nudge the CRM sync. The request carries nothing: the Edge Function reads the
     saved queue itself, so the page cannot change what reaches the CRM. Silent either way, and the enquiry is already safe. ---------- */
  function crmKick() {
    if (C.crmSync !== true || !C.url) return;
    try { fetch(C.url.replace(/\/+$/, '') + '/functions/v1/crm-sync', { method: 'POST', mode: 'no-cors', keepalive: true }).catch(() => {}); } catch (e) { /* the queue is retried later */ }
  }

  /* ---------- The same request twice in one visit is not sent again ---------- */
  const sent = () => { try { return JSON.parse(sessionStorage.getItem('bl-sent') || '{}'); } catch (e) { return {}; } };
  const remember = (sig, ref) => { try { sessionStorage.setItem('bl-sent', JSON.stringify({ ...sent(), [sig]: ref })); } catch (e) { /* fine without it */ } };

  /* ---------- The form (Section 8: one compact, single-column form) ----------
     "How can we help?" first: for Homes, Find a home, Review a shortlisted home or Compare my options, with the action the
     visitor came from already chosen; for Land Acquisition and Retail Leasing, Section 6's role choices. Then one field,
     Mobile number or email (a signed-in visitor sees their contact masked, with Change), the channel (WhatsApp or a phone
     call for a mobile, email for an email address), and one unticked consent box naming Brickloop, this request and that
     channel. Name, budget, timeline, location and the service's own details are under Add details (optional). Developer
     sharing has its own optional box. Send request. No sign-in, countdown, pop-up or callback the visitor did not ask for. */
  const RVC = () => window.BLReviewCore;
  const HELP = [['find', 'Find a home', 'shortlist'], ['review', 'Review a shortlisted home', 'second_opinion'], ['compare', 'Compare my options', 'second_opinion']];
  const helpIntent = h => (HELP.find(x => x[0] === h) || [])[2];
  const REQ = { site_visit: 'my site visit request', callback: 'my request', price: 'my price sheet request', shortlist: 'my home search',
    second_opinion: 'my request for a second opinion', land_acquisition: 'my land enquiry', retail_leasing: 'my retail leasing enquiry' };
  const reqName = (intent, help) => help === 'compare' ? 'my request to compare homes' : REQ[intent] || 'my request';
  // What a second opinion gives the buyer, and the fee, said before anything is sent. The fee line comes from config
  // (secondOpinionFee) once Brickloop confirms it; until then it says a fee is always given in writing before any commitment.
  const feeLine = () => (C.secondOpinionFee && String(C.secondOpinionFee).trim())
    || 'Any fee is told to you in writing before you commit to anything. If you buy through Brickloop’s channel partnership, the developer may pay us a commission.';
  const opinionNote = id => `<div class="lso" id="${id}-so"><p><b>What you receive:</b> a written Decision Note from a Brickloop advisor, reviewed before it reaches your account: the action we recommend, the trade-off, and what would change it.</p>
    <p><b>Fee:</b> ${esc(feeLine())} <a class="lk" href="#/about" target="_blank" rel="noopener">About and fees<span class="sr"> (opens in a new tab)</span></a></p></div>`;

  let n = 0;
  const chips = (id, name, legend, opts, type = 'radio', pick) => `<fieldset class="chips"><legend>${legend}</legend>${opts.map((t, i) =>
    `<label><input type="${type}" name="${name}" value="${esc(t)}" id="${id}-${name}-${i}"${t === pick ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('')}</fieldset>`;
  const select = (id, name, label, opts, pick) => `<label class="sel"><span>${label}</span><select id="${id}-${name}" name="${name}"><option value="">${name === 'area' ? 'Choose an area' : 'Choose one'}</option>${opts.map(t => `<option${t === pick ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;

  // o: project, unit, units (list), area, home (names), msg, open (YES Test answers), openAgreed, help, role, title, lede, page, profile
  function form(intent, o = {}) {
    const I = INTENT[intent] || INTENT.callback, l = home(o.project), id = 'lf' + (++n);
    const R = RVC(), pre = acctReady() ? acct : null, kept = me();
    const svc = isService(intent), contextual = intent === 'site_visit' || intent === 'price';
    // The originating action, preselected. A call back from a generic button chooses none of the three.
    const help = svc || contextual ? '' : (o.help || (intent === 'second_opinion' ? 'review' : intent === 'shortlist' ? 'find' : ''));
    const units = o.units || (l && l.units ? l.units.map(u => u[0]) : []);
    const preContact = pre ? (pre.phone || pre.email) : '', contact = pre ? '' : (kept.contact || kept.phone || kept.email || '');
    const kind = R ? R.contactKind(preContact || contact) : 'empty', chans = R ? R.channelsFor(kind) : [];
    const ch = chans.includes(kept.channel) ? kept.channel : chans[0] || '';
    const helpSet = svc || contextual ? '' : `<fieldset class="chips lhelp" id="${id}-help"><legend>How can we help?</legend>${HELP.map(([v, t], i) =>
      `<label><input type="radio" name="help" value="${v}" id="${id}-help-${i}"${help === v ? ' checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>`;
    const about = contextual ? `<p class="lctx"><b>Request:</b> ${esc(I.h(l))}</p>` : '';
    // Section 6 role choices for the two business services (required); everything else they ask is optional below.
    const roleSet = svc ? serviceRoles(intent, id, o.role) : '';
    // The YES Test answers the visitor agreed to share on the previous step, shown so they can still leave them out.
    const shared = o.open ? (o.openAgreed
      ? `<div class="lshared"><p><b>Your YES Test answers go with this request.</b> ${esc(o.open)}</p><label class="consent"><input name="includeChecks" type="checkbox" checked><span>Include my YES Test answers</span></label></div>`
      : `<label class="consent"><input name="includeChecks" type="checkbox"><span>Share these open questions with my advisor<br>${esc(o.open)}</span></label>`) : '';
    const who = pre ? `<div class="lwho"><p class="lwho-t">Contact: <span class="lmask">${esc(R ? R.mask(preContact) : '')}</span></p><button type="button" class="lk" data-lchange>Change</button></div>` : '';
    const reach = `<div class="lme"${pre ? ' hidden' : ''}><div class="fld"><label class="inp"><span>Mobile number or email</span><input id="${id}-contact" name="contact" autocomplete="on" inputmode="email" maxlength="254" value="${esc(contact)}" aria-describedby="${id}-contact-h ${id}-contact-e"${pre ? '' : ' required'}></label>
      <p class="hint" id="${id}-contact-h">A 10-digit mobile, + and your country code, or an email address.</p><p class="err" id="${id}-contact-e"></p></div></div>`;
    const chanSet = `<fieldset class="chips reach" id="${id}-reach"${chans.length > 1 ? '' : ' hidden'}><legend>How should we contact you?</legend>
      <label><input type="radio" name="reach" value="whatsapp" id="${id}-reach-0"${ch === 'whatsapp' ? ' checked' : ''}><span>WhatsApp</span></label>
      <label><input type="radio" name="reach" value="phone" id="${id}-reach-1"${ch === 'phone' ? ' checked' : ''}><span>A phone call</span></label></fieldset>
      <p class="hint lemail" id="${id}-byemail"${ch === 'email' ? '' : ' hidden'}>We’ll reply by email.</p>`;
    const consentTxt = R ? R.consentText(reqName(intent, help), ch) : CONSENT;
    // Add details (optional): name, and only what fits the request
    let more = `<div class="fld"><label class="inp"><span>Your name</span><input id="${id}-name" name="name" autocomplete="name" maxlength="120" value="${esc(pre ? '' : kept.name || '')}"></label></div>`;
    if (svc) more += serviceDetails(intent, id, o.role);
    else {
      const inList = o.area && AREAS().includes(o.area);
      if (intent === 'site_visit') more += chips(id, 'visit_day', 'When would you like to visit?', ['This weekend', 'A weekday', 'Not sure yet']) + chips(id, 'time', 'Time of day', ['Morning', 'Afternoon', 'Evening']);
      if (intent === 'price' && units.length > 1) more += chips(id, 'unit', 'Which home?', units, 'radio', o.unit);
      if (!contextual) more += `<div class="lmhomes"${help === 'review' || help === 'compare' ? '' : ' hidden'}><label class="inp"><span>Which home or homes?</span><input id="${id}-homes" name="homes" maxlength="200" autocomplete="off" value="${esc(o.home || '')}"></label></div>`;
      more += `${select(id, 'budget', 'Budget', BUDGETS, kept.budget)}${select(id, 'timeline', 'When do you plan to buy?', BUY, kept.timeline)}
        <label class="inp"><span>Preferred location</span><input id="${id}-location" name="location" maxlength="160" autocomplete="off" value="${esc(o.area || kept.location || '')}" aria-describedby="${id}-location-h"></label>
        <p class="hint" id="${id}-location-h">For example Hebbal or Thanisandra.${inList ? '' : ''}</p>`;
      if (intent === 'shortlist' && !o.profile) more += chips(id, 'purpose', 'Buying for', PURPOSE.map(x => x[1]));
      more += `<label class="inp ta"><span>Anything we should know</span><textarea name="message" rows="3" maxlength="${o.open ? 780 : 1000}"></textarea></label>`;
    }
    const profile = intent === 'shortlist' && o.profile ? `<label class="consent"><input type="checkbox" name="shareProfile" value="${esc(o.profile)}"><span>Include my Life Profile in this request<br>${esc(o.profile)}</span></label>` : '';
    const dev = svc ? '' : `<label class="consent ldev"><input type="checkbox" name="devShare" aria-describedby="${id}-dev-h"><span>Brickloop may also share my name and contact details with the developer of a home I ask about.</span></label>
      <p class="hint" id="${id}-dev-h">Optional. Leave it empty and we ask you before sharing anything with a developer.</p>`;
    const data = { intent, base: intent, help, role: svc ? (o.role || '') : '', sourcing: o.profile ? (o.sourcing ? 'search' : 'review') : '', project: l ? l.id : '', unit: o.unit || '', area: o.area || '', home: o.home || '', msg: o.msg || '', open: o.open || '', page: o.page || '' };
    const isSO = intent === 'second_opinion' || help === 'review' || help === 'compare';
    return `<form class="form lead lc" novalidate data-fid="${id}"${pre ? ' data-acct="1"' : ''} ${o.title === false ? '' : `aria-labelledby="${id}-h" `}${Object.entries(data).filter(([, v]) => v).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>
      ${o.title === false ? '' : `<h3 class="lh" id="${id}-h">${esc(o.title || I.h(l))}</h3>`}
      ${o.lede === false ? '' : `<p class="lp">${esc(o.lede || I.p)}</p>`}
      ${helpSet}${roleSet}${about}
      <div class="lsoBox"${isSO ? '' : ' hidden'}>${opinionNote(id)}</div>
      ${shared}
      ${who}${reach}${chanSet}
      <label class="consent lcons"><input type="checkbox" name="consent" required aria-describedby="${id}-consent-e"><span class="lcons-t">${esc(consentTxt)}</span></label>
      <p class="err" id="${id}-consent-e"></p>
      ${profile}${dev}
      <p class="hint">${esc(NO_SPAM)} <a class="lk" href="#/privacy" target="_blank" rel="noopener">Privacy notice<span class="sr"> (opens in a new tab)</span></a></p>
      <details class="lmore"${o.area || o.home ? ' open' : ''}><summary>Add details <i>Optional</i></summary>${more}</details>
      <div class="hp" aria-hidden="true"><label>Leave this empty <input name="website" tabindex="-1" autocomplete="off"></label></div>
      <button class="btn" type="submit" id="${id}-b">Send request</button>
      <p class="done" role="status" aria-live="polite"></p>
      ${o.alt === false ? '' : `<p class="lalt">Or <a class="lk" href="tel:${TEL}">call ${TEL_TXT}</a> <a class="lk" href="${esc(wa(waText(l)))}" target="_blank" rel="noopener">WhatsApp us</a></p>`}
    </form>`;
  }
  const waText = l => l ? `Hi Brickloop, I would like to know more about ${l.name}.` : '';

  // Section 6's role choices: the one thing Land Acquisition and Retail Leasing need.
  function serviceRoles(intent, id, role) {
    const Q = SERVICE_Q[intent];
    return `<fieldset class="chips srole lhelp" id="${id}-role" aria-describedby="${id}-role-e"><legend>How can we help?</legend>${Q.roles.map(([v, t], i) =>
      `<label><input type="radio" name="role" value="${v}" id="${id}-role-${i}"${role === v ? ' checked' : ''} required><span>${esc(t)}</span></label>`).join('')}</fieldset><p class="err" id="${id}-role-e"></p>`;
  }
  // Land: location, extent with its unit, structure. Retail: location, area, lease type, timeline. All optional, checked when given.
  function serviceDetails(intent, id, role) {
    const Q = SERVICE_Q[intent], r = Q.roles.some(x => x[0] === role) ? role : Q.roles[0][0];
    const err = k => `<p class="err" id="${id}-${k}-e"></p>`;
    const opts = list => list.map(t => `<option>${esc(t)}</option>`).join('');
    const sel = (k, label, list) => `<div class="fld"><label class="sel"><span>${label}</span><select id="${id}-${k}" name="${k}" aria-describedby="${id}-${k}-e"><option value="">Choose one</option>${opts(list)}</select></label>${err(k)}</div>`;
    const loc = `<div class="fld"><label class="inp"><span data-by-role='${esc(JSON.stringify(Q.loc))}'>${esc(Q.loc[r])}</span><input id="${id}-location" name="location" maxlength="160" autocomplete="off" aria-describedby="${id}-location-h ${id}-location-e"></label><p class="hint" id="${id}-location-h">Area, village or road</p>${err('location')}</div>`;
    const msg = `<label class="inp ta"><span>Property details</span><textarea name="message" rows="3" maxlength="1000" aria-describedby="${id}-message-h"></textarea></label>
      <p class="hint" id="${id}-message-h">${esc(Q.details)}</p>`;
    if (intent === 'land_acquisition') return loc + `
      <div class="unit-row"><div class="fld"><label class="inp"><span data-by-role='${esc(JSON.stringify(Q.size))}'>${esc(Q.size[r])}</span><input id="${id}-extent" name="extent" type="number" inputmode="decimal" min="0.01" max="1000000" step="any" aria-describedby="${id}-extent-e"></label>${err('extent')}</div>
      <div class="fld"><label class="sel"><span>Unit</span><select id="${id}-extent_unit" name="extent_unit" aria-describedby="${id}-extent_unit-e"><option value="">Choose</option>${opts(Q.units)}</select></label>${err('extent_unit')}</div></div>
      ${sel('structure', 'Preferred transaction structure', Q.structure)}` + msg;
    return loc + `
      <div class="fld"><label class="inp"><span data-by-role='${esc(JSON.stringify(Q.size))}'>${esc(Q.size[r])}</span><input id="${id}-area_sqft" name="area_sqft" type="number" inputmode="numeric" min="1" max="10000000" step="1" aria-describedby="${id}-area_sqft-e"></label>${err('area_sqft')}</div>
      ${sel('lease_type', 'Lease type', Q.lease)}${sel('timeline', 'Timeline', Q.timeline)}` + msg;
  }

  /* ---------- Keeping the form in step as the visitor types and picks ---------- */
  // The channel offered follows what is typed: a mobile offers WhatsApp or a phone call, an email goes by email.
  // The consent sentence names the channel; when the channel changes after the box was ticked, it is unticked again.
  function sync(fm) {
    const R = RVC(); if (!R) return;
    const f = fm.elements, typed = f.contact && !$('.lme', fm).hidden ? f.contact.value : '';
    const value = typed || (fm.dataset.acct === '1' && acct ? (acct.phone || acct.email) : '');
    const kind = R.contactKind(value), chans = R.channelsFor(kind), set = $(`#${fm.dataset.fid}-reach`, fm);
    set.hidden = chans.length < 2;
    let ch = chans.length > 1 ? (($('input[name="reach"]:checked', fm) || {}).value || 'whatsapp') : chans[0] || '';
    if (chans.length > 1 && !$('input[name="reach"]:checked', fm)) $('input[name="reach"][value="whatsapp"]', fm).checked = true;
    $(`#${fm.dataset.fid}-byemail`, fm).hidden = ch !== 'email';
    const t = R.consentText(reqName(fm.dataset.intent, fm.dataset.help), ch), sp = $('.lcons-t', fm);
    if (sp.textContent !== t) { if (f.consent.checked && sp.textContent) f.consent.checked = false; sp.textContent = t; }
    fm.dataset.channel = ch;
  }
  document.addEventListener('input', e => { const fm = e.target.closest('form.lead'); if (fm && e.target.name === 'contact') sync(fm); });
  document.addEventListener('change', e => {
    const fm = e.target.closest('form.lead'); if (!fm) return;
    if (e.target.name === 'reach') sync(fm);
    if (e.target.name === 'help') {
      const h = e.target.value; fm.dataset.help = h; fm.dataset.intent = helpIntent(h) || fm.dataset.base;
      $('.lsoBox', fm).hidden = !(h === 'review' || h === 'compare');
      const mh = $('.lmhomes', fm); if (mh) mh.hidden = !(h === 'review' || h === 'compare');
      sync(fm);
    }
    if (e.target.name === 'role') {
      $$('[data-by-role]', fm).forEach(sp => { try { const m = JSON.parse(sp.dataset.byRole); if (m[e.target.value]) sp.textContent = m[e.target.value]; } catch (x) { /* keep the label */ } });
      fm.dataset.role = e.target.value;
    }
  });
  // Change: a signed-in visitor gives another mobile or email for this request.
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-lchange]'); if (!b) return;
    const fm = b.closest('form.lead');
    $('.lwho', fm).hidden = true; $('.lme', fm).hidden = false; fm.elements.contact.required = true;
    fm.elements.contact.focus(); sync(fm);
  });
  // Forms drawn before the account loaded: fold the contact behind "Change" once it does.
  function signedIn(fm) {
    if (!acctReady() || fm.dataset.acct || (fm.elements.contact && fm.elements.contact.value)) return;
    const R = RVC();
    fm.dataset.acct = '1';
    $('.lme', fm).hidden = true; fm.elements.contact.required = false;
    const masked = esc(R ? R.mask(acct.phone || acct.email) : ''), had = $('.lwho', fm);
    if (had) { had.hidden = false; $('.lmask', had).innerHTML = masked; }
    else $('.lme', fm).insertAdjacentHTML('beforebegin', `<div class="lwho"><p class="lwho-t">Contact: <span class="lmask">${masked}</span></p><button type="button" class="lk" data-lchange>Change</button></div>`);
    sync(fm);
  }

  /* ---------- Section 6, kept: one contact form for three services. "How can we help?" picks Homes, Land Acquisition or
     Retail Leasing (a page can pick one first); each shows only its own questions. Switching keeps the contact and channel
     and asks for consent again. ---------- */
  const SERVICES = [['homes', 'Homes', 'callback'], ['land', 'Land Acquisition', 'land_acquisition'], ['retail', 'Retail Leasing', 'retail_leasing']];
  const svcKey = s => (SERVICES.find(x => x[0] === s || x[2] === s) || SERVICES[0])[0];
  let sn = 0;
  function serviceForm(key, o) {
    const intent = SERVICES.find(x => x[0] === key)[2];
    return intent === 'callback'
      ? form('callback', { title: false, lede: false, alt: false, page: o.page, help: o.help })
      : form(intent, { title: false, alt: false, role: o.role, page: o.page });
  }
  function services(o = {}) {
    const key = svcKey(o.service), id = 'sv' + (++sn);
    return `<div class="svcpick" data-svc-page="${esc(o.page || '')}">
      <fieldset class="chips svc"><legend>What is it about?</legend>${SERVICES.map(([k, t], i) =>
        `<label><input type="radio" name="${id}" value="${k}" id="${id}-${i}" data-svc${k === key ? ' checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>
      <div class="svcbody">${serviceForm(key, o)}</div></div>`;
  }
  document.addEventListener('change', e => {
    const r = e.target.closest('.svcpick input[data-svc]'); if (!r) return;
    const wrap = r.closest('.svcpick'), body = $('.svcbody', wrap), old = $('form.lead', body);
    const keepV = old ? { contact: old.elements.contact.value, name: old.elements.name.value, reach: ($('input[name="reach"]:checked', old) || {}).value,
      edited: old.dataset.acct === '1' && !$('.lme', old).hidden } : null;
    body.innerHTML = serviceForm(r.value, { page: wrap.dataset.svcPage });
    const nf = $('form.lead', body);
    if (nf && keepV) {
      if (!nf.dataset.acct || keepV.edited) { nf.elements.contact.value = keepV.contact; if (keepV.edited) { $('.lwho', nf).hidden = true; $('.lme', nf).hidden = false; } }
      nf.elements.name.value = keepV.name;
      sync(nf);
      if (keepV.reach) { const x = $(`input[name="reach"][value="${keepV.reach}"]`, nf); if (x && !$(`#${nf.dataset.fid}-reach`, nf).hidden) { x.checked = true; sync(nf); } }
    }
    const dh = wrap.closest('dialog') && $('#lsh-h', wrap.closest('dialog'));
    if (dh) dh.textContent = r.value === 'homes' ? 'Speak to us about a home' : (INTENT[SERVICES.find(x => x[0] === r.value)[2]].h());
  });

  /* ---------- Checking and sending ---------- */
  const nice = m => {
    m = String(m || '');
    if (/contact is needed/.test(m)) return 'Please add a mobile number or an email address.';
    if (/phone/.test(m)) return 'Please check the mobile number.';
    if (/too many/.test(m)) return 'We already have your request from this number. To add anything, WhatsApp us.';
    if (/not taking enquiries/.test(m)) return 'This home is not taking enquiries right now. Call us about similar homes.';
    if (/email/.test(m)) return 'Please check the email address.';
    if (/consent/.test(m)) return 'Please confirm how Brickloop may contact you about this request.';
    if (/role is|location is|extent|structure is|area check|lease type|timeline is/.test(m)) return 'Please check your answers and try again.';
    if (/name/.test(m)) return 'Please check your name.';
    return '';
  };
  async function send(a) {
    if (window.BLDemoLead) return window.BLDemoLead(a); // the offline walkthrough and the tests
    const h = { apikey: C.key, 'Content-Type': 'application/json' };
    try { const s = window.BLDB && (await window.BLDB.auth.getSession()).data.session; if (s) h.Authorization = 'Bearer ' + s.access_token; } catch (e) { /* send without the account */ }
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(`${C.url}/rest/v1/rpc/submit_lead`, { method: 'POST', headers: h, body: JSON.stringify(a), signal: ctl.signal });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error((j && (j.message || j.hint)) || 'status ' + r.status);
      if (typeof j !== 'string' || !j.trim()) throw new Error('Missing enquiry reference');
      return j.trim();
    } finally { clearTimeout(t); }
  }
  const reachOf = fm => fm.dataset.channel || 'email';
  function mark(fm, name, text) {
    const el = fm.elements[name], err = $(`#${fm.dataset.fid}-${name}-e`, fm);
    if (el && el.setAttribute) el.setAttribute('aria-invalid', text ? 'true' : 'false');
    if (err) err.textContent = text || '';
  }
  // Land and Retail: the role is needed; the optional answers are checked only when given.
  function serviceChecks(fm, bad) {
    const f = fm.elements, id = fm.dataset.fid;
    const note = (el, errId, text) => {
      if (el) el.setAttribute('aria-invalid', text ? 'true' : 'false');
      const p = $('#' + errId, fm); if (p) p.textContent = text || '';
      if (text && el) bad.push(el.tagName === 'FIELDSET' ? $('input', el) : el);
    };
    note($(`#${id}-role`, fm), `${id}-role-e`, $('input[name="role"]:checked', fm) ? '' : 'Please choose one.');
    const num = (k, msg) => { if (!f[k].value.trim() && f[k].checkValidity()) return note(f[k], `${id}-${k}-e`, ''); const v = Number(f[k].value); note(f[k], `${id}-${k}-e`, f[k].value.trim() && v > 0 && Number.isFinite(v) && f[k].checkValidity() ? '' : msg); };
    if (fm.dataset.intent === 'land_acquisition') {
      num('extent', 'Please give the extent as a number, or leave it empty.');
      note(f.extent_unit, `${id}-extent_unit-e`, f.extent.value.trim() && !f.extent_unit.value ? 'Please choose the unit.' : '');
    } else num('area_sqft', 'Please give the area in sq ft as a whole number, or leave it empty.');
    if (bad.some(x => x.closest('details.lmore'))) $('details.lmore', fm).open = true;
  }

  document.addEventListener('submit', async e => {
    const fm = e.target.closest('form.lead'); if (!fm) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (fm.dataset.busy) return;                       // a second tap while sending does nothing
    sync(fm);
    const R = RVC(), f = fm.elements, st = $('.done', fm), d = fm.dataset;
    const name = f.name.value.trim().replace(/\s+/g, ' ');
    const usingAcct = d.acct === '1' && $('.lme', fm).hidden;
    const contact = usingAcct ? '' : f.contact.value.trim(), kind = usingAcct ? 'account' : R.contactKind(contact);
    const bad = [];
    const cMsg = kind === 'empty' ? 'Please add a mobile number or an email address.' : kind === 'invalid' ? (/@/.test(contact) ? 'Please check the email address.' : 'Please enter a 10-digit mobile number, + and your country code, or an email address.') : '';
    mark(fm, 'contact', cMsg); if (cMsg) bad.push(f.contact);
    const svc = isService(d.intent);
    if (svc) serviceChecks(fm, bad);
    mark(fm, 'consent', !f.consent.checked ? 'Please tick the box to send this request.' : ''); if (!f.consent.checked) bad.push(f.consent);
    if (bad.length) { st.textContent = bad.length === 1 ? 'One thing to fix before sending.' : `${bad.length} things to fix before sending.`; bad[0].focus(); return; }
    st.textContent = '';
    const val = k => (f[k] && f[k].value || '').trim();
    const picked = k => $$(`input[name="${k}"]:checked`, fm).map(x => x.value);
    const phone = kind === 'mobile' ? contact : '', email = kind === 'email' ? contact : '';
    const channel = reachOf(fm);
    const details = { contact_channel: channel, call_opt_in: channel === 'phone', consent_version: consentVersion() };
    if (!svc) details.developer_share = !!(f.devShare && f.devShare.checked);
    if (d.help && !svc) details.help = d.help;
    if (email) details.email = email;
    if (picked('visit_day')[0]) details.visit_day = picked('visit_day')[0];
    if (picked('unit')[0] || d.unit) details.unit = picked('unit')[0] || d.unit;
    const homes = f.homes ? val('homes') : d.home || ''; // the homes box starts from the page's home, so it is the one answer
    if (homes && !svc) details.home = homes.slice(0, 200);
    if (!svc) {
      ['budget', 'timeline'].forEach(k => { if (val(k)) details[k] = val(k); });
      const loc = val('location');
      if (loc) details.locations = loc.split(',').map(x => x.trim().slice(0, 60)).filter(Boolean).slice(0, 8);
      else if (d.area) details.area = d.area;
      const pp = PURPOSE.find(x => x[1] === picked('purpose')[0]); if (pp) details.purpose = pp[0];
    }
    if (d.open && f.includeChecks?.checked) details.open_items = d.open.slice(0, 200);
    if (svc) {
      details.service = d.intent;
      details.role = picked('role')[0];
      if (val('location')) details.location = val('location').replace(/\s+/g, ' ').slice(0, 160);
      if (d.intent === 'land_acquisition') {
        if (val('extent')) { details.extent = String(Number(val('extent'))); details.extent_unit = val('extent_unit'); }
        if (val('structure')) details.structure = val('structure');
      } else {
        if (val('area_sqft')) details.area_sqft = String(Math.round(Number(val('area_sqft'))));
        if (val('lease_type')) details.lease_type = val('lease_type');
        if (val('timeline')) details.timeline = val('timeline');
      }
    }
    const consentWords = $('.lcons-t', fm).textContent;
    const args = {
      full_name: name, phone, intent: d.intent, consent: true, consent_wording: consentWords,
      project: d.project || null, preferred_time: picked('time')[0] || null,
      message: d.sourcing ? [
        d.sourcing === 'search' ? 'Please source homes beyond the current selection.' : 'Please review my home options.',
        f.shareProfile?.checked ? 'Life Profile shared by buyer — ' + f.shareProfile.value : '',
        val('message')
      ].filter(Boolean).join('\n') : d.open && f.includeChecks?.checked
        ? [val('message'), d.open].filter(Boolean).join('\n').slice(0, 1000)
        : val('message') || d.msg || null, details, page: (location.hash || '#top').slice(0, 120),
    };
    // The same request again in this visit: show the reference it already has and send nothing
    const sig = JSON.stringify([args.intent, args.project, args.preferred_time, args.message, details, phone.replace(/[^0-9+]/g, ''), email.toLowerCase()]);
    const attr = source(); if (Object.keys(attr).length) details.attribution = attr;
    if (sent()[sig]) { done(fm, name, sent()[sig], contact, true); return; }
    if (val('website')) { done(fm, name, 'BL-TEST', contact, false); return; } // a form-filling robot: say thanks, send nothing
    fm.dataset.busy = '1';
    const b = $('button[type=submit]', fm), bt = b.textContent;
    b.disabled = true; b.textContent = 'Sending…';
    try {
      const ref = await send(args);                     // confirmed only once the database has saved it and given a reference
      remember(sig, ref);
      // Reuse what was consented to on the next form in this visit (never a profile requirement).
      keep({ name, contact: contact || me().contact || '', channel, budget: val('budget'), timeline: !svc ? val('timeline') : me().timeline || '', location: !svc ? val('location') : me().location || '' });
      done(fm, name, ref, contact, false);
      crmKick();
    } catch (err) {
      // Every answer stays in the form; the visitor can send again.
      const why = nice(err && err.message);
      st.innerHTML = `${esc(why || 'We could not send that just now. Your answers are still here.')} ${why ? '' : `Please try again, or <a class="lk" href="tel:${TEL}">call ${TEL_TXT}</a> or <a class="lk" href="${esc(wa(args.project ? waText(home(args.project)) : ''))}" target="_blank" rel="noopener">WhatsApp us</a>.`}`;
      b.disabled = false; b.textContent = bt;
    }
    delete fm.dataset.busy;
  }, true);

  // The confirmation names the channel picked and the reference, and promises no response time.
  function done(fm, name, ref, contact, again) {
    const R = RVC(), how = reachOf(fm), shown = contact ? contact : (acct && (how === 'email' ? acct.email : acct.phone)) || '';
    const to = how === 'email' ? `We’ll contact you by email${shown ? ' at ' + shown : ''}.` : `We’ll contact you by ${how === 'phone' ? 'phone call' : 'WhatsApp'}${shown ? ' on ' + (contact ? shown : R ? R.mask(shown) : '') : ''}.`;
    const I = INTENT[fm.dataset.intent] || INTENT.callback, l = home(fm.dataset.project);
    const box = document.createElement('div');
    box.className = 'lok';
    box.innerHTML = `<p class="eyebrow dk">Sent</p><h3 tabindex="-1">Thank you${name && name.length >= 2 ? ', ' + esc(name.split(' ')[0]) : ''}.</h3>
      <p>${esc(again ? 'We already have this request, so we have not sent it twice.' : I.ok)} Your reference is <b>${esc(ref)}</b>. ${esc(to)}</p>
      <p class="lalt"><a class="lk" href="${esc(wa(`Hi Brickloop, my reference is ${ref}.${l ? ' It is about ' + l.name + '.' : ''}`))}" target="_blank" rel="noopener">Message us on WhatsApp</a> <a class="lk" href="tel:${TEL}">Call ${TEL_TXT}</a></p>`;
    fm.replaceWith(box);
    // Other forms on the page start with the contact filled in; the consent box is ticked each time
    $$('form.lead').forEach(f => { if (f.elements.contact && !f.elements.contact.value && contact) { f.elements.contact.value = contact; sync(f); } if (!f.elements.name.value && name) f.elements.name.value = name; });
    $('h3', box).focus();
  }

  /* ---------- The sheet: the same form over the page, from any button with data-lead ---------- */
  let dlg, from = null;
  function open(intent, o = {}, el) {
    if (!dlg) {
      document.body.insertAdjacentHTML('beforeend', `<dialog class="lsheet" aria-labelledby="lsh-h">
        <div class="lshead"><h2 id="lsh-h"></h2><button type="button" class="lsx">Close</button></div><div class="lsbody"></div></dialog>`);
      dlg = $('.lsheet');
      $('.lsx', dlg).addEventListener('click', () => dlg.close());
      dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); }); // a tap on the dimmed page
      dlg.addEventListener('close', () => { document.documentElement.classList.remove('lsopen'); from && from.isConnected && from.focus(); });
    }
    from = el || document.activeElement;
    const I = INTENT[intent] || INTENT.callback;
    $('#lsh-h', dlg).textContent = o.title || I.h(home(o.project));
    // Section 6: the two business services open the three-service form, with the service and role already chosen.
    $('.lsbody', dlg).innerHTML = isService(intent) ? services({ service: intent, role: o.role, page: o.page || location.hash.slice(2).split(/[/?]/)[0] })
      : form(intent, { ...o, title: false });
    document.documentElement.classList.add('lsopen');
    dlg.showModal();
    const first = $$('.lsbody input:not([value]):not([type=checkbox]):not([type=radio]), .lsbody input[value=""]:not([type=checkbox]):not([type=radio])', dlg).find(x => !x.closest('[hidden]') && !x.closest('details:not([open])') && !x.closest('.hp')) || $('.lsbody button[type=submit]', dlg);
    first && first.focus();
    $$('.lsbody form.lead', dlg).forEach(sync);
  }
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-lead]'); if (!t) return;
    e.preventDefault();
    const d = t.dataset;
    open(d.lead, { project: d.project, unit: d.unit, area: d.area, home: d.home, msg: d.msg, open: d.open, title: d.title, role: d.role, help: d.help }, t);
  });

  /* ---------- Quick contact bar on phones: call, WhatsApp, and the next step for this page ---------- */
  const hide = ['account', 'console', 'brief', 'work-with-us'];
  function bar() {
    let b = $('#abar');
    if (!b) {
      document.body.insertAdjacentHTML('beforeend', `<div class="abar" id="abar" role="region" aria-label="Quick contact">
        <a class="ab" href="tel:${TEL}">Call</a><a class="ab" id="abWa" href="${esc(wa())}" target="_blank" rel="noopener">WhatsApp</a><button class="ab go" type="button" data-lead="callback">Get a call back</button></div>`);
      b = $('#abar');
    }
    const h = location.hash, pm = /^#home\/([a-z0-9-]+)$/.exec(h), l = pm && home(pm[1]);
    b.hidden = h.startsWith('#/') && hide.includes(h.slice(2).split('/')[0]);
    const go = $('.go', b);
    const onHome = !h.startsWith('#/') && !pm && $('#homeLead');
    go.toggleAttribute('data-jump', !!onHome);
    if (onHome) { delete go.dataset.lead; delete go.dataset.project; go.textContent = 'Get a shortlist'; }
    else if (l && l.enquiries !== false) { go.dataset.lead = 'site_visit'; go.dataset.project = l.id; go.textContent = 'Book a visit'; }
    else if (h.startsWith('#/homes') || h.startsWith('#/zones') || h.startsWith('#/neighbourhoods')) { go.dataset.lead = 'shortlist'; delete go.dataset.project; go.textContent = 'Get a shortlist'; }
    else { go.dataset.lead = 'callback'; delete go.dataset.project; go.textContent = 'Get a call back'; }
    $('#abWa', b).href = wa(waText(l));
  }
  /* On the homepage the bar's main button, and the Selection's "Tell us what you need" link (BL-023), take you to the
     homepage form, so there is one form, not two. */
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-jump]'); if (!t) return;
    e.preventDefault();
    const sec = $('#advisor .xc-form') || $('#advisor'), f = $('#homeLead input:not([type=hidden]):not([type=checkbox]), #homeLead select, #homeLead textarea');
    if (!sec) return;
    const rm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    sec.scrollIntoView({ behavior: rm ? 'auto' : 'smooth', block: 'start' });
    f && setTimeout(() => f.focus({ preventScroll: true }), rm ? 0 : 450);
  });
  addEventListener('hashchange', bar);
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', bar) : bar();

  // Forms drawn into the page: put the channel and consent sentence in step with what is already filled in.
  new MutationObserver(() => $$('form.lead:not([data-synced])').forEach(f => { f.dataset.synced = '1'; sync(f); if (acctReady()) signedIn(f); })).observe(document.documentElement, { childList: true, subtree: true });
  window.BLLead = { form, open, wa, TEL, TEL_TXT, waText, bar, crmKick, services, sync };
})();
