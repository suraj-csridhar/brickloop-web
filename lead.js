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
  const INTEREST_TAG = 'Interest before launch';
  // 1 Jan 2027: launch alerts for upcoming projects not yet open to EOIs (spec section 13A). Kept apart from interest in a
  // particular pre-launch project and from official EOIs; never turned into an EOI without the buyer confirming it afresh.
  const LAUNCH_TAG = 'Upcoming Launch Interest';
  // 1 Jan 2027 (defect resolution BL-04): a registered project awaiting the developer's official EOIs takes "notify me"
  // requests; a project with an open, approved EOI window takes EOI requests, each confirmed afresh by the buyer. Both are
  // kept apart from general launch interest, and neither is ever turned into an official EOI without the buyer.
  const EOI_NOTIFY_TAG = 'Notify when EOIs open', EOI_REQ_TAG = 'EOI requested';
  // BL-13: each document request says which document and how it will reach the buyer (the database tracks each one).
  const DOC_TAG = { brochure: { available: 'Brochure, by email', via_advisor: 'Brochure, by email', unavailable: 'Brochure, notify when available' },
    layout: { available: 'Floor plans, by email', via_advisor: 'Floor plans, by email', unavailable: 'Floor plans, notify when available' } };
  const docOf = fm => (fm.dataset.doc === 'layout' ? 'layout' : 'brochure');
  const docStateOf = (fm, l) => fm.dataset.docstate || (window.BLUI && window.BLUI.docState && l ? window.BLUI.docState(l, docOf(fm)) : 'via_advisor');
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
    // 31 Dec 2026 (Suraj): a project in its EOI stage has no K-RERA registration and only an expected launch price. Brickloop
    // takes the buyer's interest and, once K-RERA and launch prices are out, calls to convert it if they are still interested.
    // Saved as a call back marked "Interest before launch", so the database and the CRM need no change and the console can
    // list them (Enquiries, Type: Interest before launch).
    interest: {
      h: l => l ? `Register your interest in ${l.name}` : 'Register your interest',
      p: 'This project has not launched yet, so there is nothing to book or pay. Leave your details and an advisor calls you when its K-RERA registration and launch prices are out, to see if it still suits you.',
      b: 'Register my interest', ok: 'Your interest is registered. An advisor will call you when it launches.', as: 'callback',
    },
    // Saved as a requirement (shortlist) marked "Upcoming Launch Interest", with the buyer's location, budget, type and size.
    eoi_notify: {
      h: l => l ? `Notify me when EOIs open for ${l.name}` : 'Notify me when EOIs open',
      p: 'The developer has not opened official expressions of interest (EOIs) yet. Leave your details and we let you know when they open. Nothing is booked or paid, and no home is allocated.',
      b: 'Notify me when EOIs open', ok: 'We will let you know when official EOIs open. Nothing has been booked.', as: 'callback',
    },
    eoi_request: {
      h: l => l ? `Request an EOI for ${l.name}` : 'Request an EOI',
      p: 'The developer is taking official EOIs. An advisor calls you to complete yours with the developer. Nothing is booked or paid here, and no home is allocated until the developer confirms.',
      b: 'Request an EOI', ok: 'Your EOI request is in. An advisor will call you to complete it with the developer. Nothing is allocated until the developer confirms.', as: 'callback',
    },
    launch_alert: {
      h: () => 'Launch alerts',
      p: 'Tell us what you are looking for. When a project that fits is announced near you, an advisor lets you know. There is nothing to book or pay, and no allocation is promised.',
      b: 'Notify me', ok: 'You will hear from us when a project that fits is announced.', as: 'shortlist',
    },
    shortlist: {
      h: () => 'Tell us what you need',
      p: 'Your budget and areas are enough to start. An advisor looks across our selection and beyond, and tells you what we know about each home and what we do not yet.',
      b: 'Send my requirements', ok: 'Your requirements are in. An advisor will go through them with you. We look beyond our current selection, so finding the right home can take some time.',
    },
    // 30 Dec 2026: the project page offers the brochure and floor plans by email only, never as a download. It is saved as a
    // price request (the same request the database and CRM already know: "price sheet and floor plans"), marked so the console
    // can show it under Brochure and layout requests. An email address is needed, because that is how it is sent.
    // 1 Jan 2027 (BL-13): the wording follows the document's availability (DOC in app.js); this is the fallback.
    // The confirmation never says the document was sent: the request is tracked until it is.
    brochure: {
      h: l => l ? `Brochure for ${l.name}` : 'Project brochure',
      p: 'Our advisor will obtain the latest brochure and email it to you.',
      b: 'Request brochure', ok: 'Your request is in. We will email the brochure to you once we have the latest version.', as: 'price',
    },
    second_opinion: {
      h: l => l ? `A second opinion on ${l.name}` : 'Get a second opinion',
      p: 'Tell us what you are weighing up. An advisor goes through it with you before you commit.',
      b: 'Ask for a second opinion', ok: 'Your request for a second opinion is in.',
    },
    // Section 6: the two business services. Their questions are in SERVICE_Q below.
    land_acquisition: {
      h: () => 'Land Advisory',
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
    if (!s) { acct = null; return; }
    let p = {};
    try { const r = await db.from('profiles').select('full_name, phone').eq('id', s.user.id).maybeSingle(); p = (r && r.data) || {}; } catch (e) { p = {}; }
    acct = { name: (p.full_name || '').trim(), phone: (p.phone || '').trim(), email: (s.user.email || '').trim() };
    $$('form.lead').forEach(signedIn);
  }
  // Enough on file to send without typing: a name, and a mobile or an email.
  const acctReady = () => !!(acct && acct.name.length >= 2 && (acct.phone || acct.email));
  // Fill the form from the account and fold the three fields away behind "Change", with who the request is sent as.
  function signedIn(fm) {
    if (!acctReady() || fm.dataset.acct) return;
    const f = fm.elements, box = $('.lwho', fm);
    if (!box || (f.name.value && f.name.value !== acct.name)) return; // the visitor already typed something else
    f.name.value = acct.name;
    if (!f.phone.value) f.phone.value = acct.phone;
    if (!f.email.value) f.email.value = acct.email;
    fm.dataset.acct = '1';
    $('.lwho-t', box).textContent = `Sending as ${acct.name}, ${[acct.phone, acct.email].filter(Boolean).join(', ')}.`;
    box.hidden = false;
    $('.lme', fm).hidden = true;
  }
  document.addEventListener('bl-session', loadAcct);
  document.addEventListener('click', e => {
    const b = e.target.closest('.lwho button'); if (!b) return;
    const fm = b.closest('form.lead');
    $('.lwho', fm).hidden = true; $('.lme', fm).hidden = false;
    fm.elements.name.focus();
  });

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

  /* ---------- The form ---------- */
  let n = 0;
  const chips = (id, name, legend, opts, type = 'radio', pick) => `<fieldset class="chips"><legend>${legend}</legend>${opts.map((t, i) =>
    `<label><input type="${type}" name="${name}" value="${esc(t)}" id="${id}-${name}-${i}"${t === pick ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('')}</fieldset>`;
  const select = (id, name, label, opts, pick) => `<label class="sel"><span>${label}</span><select id="${id}-${name}" name="${name}"><option value="">${name === 'area' ? 'Choose an area' : 'Choose one'}</option>${opts.map(t => `<option${t === pick ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;

  // o: project, unit, units (list), area, home (names), msg, open (Yes Test items), full (contact page), title, page
  function form(intent, o = {}) {
    let I = INTENT[intent] || INTENT.callback;
    const l = home(o.project), id = 'lf' + (++n);
    if (intent === 'brochure' && window.BLUI && window.BLUI.DOC) {
      const k = o.doc === 'layout' ? 'layout' : 'brochure', st = o.docState || (l ? window.BLUI.docState(l, k) : 'via_advisor'), D = window.BLUI.DOC[st];
      const what = k === 'layout' ? 'floor plans' : 'brochure';
      I = { ...I, h: x => `${k === 'layout' ? 'Floor plans' : 'Brochure'}${x ? ' for ' + x.name : ''}`, p: D[k === 'layout' ? 'pl' : 'p'], b: D[k === 'layout' ? 'bl' : 'b'],
        ok: st === 'unavailable' ? `We will let you know when the ${what} ${k === 'layout' ? 'are' : 'is'} available.`
          : st === 'available' ? `Your request is in. We will email the approved ${what} to you.`
          : `Your request is in. An advisor will get the latest ${what} and email ${k === 'layout' ? 'them' : 'it'} to you.` };
      o = { ...o, doc: k, docState: st };
    }
    // Signed in with enough on file: start from the account and show the fields folded away.
    const pre = acctReady() ? acct : null, kept = me();
    const m = pre ? { name: pre.name, phone: kept.phone || pre.phone, email: kept.email || pre.email } : kept;
    const callback = intent === 'callback';
    const units = o.units || (l && l.units ? l.units.map(u => u[0]) : []);
    let extra = '';
    if (intent === 'site_visit') extra = chips(id, 'visit_day', 'When would you like to visit? <i>Optional</i>', ['This weekend', 'A weekday', 'Not sure yet'])
      + chips(id, 'time', 'Time of day <i>Optional</i>', ['Morning', 'Afternoon', 'Evening']);
    if (intent === 'callback' && !o.full) extra = chips(id, 'time', 'Best time to call <i>Optional</i>', ['Morning', 'Afternoon', 'Evening']);
    if (intent === 'price' && units.length > 1) extra = chips(id, 'unit', 'Which home? <i>Optional</i>', units, 'radio', o.unit);
    if (intent === 'shortlist') {
      // An area passed in (a neighbourhood page) is ticked when it is one of the choices, or written into the localities box.
      const inList = o.area && AREAS().includes(o.area);
      // BL-10: filters picked on the homepage come along (budget, area, type, size), so nothing is asked twice.
      let pf = {}; try { pf = o.prefill ? JSON.parse(o.prefill) : {}; } catch (e) { pf = {}; }
      extra = `<fieldset class="chips"><legend>Buying for <i>Optional</i></legend>${PURPOSE.map(([v, t], i) =>
          `<label><input type="radio" name="purpose" value="${v}" id="${id}-purpose-${i}"><span>${t}</span></label>`).join('')}</fieldset>
        <div class="two">${select(id, 'budget', 'Budget', BUDGETS, pf.budget)}${select(id, 'timeline', 'When do you plan to buy?', BUY)}</div>
        ${chips(id, 'loc', 'Preferred areas <i>Pick any</i>', AREAS(), 'checkbox', inList ? o.area : pf.loc)}
        <details class="lmore"${(o.area && !inList) || pf.ptype || pf.size ? ' open' : ''}><summary>Add more detail <i>Optional</i></summary>
          ${chips(id, 'ptype', 'Property type', TYPES, 'checkbox', pf.ptype)}
          ${chips(id, 'size', 'Configuration', SIZES, 'checkbox', pf.size)}
          <label class="inp"><span>Specific localities</span><input id="${id}-localities" name="localities" maxlength="160" autocomplete="off" value="${esc(o.area && !inList ? o.area : '')}" aria-describedby="${id}-localities-h"></label>
          <p class="hint" id="${id}-localities-h">For example Hebbal, Thanisandra. Separate with commas.</p>
          <label class="inp ta"><span>Anything else that matters</span><textarea name="message" rows="3" maxlength="1000"></textarea></label>
        </details>`;
    }
    if (intent === 'eoi_request') {
      extra = `<label class="consent"><input type="checkbox" name="eoiConfirm" required aria-describedby="${id}-eoiConfirm-e"><span>I want Brickloop to request an EOI for me with ${esc(l ? l.dev || 'the developer' : 'the developer')}. I understand this does not book or allocate a home.</span></label>
        <p class="err" id="${id}-eoiConfirm-e"></p>`;
    }
    if (intent === 'launch_alert') {
      extra = `${chips(id, 'loc', 'Preferred location <i>Pick any</i>', AREAS(), 'checkbox')}
        <div class="two">${select(id, 'budget', 'Budget', BUDGETS)}</div>
        ${chips(id, 'ptype', 'Property type <i>Optional</i>', TYPES, 'checkbox')}
        ${chips(id, 'size', 'Configuration <i>Optional</i>', SIZES, 'checkbox')}`;
    }
    if (intent === 'shortlist' && o.profile) {
      extra = `<label class="consent"><input type="checkbox" name="shareProfile" value="${esc(o.profile)}"><span>Include my Life Profile in this request<br>${esc(o.profile)}</span></label>
        <label class="inp ta"><span>Anything else? (optional)</span><textarea name="message" rows="2" maxlength="500"></textarea></label>`;
    }
    if (isService(intent)) extra = serviceFields(intent, id, o.role);
    if (o.full) extra = chips(id, 'home', 'Looking for <i>Optional</i>', KINDS, 'checkbox')
      + `<div class="two">${select(id, 'budget', 'Budget', BUDGETS)}${select(id, 'area', 'Area', AREAS())}</div>`
      + `<label class="sel"><span>When</span><select id="${id}-timeline" name="timeline"><option value="">Just exploring</option>${['Within 3 months', 'Within 6 months', 'Within a year'].map(t => `<option>${t}</option>`).join('')}</select></label>`;
    if (o.full || intent === 'second_opinion') extra += `<label class="inp ta"><span>Anything we should know <i>Optional</i></span><textarea name="message" rows="3" maxlength="${o.open ? 780 : 1000}"></textarea></label>`;
    const data = { doc: intent === 'brochure' ? o.doc || '' : '', docstate: intent === 'brochure' ? o.docState || '' : '', intent, role: isService(intent) ? (o.role || '') : '', sourcing: o.profile ? (o.sourcing ? 'search' : 'review') : '', project: l ? l.id : '', unit: o.unit || '', area: o.area || '', home: o.home || '', msg: o.msg || '', open: o.open || '', page: o.page || '' };
    return `<form class="form lead" novalidate data-fid="${id}"${pre ? ' data-acct="1"' : ''} ${o.title === false ? '' : `aria-labelledby="${id}-h" `}${Object.entries(data).filter(([, v]) => v).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>
      ${o.title === false ? '' : `<h3 class="lh" id="${id}-h">${esc(o.title || I.h(l))}</h3>`}
      ${o.lede === false ? '' : `<p class="lp">${esc(o.lede || I.p)}</p>`}
      ${o.open ? `<label class="consent"><input name="includeChecks" type="checkbox"><span>Share these open questions with my advisor<br>${esc(o.open)}</span></label>` : ''}
      <div class="lwho"${pre ? '' : ' hidden'}><p class="lwho-t">${pre ? esc(`Sending as ${m.name}, ${[m.phone, m.email].filter(Boolean).join(', ')}.`) : ''}</p><button type="button" class="lk">Change</button></div>
      <div class="lme"${pre ? ' hidden' : ''}>
      <div class="fld"><label class="inp"><span>Your name</span><input id="${id}-name" name="name" autocomplete="name" required maxlength="120" value="${esc(m.name || '')}" aria-describedby="${id}-name-e"></label><p class="err" id="${id}-name-e"></p></div>
      <p class="hint" id="${id}-reach-h">${intent === 'brochure' ? 'We send documents by email. A mobile number is optional.' : 'A mobile number or an email is enough. Give both if you like.'}</p>
      <div class="two">
        <div class="fld"><label class="inp"><span>Mobile number</span><input id="${id}-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" value="${esc(m.phone || '')}" aria-describedby="${id}-reach-h ${id}-phone-h ${id}-phone-e"></label><p class="hint" id="${id}-phone-h">10 digits, or + and your country code</p><p class="err" id="${id}-phone-e"></p></div>
        <div class="fld"><label class="inp"><span>Email</span><input id="${id}-email" name="email" type="email" inputmode="email" autocomplete="email" maxlength="200" value="${esc(m.email || '')}" aria-describedby="${id}-reach-h ${id}-email-e"></label><p class="err" id="${id}-email-e"></p></div>
      </div>
      </div>
      ${extra}
      <div class="hp" aria-hidden="true"><label>Leave this empty <input name="website" tabindex="-1" autocomplete="off"></label></div>
      <p class="hint">Brickloop uses these details to handle your request. <a class="lk" href="#/privacy" target="_blank" rel="noopener">Privacy notice<span class="sr"> (opens in a new tab)</span></a></p>
      ${callback || intent === 'brochure' ? '' : `<fieldset class="chips reach"><legend>If you give a mobile, how should we reach you first?</legend><label><input type="radio" name="reach" value="whatsapp" id="${id}-reach-0" checked><span>WhatsApp</span></label><label><input type="radio" name="reach" value="phone" id="${id}-reach-1"><span>A phone call</span></label></fieldset>`}
      <label class="consent"><input type="checkbox" name="consent" required aria-describedby="${id}-consent-n ${id}-consent-e"><span>${CONSENT}</span></label>
      <p class="hint nospam" id="${id}-consent-n">${NO_SPAM}</p>
      <p class="err" id="${id}-consent-e"></p>
      <button class="btn" type="submit" id="${id}-b">${esc(o.button || I.b)}</button>
      <p class="done" role="status"></p>
      ${o.alt === false ? '' : `<p class="lalt">Or <a class="lk" href="tel:${TEL}">call ${TEL_TXT}</a> <a class="lk" href="${esc(wa(waText(l)))}" target="_blank" rel="noopener">WhatsApp us</a></p>`}
    </form>`;
  }
  const waText = l => l ? `Hi Brickloop, I would like to know more about ${l.name}.` : '';

  // Land: role, location, extent with its unit and the preferred structure. Retail: role, location, area in sq ft, lease
  // type and timeline. Labels follow the role picked (a landowner is asked where the land is, a developer where they need it).
  function serviceFields(intent, id, role) {
    const Q = SERVICE_Q[intent], r = Q.roles.some(x => x[0] === role) ? role : Q.roles[0][0];
    const err = k => `<p class="err" id="${id}-${k}-e"></p>`;
    const opts = list => list.map(t => `<option>${esc(t)}</option>`).join('');
    const roleSet = `<fieldset class="chips srole" id="${id}-role" aria-describedby="${id}-role-e"><legend>You are</legend>${Q.roles.map(([v, t], i) =>
      `<label><input type="radio" name="role" value="${v}" id="${id}-role-${i}"${role === v ? ' checked' : ''} required><span>${esc(t)}</span></label>`).join('')}</fieldset>${err('role')}`;
    const loc = `<div class="fld"><label class="inp"><span data-by-role='${esc(JSON.stringify(Q.loc))}'>${esc(Q.loc[r])}</span><input id="${id}-location" name="location" maxlength="160" autocomplete="off" required aria-describedby="${id}-location-h ${id}-location-e"></label><p class="hint" id="${id}-location-h">Area, village or road</p>${err('location')}</div>`;
    const sel = (k, label, list) => `<div class="fld"><label class="sel"><span>${label}</span><select id="${id}-${k}" name="${k}" required aria-describedby="${id}-${k}-e"><option value="">Choose one</option>${opts(list)}</select></label>${err(k)}</div>`;
    const more = `<details class="lmore"><summary>Property details <i>Optional</i></summary>
      <label class="inp ta"><span>Property details</span><textarea name="message" rows="3" maxlength="1000" aria-describedby="${id}-message-h"></textarea></label>
      <p class="hint" id="${id}-message-h">${esc(Q.details)}</p></details>`;
    if (intent === 'land_acquisition') return roleSet + loc + `
      <div class="unit-row"><div class="fld"><label class="inp"><span data-by-role='${esc(JSON.stringify(Q.size))}'>${esc(Q.size[r])}</span><input id="${id}-extent" name="extent" type="number" inputmode="decimal" min="0.01" max="1000000" step="any" required aria-describedby="${id}-extent-e"></label>${err('extent')}</div>
      <div class="fld"><label class="sel"><span>Unit</span><select id="${id}-extent_unit" name="extent_unit" required aria-describedby="${id}-extent_unit-e"><option value="">Choose</option>${opts(Q.units)}</select></label>${err('extent_unit')}</div></div>
      ${sel('structure', 'Preferred transaction structure', Q.structure)}` + more;
    return roleSet + loc + `
      <div class="fld"><label class="inp"><span data-by-role='${esc(JSON.stringify(Q.size))}'>${esc(Q.size[r])}</span><input id="${id}-area_sqft" name="area_sqft" type="number" inputmode="numeric" min="1" max="10000000" step="1" required aria-describedby="${id}-area_sqft-e"></label>${err('area_sqft')}</div>
      <div class="two">${sel('lease_type', 'Lease type', Q.lease)}${sel('timeline', 'Timeline', Q.timeline)}</div>` + more;
  }
  // Picking a role changes the labels that depend on it.
  document.addEventListener('change', e => {
    const r = e.target.closest('form.lead input[name="role"]'); if (!r) return;
    $$('[data-by-role]', r.form).forEach(sp => { try { const m = JSON.parse(sp.dataset.byRole); if (m[r.value]) sp.textContent = m[r.value]; } catch (x) { /* keep the label */ } });
    r.form.dataset.role = r.value;
  });

  /* ---------- Section 6: one contact form for three services. The visitor picks Homes, Land Acquisition or Retail Leasing
     (a page can pick one first); each shows only its own questions. Switching services draws that service's form, so the
     answers that belonged to the other service are cleared, while the name, mobile, email and contact choice carry over.
     The consent box is ticked again for each request. Homes is the existing call back form, unchanged. ---------- */
  const SERVICES = [['homes', 'Homes', 'callback'], ['land', 'Land Advisory', 'land_acquisition'], ['retail', 'Retail Leasing', 'retail_leasing']];
  const svcKey = s => (SERVICES.find(x => x[0] === s || x[2] === s) || SERVICES[0])[0];
  let sn = 0;
  function serviceForm(key, o) {
    const intent = SERVICES.find(x => x[0] === key)[2];
    return intent === 'callback'
      ? form('callback', { full: true, title: false, lede: false, alt: false, page: o.page })
      : form(intent, { title: false, alt: false, role: o.role, page: o.page });
  }
  function services(o = {}) {
    const key = svcKey(o.service), id = 'sv' + (++sn);
    return `<div class="svcpick" data-svc-page="${esc(o.page || '')}">
      <fieldset class="chips svc"><legend>What can we help with?</legend>${SERVICES.map(([k, t], i) =>
        `<label><input type="radio" name="${id}" value="${k}" id="${id}-${i}" data-svc${k === key ? ' checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>
      <div class="svcbody">${serviceForm(key, o)}</div></div>`;
  }
  document.addEventListener('change', e => {
    const r = e.target.closest('.svcpick input[data-svc]'); if (!r) return;
    const wrap = r.closest('.svcpick'), body = $('.svcbody', wrap), old = $('form.lead', body);
    // Keep how to reach them; drop everything else.
    const keepV = old ? { name: old.elements.name.value, phone: old.elements.phone.value, email: old.elements.email.value,
      reach: ($('input[name="reach"]:checked', old) || {}).value } : null;
    body.innerHTML = serviceForm(r.value, { page: wrap.dataset.svcPage });
    const nf = $('form.lead', body);
    // A signed-in visitor who opened "Change" keeps what they typed, with the fields still open.
    const edited = old && old.dataset.acct === '1' && !$('.lme', old).hidden;
    if (nf && keepV && (!nf.dataset.acct || edited)) {
      nf.elements.name.value = keepV.name; nf.elements.phone.value = keepV.phone; nf.elements.email.value = keepV.email;
      if (edited) { $('.lwho', nf).hidden = true; $('.lme', nf).hidden = false; }
    }
    if (nf && keepV && keepV.reach) { const x = $(`input[name="reach"][value="${keepV.reach}"]`, nf); if (x) x.checked = true; }
    const dh = wrap.closest('dialog') && $('#lsh-h', wrap.closest('dialog'));
    if (dh) dh.textContent = r.value === 'homes' ? 'Speak to us about a home' : (INTENT[SERVICES.find(x => x[0] === r.value)[2]].h());
  });

  /* ---------- Checking and sending ---------- */
  const digits = p => String(p || '').replace(/[^0-9]/g, '');
  const emailOk = e => !e || (e.length <= 200 && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[a-z]{2,}$/i.test(e));
  const phoneOk = p => /^(91|0)?[6-9][0-9]{9}$/.test(digits(p)) || (/^\s*\+/.test(p) && /^[1-9][0-9]{10,14}$/.test(digits(p)));
  const nice = m => {
    m = String(m || '');
    if (/contact is needed/.test(m)) return 'Please add a mobile number or an email address.';
    if (/phone/.test(m)) return 'Please check the mobile number.';
    if (/too many/.test(m)) return 'We already have your request from this number. To add anything, WhatsApp us.';
    if (/not taking EOIs/.test(m)) return 'This project is not taking EOIs right now. An advisor can tell you what is open: call or WhatsApp us.';
    if (/not taking enquiries/.test(m)) return 'This home is not taking enquiries right now. Call us about similar homes.';
    if (/email/.test(m)) return 'Please check the email address, or leave it empty.';
    if (/consent/.test(m)) return 'Please confirm how Brickloop may contact you about this request.';
    if (/role is|location is|extent|structure is|area check|lease type|timeline is/.test(m)) return 'Please check your answers above and try again.';
    if (/name/.test(m)) return 'Please add your name.';
    return '';
  };
  async function send(a) {
    if (window.BLDemoLead) return window.BLDemoLead(a); // the offline walkthrough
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

  // The way to reach someone: email when no mobile is given; a call back is a call; otherwise WhatsApp or a call, as picked.
  const reachOf = fm => !fm.elements.phone.value.trim() || fm.dataset.intent === 'brochure' ? 'email' : fm.dataset.intent === 'callback' ? 'phone'
    : (($('input[name="reach"]:checked', fm) || {}).value === 'phone' ? 'phone' : 'whatsapp');

  function mark(fm, name, text) {
    const el = fm.elements[name], err = $(`#${fm.dataset.fid}-${name}-e`, fm);
    el.setAttribute('aria-invalid', text ? 'true' : 'false');
    if (err) err.textContent = text || '';
  }

  // Section 6: the service questions that must be answered. Each problem is shown beside its field.
  function serviceChecks(fm, bad) {
    const f = fm.elements, id = fm.dataset.fid;
    const note = (el, errId, text) => {
      if (el) el.setAttribute('aria-invalid', text ? 'true' : 'false');
      const p = $('#' + errId, fm); if (p) p.textContent = text || '';
      if (text && el) bad.push(el.tagName === 'FIELDSET' ? $('input', el) : el);
    };
    note($(`#${id}-role`, fm), `${id}-role-e`, $('input[name="role"]:checked', fm) ? '' : 'Please choose one.');
    note(f.location, `${id}-location-e`, f.location.value.trim().length < 2 ? 'Please add the location.' : '');
    const num = (k, msg) => { const n = Number(f[k].value); note(f[k], `${id}-${k}-e`, f[k].value.trim() && n > 0 && Number.isFinite(n) && f[k].checkValidity() ? '' : msg); };
    const pick = k => note(f[k], `${id}-${k}-e`, f[k].value ? '' : 'Please choose one.');
    if (fm.dataset.intent === 'land_acquisition') { num('extent', 'Please add the extent as a number.'); pick('extent_unit'); pick('structure'); }
    else { num('area_sqft', 'Please add the area in sq ft as a whole number.'); pick('lease_type'); pick('timeline'); }
  }

  document.addEventListener('submit', async e => {
    const fm = e.target.closest('form.lead'); if (!fm) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (fm.dataset.busy) return;
    const f = fm.elements, st = $('.done', fm), d = fm.dataset;
    const name = f.name.value.trim().replace(/\s+/g, ' '), phone = f.phone.value.trim(), email = f.email.value.trim();
    const bad = [];
    // A mobile, an email, or both (BL-QA-002). Each is checked when given.
    mark(fm, 'name', name.length < 2 ? 'Please add your name.' : ''); if (name.length < 2) bad.push(f.name);
    const noWay = !phone && !email;
    const needEmail = d.intent === 'brochure' && !email;   // documents go by email (BL-13); a mobile stays optional
    const phoneMsg = needEmail ? '' : noWay ? 'Please add a mobile number or an email address.' : phone && !phoneOk(phone) ? 'Please enter a 10-digit mobile number, or + and your country code.' : '';
    mark(fm, 'phone', phoneMsg); if (phoneMsg) bad.push(f.phone);
    const emailMsg = needEmail ? 'Please add your email address. We send the brochure by email.' : email.length > 200 ? 'Please use an email address of up to 200 characters, or add a mobile number instead.' : email && !emailOk(email) ? 'Please check the email address.' : '';
    mark(fm, 'email', emailMsg); if (emailMsg) bad.push(f.email);
    // A folded signed-in form opens again when something in it needs fixing.
    if (bad.some(x => x.closest('.lme[hidden]'))) { $('.lme', fm).hidden = false; $('.lwho', fm).hidden = true; }
    const svc = isService(d.intent);
    if (svc) serviceChecks(fm, bad);
    if (f.eoiConfirm) { mark(fm, 'eoiConfirm', f.eoiConfirm.checked ? '' : 'Please confirm that you want us to request an EOI for you.'); if (!f.eoiConfirm.checked) bad.push(f.eoiConfirm); }
    mark(fm, 'consent', !f.consent.checked ? 'Please tick the box to send this request.' : ''); if (!f.consent.checked) bad.push(f.consent);
    if (bad.length) { st.textContent = bad.length === 1 ? 'One thing to fix before sending.' : `${bad.length} things to fix before sending.`; bad[0].focus(); return; }
    st.textContent = '';
    const val = k => (f[k] && f[k].value || '').trim();
    const picked = k => $$(`input[name="${k}"]:checked`, fm).map(x => x.value);
    // The one box agrees to both WhatsApp and calls, so calls are always allowed once it is ticked.
    const channel = d.intent === 'brochure' ? 'email' : reachOf(fm);
    const details = { contact_channel: channel, call_opt_in: true, consent_version: consentVersion() };
    if (picked('visit_day')[0]) details.visit_day = picked('visit_day')[0];
    if (picked('unit')[0] || d.unit) details.unit = picked('unit')[0] || d.unit;
    const homes = [d.home, ...picked('home')].filter(Boolean).join(', ');
    if (homes) details.home = homes;
    const req = d.intent === 'shortlist' || d.intent === 'launch_alert';
    ['budget', 'area', 'timeline'].forEach(k => { const v = val(k) || (k === 'area' && !req ? d.area : ''); if (v) details[k] = v; });
    if (email) details.email = email;
    if (req) {
      if (picked('purpose')[0]) details.purpose = picked('purpose')[0];
      const locs = [...picked('loc'), ...val('localities').split(',').map(x => x.trim()).filter(Boolean)].map(x => x.slice(0, 60));
      const seen = new Set(), uniq = locs.filter(x => !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase()));
      if (uniq.length) details.locations = uniq.slice(0, 8);
      if (picked('ptype').length) details.property_type = picked('ptype').join(', ');
      if (picked('size').length) details.configuration = picked('size').join(', ');
    }
    if (d.open && f.includeChecks?.checked) details.open_items = d.open.slice(0, 200);
    if (d.intent === 'brochure') details.open_items = DOC_TAG[docOf(fm)][docStateOf(fm, home(d.project))] || DOC_TAG.brochure.via_advisor;
    if (d.intent === 'eoi_notify') details.open_items = EOI_NOTIFY_TAG;
    if (d.intent === 'eoi_request') details.open_items = EOI_REQ_TAG;
    if (d.intent === 'interest') details.open_items = INTEREST_TAG;
    if (d.intent === 'launch_alert') { details.open_items = LAUNCH_TAG; delete details.timeline; }
    if (svc) {
      // Only this service's answers go with the request (Section 6).
      ['budget', 'area', 'timeline', 'home', 'unit', 'visit_day'].forEach(k => delete details[k]);
      details.service = d.intent;
      details.role = picked('role')[0];
      details.location = val('location').replace(/\s+/g, ' ').slice(0, 160);
      if (d.intent === 'land_acquisition') {
        details.extent = String(Number(val('extent')));
        details.extent_unit = val('extent_unit');
        details.structure = val('structure');
      } else {
        details.area_sqft = String(Math.round(Number(val('area_sqft'))));
        details.lease_type = val('lease_type');
        details.timeline = val('timeline');
      }
    }
    const args = {
      full_name: name, phone, intent: (INTENT[d.intent] || {}).as || d.intent, consent: true, consent_wording: CONSENT,
      project: d.project || null, preferred_time: picked('time')[0] || null,
      message: d.sourcing ? [
        d.sourcing === 'search' ? 'Please source homes beyond the current selection.' : 'Please review my home options.',
        f.shareProfile?.checked ? 'Life Profile shared by buyer — ' + f.shareProfile.value : '',
        val('message')
      ].filter(Boolean).join('\n') : d.open
        ? [val('message'), details.open_items].filter(Boolean).join('\n') || null
        : val('message') || d.msg || (d.intent === 'brochure' && home(d.project) ? `Please email me the ${docOf(fm) === 'layout' ? 'floor plans' : 'brochure'} for ${home(d.project).name}.`
          : d.intent === 'eoi_notify' && home(d.project) ? `Please tell me when official EOIs open for ${home(d.project).name}.`
          : d.intent === 'eoi_request' && home(d.project) ? `I confirm I want Brickloop to request an EOI for me for ${home(d.project).name}.`
          : d.intent === 'interest' && home(d.project) ? `I would like to register my interest in ${home(d.project).name} before it launches.`
          : d.intent === 'launch_alert' ? 'Please tell me when a project that fits is announced.' : null), details, page: (location.hash || '#top').slice(0, 120),
    };
    // The same request again in this visit: show the reference it already has and send nothing
    const sig = JSON.stringify([args.intent, args.project, args.preferred_time, args.message, details, phone.replace(/[^0-9+]/g, ''), email.toLowerCase()]);
    const attr = source(); if (Object.keys(attr).length) details.attribution = attr;
    keep({ name, phone, email: email || me().email || '' });
    if (sent()[sig]) { done(fm, name, sent()[sig], phone, true, email); return; }
    if (val('website')) { done(fm, name, 'BL-TEST', phone, false, email); return; } // a form-filling robot: say thanks, send nothing
    fm.dataset.busy = '1';
    const b = $('button[type=submit]', fm), bt = b.textContent;
    b.disabled = true; b.textContent = 'Sending…';
    try {
      const ref = await send(args);
      remember(sig, ref);
      done(fm, name, ref, phone, false, email);
      crmKick();
    } catch (err) {
      const why = nice(err && err.message);
      st.innerHTML = `${esc(why || 'We could not send that just now.')} ${why ? '' : `Please try again, or <a class="lk" href="tel:${TEL}">call ${TEL_TXT}</a> or <a class="lk" href="${esc(wa(args.project ? waText(home(args.project)) : ''))}" target="_blank" rel="noopener">WhatsApp us</a>.`}`;
      b.disabled = false; b.textContent = bt;
    }
    delete fm.dataset.busy;
  }, true);

  function done(fm, name, ref, phone, again, email) {
    const how = reachOf(fm), to = how === 'email' ? `We’ll email you at ${email}.` : `We’ll ${how === 'phone' ? 'call you on' : 'reply on WhatsApp at'} ${phone}.`;
    let I = INTENT[fm.dataset.intent] || INTENT.callback;
    const l = home(fm.dataset.project);
    if (fm.dataset.intent === 'brochure') {
      const k = docOf(fm), st = docStateOf(fm, l), what = k === 'layout' ? 'floor plans' : 'brochure', pl = k === 'layout';
      I = { ok: st === 'unavailable' ? `We will let you know when the ${what} ${pl ? 'are' : 'is'} available.`
        : st === 'available' ? `Your request is in. We will email the approved ${what} to you.`
        : `Your request is in. An advisor will get the latest ${what} and email ${pl ? 'them' : 'it'} to you.` };
    }
    const box = document.createElement('div');
    box.className = 'lok';
    box.innerHTML = `<p class="eyebrow dk">Sent</p><h3 tabindex="-1">Thank you, ${esc(name.split(' ')[0])}.</h3>
      <p>${esc(again ? 'We already have this request, so we have not sent it twice.' : I.ok)} Your reference is <b>${esc(ref)}</b>. ${esc(to)}</p>
      <p class="lalt"><a class="lk" href="${esc(wa(`Hi Brickloop, my reference is ${ref}.${l ? ' It is about ' + l.name + '.' : ''}`))}" target="_blank" rel="noopener">Message us on WhatsApp</a> <a class="lk" href="tel:${TEL}">Call ${TEL_TXT}</a></p>`;
    fm.replaceWith(box);
    // Other forms on the page start with the name and number filled in; the consent box is ticked each time
    const em = me().email || '';
    $$('form.lead').forEach(f => { if (!f.elements.name.value) f.elements.name.value = name; if (!f.elements.phone.value) f.elements.phone.value = phone; if (!f.elements.email.value) f.elements.email.value = em; });
    $('h3', box).focus();
  }

  /* ---------- The sheet: the same form over the page, from any button with data-lead ---------- */
  let dlg, from = null;
  function open(intent, o = {}, el) {
    // 24 Dec review, section 10: every second-opinion action opens the question-first flow (opinion.js), never this form.
    if (intent === 'second_opinion' && window.BLOpinion) return window.BLOpinion.open(o, el);
    if (!dlg) {
      document.body.insertAdjacentHTML('beforeend', `<dialog class="lsheet" aria-labelledby="lsh-h">
        <div class="lshead"><h2 id="lsh-h"></h2><button type="button" class="lsx">Close</button></div><div class="lsbody"></div></dialog>`);
      dlg = $('.lsheet');
      $('.lsx', dlg).addEventListener('click', () => dlg.close());
      dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); }); // a tap on the dimmed page
      dlg.addEventListener('close', () => { document.documentElement.classList.remove('lsopen'); from && from.isConnected && from.focus(); });
    }
    from = el || document.activeElement;
    const I = INTENT[intent] || INTENT.callback, lp = home(o.project);
    $('#lsh-h', dlg).textContent = o.title || (intent === 'brochure' ? `${o.doc === 'layout' ? 'Floor plans' : 'Brochure'}${lp ? ' for ' + lp.name : ''}` : I.h(lp));
    // Section 6: the two business services open the three-service form, with the service and role already chosen.
    $('.lsbody', dlg).innerHTML = isService(intent) ? services({ service: intent, role: o.role, page: o.page || location.hash.slice(2).split(/[/?]/)[0] })
      : form(intent, { ...o, title: false });
    document.documentElement.classList.add('lsopen');
    dlg.showModal();
    const first = $$('.lsbody input:not([value]), .lsbody input[value=""]', dlg).find(x => !x.closest('[hidden]')) || $('.lsbody button[type=submit]', dlg);
    first && first.focus();
  }
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-lead]'); if (!t) return;
    e.preventDefault();
    const d = t.dataset;
    open(d.lead, { project: d.project, projects: d.projects, unit: d.unit, area: d.area, home: d.home, msg: d.msg, open: d.open, title: d.title, role: d.role, src: d.src, concern: d.concern, doc: d.doc, docState: d.docstate, prefill: d.prefill }, t);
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
    // 30 Dec: the homepage no longer has its own form, so there its button opens the shortlist enquiry like everywhere else.
    // A page that still has the homepage form box (#homeLead) keeps the jump to it.
    const onHome = !h.startsWith('#/') && !pm, form = onHome && $('#homeLead');
    go.toggleAttribute('data-jump', !!form);
    if (form) { delete go.dataset.lead; delete go.dataset.project; go.textContent = 'Get a shortlist'; }
    else if (onHome) { go.dataset.lead = 'shortlist'; delete go.dataset.project; go.textContent = 'Get a shortlist'; }
    else if (l && l.enquiries !== false) {
      const ls = window.BLUI && window.BLUI.launchState ? window.BLUI.launchState(l) : '';
      const [lead, t] = ls === 'eoi_awaiting' ? ['eoi_notify', 'Notify me'] : ls === 'eoi_open' ? ['eoi_request', 'Request an EOI'] : ls === 'eoi_closed' ? ['callback', 'Speak to an advisor'] : ['brochure', 'Brochure'];
      go.dataset.lead = lead; go.dataset.project = l.id; go.textContent = t; delete go.dataset.doc;
    }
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

  // The second-opinion flow (opinion.js) sends through the same submit_lead call, attribution and CRM nudge as every form here.
  window.BLLead = { form, open, wa, TEL, TEL_TXT, waText, bar, crmKick, services,
    submit: send, attribution: source, nice, phoneOk, emailOk, account: () => (acctReady() ? { ...acct } : null), loadAccount: loadAcct };
})();
