/* Brickloop accounts: email sign-in, saved homes, requests for each kind of client and partner,
   EOIs, contact preferences, and the team console. Talks to the database with the publishable key
   only; row-level security in the database decides what each person may read or change. */
(() => {
  const C = window.BL_CONFIG, U = window.BLUI, P = window.BLPages;
  if (!C || !U || !P || !window.supabase) return; // the rest of the site works without accounts
  const { $, $$, esc, byId, L, observe, single } = U;
  const { hero, draft, sel } = P.parts;
  // Sign-in is by the link in Supabase's standard email (BL_CONFIG.signInCode turns on the six-digit code step
  // once a custom email template carries the code). The link comes back to this page with the session in the
  // address after '#', so it works even when the email is opened in another browser or on another device.
  const CODE = !!C.signInCode;
  const back = new URLSearchParams(location.hash.slice(1));
  const linkIn = back.has('access_token');
  let linkErr = !linkIn && (back.get('error_code') || back.get('error')) ? (back.get('error_code') || back.get('error')) : '';
  const NEXT = 'bl-next';
  const remember = () => { try { localStorage.setItem(NEXT, location.hash.slice(1) || '/account'); } catch (e) { /* fine without it */ } };
  const recall = () => { try { const n = localStorage.getItem(NEXT); localStorage.removeItem(NEXT); return n; } catch (e) { return null; } };
  // Take the session out of the address at once, so it stays out of this page's history and links,
  // and put back the page the person asked from (on another device, their account).
  const tokens = linkIn ? { access_token: back.get('access_token'), refresh_token: back.get('refresh_token') } : null;
  if (linkIn || linkErr) history.replaceState(null, '', location.pathname + '#' + (linkIn ? (recall() || '/account') : '/account'));
  const sb = window.supabase.createClient(C.url, C.key, {
    auth: { flowType: CODE ? 'pkce' : 'implicit', persistSession: true, autoRefreshToken: true, detectSessionInUrl: CODE },
  });
  window.BLDB = sb;

  /* ================= State ================= */
  let session = null, roles = [], ready = false;
  const STAFF = ['advisor', 'listings_editor', 'approver', 'admin'];
  const has = r => roles.includes(r) || roles.includes('admin');
  const isStaff = () => roles.some(r => STAFF.includes(r));
  const uid = () => session && session.user.id;
  const PAGES = ['account', 'work-with-us', 'brief', 'console', 'for'];
  const onOurPage = () => PAGES.includes(location.hash.slice(2).split('/')[0]);

  async function loadRoles() {
    roles = [];
    if (!session) return;
    const { data } = await sb.from('user_roles').select('role').eq('user_id', uid());
    roles = (data || []).map(r => r.role);
  }
  function navLink() {
    const a = $('#acctLink'); if (!a) return;
    a.textContent = session ? 'Account' : 'Sign in';
  }

  /* ================= Words ================= */
  const nice = e => {
    const m = String((e && (e.message || e.error_description)) || e || '');
    if (/rate limit|security purposes|only request this after/i.test(m)) return 'Please wait a minute before asking for another email.';
    if (/expired|invalid.*(otp|token)|token.*invalid/i.test(m)) return 'That code did not work. Check it, or ask for a new one.';
    if (/not taking enquiries/.test(m)) return 'This home is not taking enquiries right now.';
    if (/not taking EOIs/.test(m)) return 'This home is not taking EOIs right now.';
    if (/eois_one_active|duplicate key/.test(m)) return 'You already have an open request for this.';
    if (/brief_payload_valid/.test(m)) return 'Please answer every question marked required.';
    if (/phone/.test(m) && /check/.test(m)) return 'Please enter a valid mobile number.';
    if (/maximum allowed size|too large|payload/i.test(m)) return 'That file is too big.';
    if (/mime type|not supported/i.test(m)) return 'That kind of file cannot be added here.';
    if (/at most 40 photos/.test(m)) return 'A listing can have at most 40 photos.';
    if (/Failed to fetch|NetworkError|network/i.test(m)) return 'We could not reach Brickloop just now. Please try again.';
    return m.replace(/^.*?:\s*/, '') || 'Something went wrong. Please try again.';
  };
  const when = t => t ? new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const whenT = t => t ? new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
  const STATUS = {
    received: 'Received', in_review: 'Being reviewed', needs_info: 'We need a detail from you', matched: 'Options shared',
    closed: 'Closed', withdrawn: 'Withdrawn', registered: 'Registered', sent_to_developer: 'Sent to the developer',
    receipt_confirmed: 'Developer confirmed receipt', draft: 'Draft', published: 'Published', delisted: 'Delisted',
  };
  const CHANNELS = [['phone', 'Phone call'], ['whatsapp', 'WhatsApp'], ['email', 'Email']];
  const CONSENT = {
    contact_phone: 'Brickloop may call me about my requests.',
    contact_whatsapp: 'Brickloop may message me on WhatsApp about my requests.',
    contact_email: 'Brickloop may email me about my requests.',
    share_with_developer: 'Brickloop may share my name and contact details with a developer when I register an EOI or ask for a visit.',
    updates: 'Brickloop may send me occasional updates on homes and neighbourhoods.',
  };
  const PH = ' [Consent wording to be approved]';
  const consentRow = (purpose, granted) => ({ purpose, granted, wording: CONSENT[purpose] + PH, wording_version: C.consentVersion });

  /* ================= Requests: one form per kind of client or partner ================= */
  const budgets = [['Under ₹1 Cr', 'Under ₹1 Cr'], ['₹1 to 2 Cr', '₹1 to 2 Cr'], ['₹2 to 4 Cr', '₹2 to 4 Cr'], ['Above ₹4 Cr', 'Above ₹4 Cr']];
  const soon = [['Within 6 months', 'Within 6 months'], ['Within a year', 'Within a year'], ['1 to 3 years', '1 to 3 years'], ['Flexible', 'Flexible']];
  const KINDS = {
    second_opinion: { g: 'Buying a home', t: 'A second opinion on a home', d: 'You have a home in mind. We look at it with you before you commit.', f: [
      { k: 'projects', t: 'Which home or homes?', type: 'textarea', req: 1, hint: 'Project names, or links to them' },
      { k: 'stage', t: 'Where are you?', type: 'select', opts: [['Just looking', 'Just looking'], ['Visited', 'Visited'], ['About to book', 'About to book'], ['Already booked', 'Already booked']] },
      { k: 'concerns', t: 'What worries you about it?', type: 'textarea' }] },
    requirements: { g: 'Buying a home', t: 'Find me the right home', d: 'Tell us what you need. We come back with homes that fit, and what we know about each.', f: [
      { k: 'budget', t: 'Budget', type: 'select', req: 1, opts: budgets },
      { k: 'localities', t: 'Areas you would consider', type: 'text', req: 1, hint: 'For example Hebbal, Whitefield' },
      { k: 'configuration', t: 'Home', type: 'select', req: 1, opts: [['2 BHK', '2 BHK'], ['3 BHK', '3 BHK'], ['4 BHK or more', '4 BHK or more'], ['Villa', 'Villa'], ['Plot', 'Plot']] },
      { k: 'possession_by', t: 'Move in by', type: 'select', req: 1, opts: [['Ready now', 'Ready now'], ...soon] },
      { k: 'notes', t: 'Anything else that matters', type: 'textarea' }] },
    hni_bulk: { g: 'Buying a home', t: 'Several homes, or a larger purchase', d: 'For families and investors buying more than one home, or a whole floor.', f: [
      { k: 'capital_range', t: 'Capital you plan to deploy', type: 'select', req: 1, opts: [['₹5 to 10 Cr', '₹5 to 10 Cr'], ['₹10 to 25 Cr', '₹10 to 25 Cr'], ['Above ₹25 Cr', 'Above ₹25 Cr']] },
      { k: 'locations', t: 'Locations', type: 'text', req: 1 },
      { k: 'unit_mix', t: 'What mix of homes?', type: 'text', req: 1, hint: 'For example four 3 BHKs, or one floor' },
      { k: 'horizon', t: 'Holding period', type: 'select', opts: [['Under 3 years', 'Under 3 years'], ['3 to 7 years', '3 to 7 years'], ['Long term', 'Long term']] }] },
    interior_advisory: { g: 'Buying a home', t: 'Plan the interiors of your new home', d: 'Before handover, so the work starts on the right foot.', f: [
      { k: 'home_type', t: 'Home', type: 'text', req: 1, hint: 'For example 3 BHK apartment' },
      { k: 'possession_date', t: 'Handover expected', type: 'month', req: 1 },
      { k: 'budget', t: 'Interiors budget', type: 'select', req: 1, opts: [['Under ₹10 L', 'Under ₹10 L'], ['₹10 to 25 L', '₹10 to 25 L'], ['Above ₹25 L', 'Above ₹25 L']] },
      { k: 'priorities', t: 'What matters most', type: 'textarea', req: 1 }] },
    landowner: { g: 'Land and development', t: 'Develop or sell your land', d: 'For landowners weighing a joint development, a joint venture or a sale.', f: [
      { k: 'relationship', t: 'You are', type: 'select', req: 1, opts: [['The owner', 'The owner'], ['A family member of the owner', 'A family member of the owner'], ['Holding a power of attorney', 'Holding a power of attorney'], ['Representing the owner', 'Representing the owner']] },
      { k: 'locality', t: 'Where is the land?', type: 'text', req: 1 },
      { k: 'extent', t: 'Extent', type: 'text', req: 1, hint: 'Acres, guntas or sq ft' },
      { k: 'objective', t: 'What would you like?', type: 'select', req: 1, opts: [['Joint development', 'Joint development'], ['Joint venture', 'Joint venture'], ['Outright sale', 'Outright sale'], ['Not sure yet', 'Not sure yet']] },
      { k: 'title_notes', t: 'Anything about the title we should know', type: 'textarea' }] },
    developer_mandate: { g: 'Land and development', t: 'Developers: land or a sales mandate', d: 'Tell us the land you are looking for, or the project you want sold well.', f: [
      { k: 'locations', t: 'Locations', type: 'text', req: 1 },
      { k: 'acreage', t: 'Land size', type: 'text', req: 1, hint: 'For example 3 to 5 acres' },
      { k: 'asset_type', t: 'Asset type', type: 'select', req: 1, opts: [['Residential', 'Residential'], ['Plotted', 'Plotted'], ['Commercial', 'Commercial'], ['Mixed use', 'Mixed use']] },
      { k: 'deal_structure', t: 'Deal structure', type: 'select', req: 1, opts: [['Outright purchase', 'Outright purchase'], ['Joint development', 'Joint development'], ['Sales mandate', 'Sales mandate'], ['Open to options', 'Open to options']] },
      { k: 'notes', t: 'Notes', type: 'textarea' }] },
    virtual_tour: { g: 'Land and development', t: 'Developers: a virtual tour of your project', d: 'A walk-through buyers can take before they visit.', f: [
      { k: 'project_name', t: 'Project', type: 'text', req: 1 },
      { k: 'spaces', t: 'Spaces to cover', type: 'text', req: 1, hint: 'Show home, amenities, site' },
      { k: 'launch_date', t: 'Needed by', type: 'month', req: 1 }] },
    commercial_owner: { g: 'Commercial space', t: 'Lease or sell a commercial space', d: 'For owners of shops, showrooms and offices.', f: [
      { k: 'location', t: 'Location', type: 'text', req: 1 },
      { k: 'area', t: 'Area', type: 'text', req: 1, hint: 'Sq ft' },
      { k: 'frontage', t: 'Frontage', type: 'text', req: 1, hint: 'Feet on the main road' },
      { k: 'access', t: 'Access and parking', type: 'text', req: 1 },
      { k: 'delivery_status', t: 'Condition', type: 'select', req: 1, opts: [['Bare shell', 'Bare shell'], ['Warm shell', 'Warm shell'], ['Fitted out', 'Fitted out'], ['Under construction', 'Under construction']] }] },
    tenant_requirement: { g: 'Commercial space', t: 'Find a space for your business', d: 'For brands and businesses looking for the right frontage and footfall.', f: [
      { k: 'catchment', t: 'Catchment', type: 'text', req: 1, hint: 'Areas or roads you want' },
      { k: 'area', t: 'Area needed', type: 'text', req: 1, hint: 'Sq ft' },
      { k: 'frontage', t: 'Frontage needed', type: 'text', req: 1 },
      { k: 'parking', t: 'Parking needed', type: 'text', req: 1 },
      { k: 'budget', t: 'Monthly rent budget', type: 'text', req: 1 },
      { k: 'handover_by', t: 'Needed by', type: 'month', req: 1 }] },
    broker_referral: { g: 'Partners', t: 'Refer a client or a deal', d: 'For brokers and partners who want to work with Brickloop.', f: [
      { k: 'referral_type', t: 'Referral', type: 'select', req: 1, opts: [['A home buyer', 'A home buyer'], ['A seller', 'A seller'], ['Land', 'Land'], ['Commercial space', 'Commercial space']] },
      { k: 'summary', t: 'Tell us about it', type: 'textarea', req: 1 }] },
  };
  const KIND_NAME = k => (KINDS[k] || {}).t || (k === 'general_enquiry' ? 'Question or call back' : k);

  /* ================= Persona groups: one screen each, with only what that group needs ================= */
  // n: the persona numbers from the Brickloop app plan. Persona 12 (research readers) needs no account: the Journal serves them.
  const GROUPS = {
    buyers: { t: 'Home buyers', who: 'Buying a home to live in: just starting, ready to decide, or planning the interiors.', n: [1, 2, 17],
      kinds: ['requirements', 'second_opinion', 'interior_advisory'], also: ['general_enquiry'], homes: true,
      h: ['Find the home that <em>earns your yes.</em>', 'Save homes, compare them side by side, and ask for a second opinion before you commit.'],
      links: [['#/homes', 'Browse homes'], ['#/yes-test', 'The Yes Test'], ['#/true-cost', 'The true cost'], ['#/journal', 'Journal']] },
    investors: { t: 'Investors', who: 'Buying for rent or growth, or several homes at once.', n: [3, 4, 11],
      kinds: ['hni_bulk', 'requirements'], homes: true,
      h: ['Invest with <em>the full picture.</em>', 'Tell us the capital and the mix. We come back with homes and the facts behind them.'],
      note: 'Rental yield and price-growth tools come once we have real rent and price data. We will not show invented numbers.',
      links: [['#/homes', 'Browse homes'], ['#/neighbourhoods', 'Neighbourhoods'], ['#/true-cost', 'The true cost']] },
    land: { t: 'Land and development', who: 'Landowners, developers and land investors.', n: [5, 6, 7],
      kinds: ['landowner', 'developer_mandate'],
      h: ['Land, handled <em>in confidence.</em>', 'Whether you own land or want to build on it, one brief starts the conversation.'],
      note: 'Land briefs are confidential. Nothing is shared with a buyer, developer or owner until you approve it.',
      links: [['#/how-we-assess', 'How we assess'], ['#/contact', 'Speak to an advisor']] },
    commercial: { t: 'Commercial space', who: 'Owners of shops, showrooms and offices, and businesses looking for space.', n: [9, 10],
      kinds: ['commercial_owner', 'tenant_requirement'],
      h: ['The right space, <em>the right frontage.</em>', 'List a space you own, or tell us the space your business needs.'],
      links: [['#/neighbourhoods', 'Neighbourhoods'], ['#/contact', 'Speak to an advisor']] },
    partners: { t: 'Partners', who: 'Brokers who refer clients and deals, and builders who want a virtual tour.', n: [8, 16],
      kinds: ['broker_referral', 'virtual_tour'],
      h: ['Work with <em>Brickloop.</em>', 'Every referral and request gets a reference, and you can follow it here.'],
      links: [['#/about', 'About Brickloop'], ['#/contact', 'Speak to an advisor']] },
    team: { t: 'Brickloop team', who: 'Advisors, listings staff and admins.', n: [13, 14, 15], team: true },
  };
  const VKEY = (window.BL_CONFIG && window.BL_CONFIG.viewKey) || 'bl-view';
  const getView = () => { try { return localStorage.getItem(VKEY) || ''; } catch (e) { return ''; } };
  const setView = g => { try { g ? localStorage.setItem(VKEY, g) : localStorage.removeItem(VKEY); } catch (e) { /* the screen still works without it */ } };
  // A chosen view wins; otherwise the team role, then the kind of the latest request, decides.
  const viewFor = (briefs, eois) => {
    const v = getView(); if (GROUPS[v]) return v;
    if (isStaff()) return 'team';
    const k = (briefs || [])[0] && briefs[0].kind;
    const g = Object.keys(GROUPS).find(x => (GROUPS[x].kinds || []).includes(k) && !(x === 'investors' && k === 'requirements'));
    return g || ((eois || []).length ? 'buyers' : '');
  };

  /* ================= Sign in with an emailed link (or code) ================= */
  // Puts an email step into box. Resolves once the person is signed in: here, or in another tab of this browser.
  const linkNote = () => {
    if (!linkErr) return '';
    return /expired|otp/i.test(linkErr)
      ? 'That sign-in link has expired or was already used. Enter your email for a new one.'
      : 'That sign-in link did not work. Enter your email for a new one.';
  };
  function gate(box, intro) {
    return new Promise(resolve => {
      if (session) return resolve(session);
      box.hidden = false;
      box.innerHTML = `<div class="gate">
        <p class="gl">${(intro || 'Sign in with your email to continue. We email you a link. No password.').replace(/a code/g, CODE ? 'a code' : 'a link')}</p>
        <div class="g1"><label class="inp"><span>Email</span><input type="email" autocomplete="email" data-g-email></label>
        <button class="btn" type="button" data-g-send>${CODE ? 'Email me a code' : 'Email me a sign-in link'}</button></div>
        <div class="g2" hidden><label class="inp"><span>Code from the email</span><input inputmode="numeric" autocomplete="one-time-code" maxlength="10" data-g-code></label>
        <button class="btn" type="button" data-g-verify>Sign in</button>
        <button class="lk" type="button" data-g-back>Use another email</button></div>
        <div class="g3" hidden><button class="lk" type="button" data-g-again>Send it again</button>
        <button class="lk" type="button" data-g-back2>Use another email</button></div>
        <p class="gmsg" role="status" aria-live="polite"></p></div>`;
      const msg = t => { $('.gmsg', box).textContent = t; };
      const em = $('[data-g-email]', box), code = $('[data-g-code]', box);
      let addr = '';
      const send = async () => {
        addr = em.value.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) { msg('Please enter your email address.'); em.focus(); return; }
        $('[data-g-send]', box).disabled = true; msg('Sending…');
        remember();
        const { error } = await sb.auth.signInWithOtp({ email: addr, options: { shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname } });
        $('[data-g-send]', box).disabled = false;
        if (error) { msg(nice(error)); return; }
        $('.g1', box).hidden = true;
        if (CODE) {
          $('.g2', box).hidden = false;
          msg(`We sent an email to ${addr}. Enter the code from it, or open its link on this device.`);
          code.focus();
        } else {
          $('.g3', box).hidden = false;
          msg(`We sent a sign-in link to ${addr}. Open it on this device and you are in. Keep this page open; it carries on by itself. The email can take a minute, and may land in spam.`);
        }
      };
      const verify = async () => {
        const t = code.value.replace(/\D/g, '');
        if (t.length < 6) { msg('Please enter the code from the email.'); code.focus(); return; }
        $('[data-g-verify]', box).disabled = true; msg('Checking…');
        const { data, error } = await sb.auth.verifyOtp({ email: addr, token: t, type: 'email' });
        $('[data-g-verify]', box).disabled = false;
        if (error) { msg(nice(error)); code.select(); return; }
        session = data.session; await loadRoles(); navLink();
        box.innerHTML = ''; box.hidden = true; resolve(session);
      };
      $('[data-g-send]', box).addEventListener('click', send);
      em.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); send(); } });
      $('[data-g-verify]', box).addEventListener('click', verify);
      code.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); verify(); } });
      const again = () => { $('.g1', box).hidden = false; $('.g2', box).hidden = true; $('.g3', box).hidden = true; msg(''); em.focus(); };
      $('[data-g-back]', box).addEventListener('click', again);
      $('[data-g-back2]', box).addEventListener('click', again);
      $('[data-g-again]', box).addEventListener('click', send);
      if (linkErr) { msg(linkNote()); linkErr = ''; }
      // A link opened in another tab signs this one in too
      const off = sb.auth.onAuthStateChange((ev, s) => {
        if (s && box.isConnected && !box.hidden) { off.data.subscription.unsubscribe(); setTimeout(async () => { session = s; await loadRoles(); navLink(); box.innerHTML = ''; box.hidden = true; resolve(s); }, 0); }
      });
    });
  }

  /* ================= Sending a request ================= */
  async function saveContact(name, phone) {
    const up = {};
    if (name) up.full_name = name.slice(0, 120);
    if (phone) up.phone = phone;
    if (!Object.keys(up).length) return;
    up.updated_at = new Date().toISOString();
    const { error } = await sb.from('profiles').update(up).eq('id', uid());
    if (error) throw error;
  }
  async function sendBrief({ kind, project, payload, channel, time, name, phone }) {
    await saveContact(name, phone);
    const c = await sb.from('consents').insert(consentRow('contact_' + channel, true));
    if (c.error) throw c.error;
    const row = { kind, payload, contact_channel: channel };
    if (project) row.project_id = project;
    if (time) row.contact_time = time.slice(0, 80);
    const { data, error } = await sb.from('briefs').insert(row).select('ref').single();
    if (error) throw error;
    return data.ref;
  }
  const phoneOk = p => /^\+?[0-9 ]{10,16}$/.test(p);
  const doneMsg = ref => `Sent. Your reference is <b>${esc(ref)}</b>. An advisor will be in touch, and you can follow it in <a class="lk" href="#/account">your account</a>.`;

  // The quick forms already on the site (homepage, property page, contact page)
  document.addEventListener('submit', async e => {
    const fm = e.target.closest('[data-form]'); if (!fm) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (fm.dataset.busy) return;
    const done = $('.done', fm), say = t => { done.hidden = false; done.innerHTML = t; };
    const f = n => fm.elements[n];
    const name = f('name').value.trim(), phone = f('mobile').value.trim();
    if (!name) { say('Please add your name.'); f('name').focus(); return; }
    if (!phoneOk(phone)) { say('Please enter a 10-digit mobile number.'); f('mobile').focus(); return; }
    if (!f('consent').checked) { say('Please tick the consent box to continue.'); f('consent').focus(); return; }
    let gbox = $('.gatebox', fm);
    if (!gbox) { gbox = document.createElement('div'); gbox.className = 'gatebox'; done.before(gbox); }
    done.hidden = true;
    await gate(gbox, 'One step to send it: confirm your email. We email you a code. No password.');
    const kinds = $$('input[name="kind"]:checked', fm).map(x => x.value);
    const pick = id => { const s = $('#' + id, fm); return s && s.value ? s.options[s.selectedIndex].text : ''; };
    const payload = { message: (f('note') && f('note').value.trim()) || 'Please call me back.' };
    if (kinds.length) payload.looking_for = kinds;
    [['cbud', 'budget'], ['carea', 'area'], ['cwhen', 'timeline']].forEach(([id, k]) => { const v = pick(id); if (v) payload[k] = v; });
    fm.dataset.busy = '1'; say('Sending…');
    try {
      const ref = await sendBrief({ kind: 'general_enquiry', project: fm.dataset.project, payload, channel: 'phone', name, phone });
      say(doneMsg(ref)); fm.reset();
    } catch (err) { say(esc(nice(err))); }
    delete fm.dataset.busy;
  }, true);

  /* ================= Property page: save, and register an EOI ================= */
  window.BLHooks.prop = (l, v) => {
    const askForm = $('#p-ask form', v);
    if (l.live && l.enquiries === false && askForm) {
      askForm.outerHTML = `<p class="lede">This home is not taking enquiries right now. <a class="lk" href="#/contact">Speak to an advisor</a> about similar homes.</p>`;
    } else if (askForm) askForm.dataset.project = l.id;
    if (!l.live) return;
    const bar = $('.lnav .in', v);
    bar.insertAdjacentHTML('beforeend', `<button class="lk save" data-save="${esc(l.id)}" aria-pressed="false">Save</button>`);
    drawSave(l.id);
    if (l.eoi) {
      $('#p-ask', v).insertAdjacentHTML('beforebegin', `<section class="sec eoisec" id="p-eoi"><div class="wrap center">
        <p class="eyebrow dk rv">Expression of interest</p>
        <h2 class="h-xl rv d1">Register your <em>interest.</em></h2>
        <p class="lede rv d2">${esc(l.eoiRoute || 'EOI')}. We register it with the developer and tell you each step. Nothing is paid here.</p>
        <form class="form eoiform rv d2" novalidate>
          ${sel('eoich', 'How should we reach you?', CHANNELS, 'phone')}
          <label class="consent"><input type="checkbox" name="share" required><span>${esc(CONSENT.share_with_developer)} <span class="ph">${PH.trim()}</span></span></label>
          <div class="gatebox" hidden></div>
          <button class="btn" type="submit">Register interest</button>
          <p class="done" role="status" hidden></p>
        </form></div></section>`);
      observe($('#p-eoi', v));
      $('.eoiform', v).addEventListener('submit', async e => {
        e.preventDefault();
        const fm = e.target, done = $('.done', fm), say = t => { done.hidden = false; done.innerHTML = t; };
        if (!fm.elements.share.checked) { say('Please tick the box so we can share your details with the developer.'); fm.elements.share.focus(); return; }
        done.hidden = true;
        await gate($('.gatebox', fm), 'Confirm your email to register. We email you a code. No password.');
        const ch = $('#eoich', fm).value;
        say('Registering…');
        try {
          const c = await sb.from('consents').insert([consentRow('share_with_developer', true), consentRow('contact_' + ch, true)]);
          if (c.error) throw c.error;
          const { data, error } = await sb.from('eois').insert({ project_id: l.id, contact_channel: ch }).select('ref').single();
          if (error) throw error;
          say(`Registered. Your reference is <b>${esc(data.ref)}</b>. You can follow each step, or withdraw, in <a class="lk" href="#/account">your account</a>.`);
        } catch (err) { say(esc(nice(err))); }
      });
    }
  };
  let saved = null;
  async function loadSaved() {
    if (!session) { saved = new Set(); return saved; }
    const { data } = await sb.from('shortlist_items').select('project_id');
    saved = new Set((data || []).map(r => r.project_id));
    return saved;
  }
  async function drawSave(id) {
    const b = $(`[data-save="${id}"]`); if (!b) return;
    if (saved === null) await loadSaved();
    const on = saved.has(id);
    b.setAttribute('aria-pressed', on); b.textContent = on ? 'Saved' : 'Save';
  }
  async function toggleSave(b) {
    const id = b.dataset.save;
    if (!session) { location.hash = '#/account'; sessionStorage.setItem('bl-save', id); return; }
    b.disabled = true;
    if (saved === null) await loadSaved();
    const on = saved.has(id);
    const { error } = on ? await sb.from('shortlist_items').delete().eq('project_id', id).eq('user_id', uid())
      : await sb.from('shortlist_items').insert({ project_id: id });
    b.disabled = false;
    if (!error) { on ? saved.delete(id) : saved.add(id); }
    drawSave(id);
  }

  /* ================= Account page ================= */
  async function account(v) {
    if (!ready) { v.innerHTML = `<section class="sec"><div class="wrap"><p class="mute" role="status">Loading…</p></div></section>`; return 'Your account'; }
    if (!session) {
      v.innerHTML = hero('Your account', 'Sign in, <em>no password.</em>', 'Follow your requests, keep the homes you like, and choose how we contact you.') +
        `<section class="sec acsec"><div class="wrap narrow"><div class="gatebox"></div></div></section>`;
      gate($('.gatebox', v), 'Enter your email. We email you a code to sign in. New here? The same step creates your account.').then(async () => {
        const id = sessionStorage.getItem('bl-save'); sessionStorage.removeItem('bl-save');
        if (id) { await sb.from('shortlist_items').insert({ project_id: id }); saved = null; }
        window.BLRoute();
      });
      return 'Sign in';
    }
    v.innerHTML = hero('Your account', 'Everything <em>in one place.</em>', '') + `<section class="sec acsec"><div class="wrap"><p class="mute" role="status">Loading your account…</p></div></section>`;
    const [pr, cs, sh, br, eo, ev] = await Promise.all([
      sb.from('profiles').select('full_name, phone').eq('id', uid()).maybeSingle(),
      sb.from('current_consents').select('purpose, granted').eq('user_id', uid()),
      sb.from('shortlist_items').select('project_id, created_at').order('created_at', { ascending: false }),
      sb.from('briefs').select('id, ref, kind, project_id, status, created_at').eq('user_id', uid()).order('created_at', { ascending: false }),
      sb.from('eois').select('id, ref, project_id, eoi_type, status, developer_receipt, created_at').eq('user_id', uid()).order('created_at', { ascending: false }),
      sb.from('enquiry_events').select('brief_id, eoi_id, kind, detail, at').order('at'),
    ]);
    if (!v.isConnected || location.hash !== '#/account') return 'Your account';
    const p = pr.data || {}, con = Object.fromEntries((cs.data || []).map(c => [c.purpose, c.granted]));
    const evs = ev.data || [], timeline = (k, id) => evs.filter(x => x[k] === id && x.kind !== 'assignment');
    const pname = id => { const l = byId(id); return l ? l.name : id; };
    const item = (x, k, title, wd) => `<li class="req">
        <div class="rh"><b>${esc(title)}</b><span class="tag ${x.status}">${esc(STATUS[x.status] || x.status)}</span></div>
        <p class="mute">${esc(x.ref)}${x.project_id ? ' · ' + esc(pname(x.project_id)) : ''} · Sent ${when(x.created_at)}</p>
        ${timeline(k, x.id).length ? `<ol class="tl">${timeline(k, x.id).map(t => `<li><span>${whenT(t.at)}</span>${esc(t.kind === 'status' ? (STATUS[(t.detail || '').split(':')[0]] || t.detail) + ((t.detail || '').includes(':') ? ':' + t.detail.split(':').slice(1).join(':') : '') : t.detail || t.kind)}</li>`).join('')}</ol>` : ''}
        ${['withdrawn', 'closed'].includes(x.status) ? '' : `<button class="lk" data-wd="${wd}" data-id="${x.id}">Withdraw</button>`}
      </li>`;
    const savedL = (sh.data || []).map(s => byId(s.project_id)).filter(Boolean);
    const view = viewFor(br.data, eo.data), G = GROUPS[view];
    const strip = `<p class="viewbar">${G ? `Your screen: <b>${esc(G.t)}</b> <a class="lk" href="#/for/${view}">Open it</a> <a class="lk" href="#/for">Change</a>` : `<a class="lk" href="#/for">Pick who you are</a> for a screen with only what you need.`}</p>`;
    const showSaved = !G || G.homes || savedL.length;
    v.innerHTML = hero('Your account', `Hello${p.full_name ? ', <em>' + esc(p.full_name.split(' ')[0]) + '.</em>' : '.'}`, esc(session.user.email || '')) + `
    <section class="sec acsec"><div class="wrap">${strip}</div><div class="wrap acgrid">
      <div class="acmain">
        <h2 class="h-m">Your requests</h2>
        ${(br.data || []).length ? `<ul class="reqs">${br.data.map(b => item(b, 'brief_id', KIND_NAME(b.kind), 'brief')).join('')}</ul>` : `<p class="mute">No requests yet.</p>`}
        <p><a class="lk" href="#/work-with-us">Start a new request</a></p>
        ${(eo.data || []).length ? `<h2 class="h-m">Your EOIs</h2><ul class="reqs">${eo.data.map(x => item(x, 'eoi_id', 'EOI: ' + pname(x.project_id), 'eoi')).join('')}</ul>` : ''}
        ${showSaved ? `<h2 class="h-m">Saved homes</h2>
        ${savedL.length ? `<ul class="savedl">${savedL.map(l => `<li><a href="#home/${esc(l.id)}">${esc(l.name)}</a><span class="mute">${esc(l.loc)} · ${esc(l.price)}</span><button class="lk" data-save="${esc(l.id)}" aria-pressed="true">Remove</button></li>`).join('')}</ul>` : `<p class="mute">Save a home from its page to keep it here.</p>`}` : ''}
      </div>
      <aside class="acside">
        <form class="form acform" id="acProfile" novalidate>
          <h2 class="h-s">Your details</h2>
          <label class="inp"><span>Name</span><input name="name" autocomplete="name" value="${esc(p.full_name || '')}"></label>
          <label class="inp"><span>Mobile number</span><input name="mobile" type="tel" inputmode="tel" autocomplete="tel" value="${esc(p.phone || '')}"></label>
          <button class="btn" type="submit">Save details</button>
          <p class="done" role="status" hidden></p>
        </form>
        <fieldset class="prefs"><legend class="h-s">How we may contact you</legend>
          ${Object.keys(CONSENT).map(k => `<label class="consent"><input type="checkbox" data-consent="${k}" ${con[k] ? 'checked' : ''}><span>${esc(CONSENT[k])}</span></label>`).join('')}
          <p class="fine dk">Each change is recorded with the date. <span class="ph">${PH.trim()}</span></p>
          <p class="done" id="prefMsg" role="status" hidden></p>
        </fieldset>
        <div class="acfoot">${isStaff() ? '<a class="btn" href="#/console">Open the team console</a>' : ''}<button class="lk" data-signout>Sign out</button></div>
      </aside>
    </div></section>`;
    observe(v);
    $('#acProfile').addEventListener('submit', async e => {
      e.preventDefault();
      const fm = e.target, done = $('.done', fm), ph = fm.elements.mobile.value.trim();
      done.hidden = false;
      if (ph && !phoneOk(ph)) { done.textContent = 'Please enter a valid mobile number.'; return; }
      try { await saveContact(fm.elements.name.value.trim(), ph || null); done.textContent = 'Saved.'; } catch (err) { done.textContent = nice(err); }
    });
    $$('[data-consent]', v).forEach(x => x.addEventListener('change', async () => {
      const m = $('#prefMsg'); m.hidden = false;
      const { error } = await sb.from('consents').insert(consentRow(x.dataset.consent, x.checked));
      m.textContent = error ? nice(error) : 'Saved.';
      if (error) x.checked = !x.checked;
    }));
    return 'Your account';
  }

  /* ================= Work with us: every kind of request ================= */
  function work(v) {
    const groups = [...new Set(Object.values(KINDS).map(k => k.g))];
    v.innerHTML = hero('Work with us', 'Tell us where <em>you stand.</em>', 'Buyers, landowners, developers, businesses and partners each start in a different place. Pick yours.') + `
    <section class="sec"><div class="wrap">
      <p class="viewbar">Or open a screen made for you: ${Object.entries(GROUPS).filter(([, G]) => !G.team).map(([k, G]) => `<a class="lk" href="#/for/${k}">${esc(G.t)}</a>`).join(' ')}</p>
      ${groups.map(g => `<h2 class="h-m wg rv">${esc(g)}</h2><div class="wgrid">${Object.entries(KINDS).filter(([, k]) => k.g === g).map(([id, k], i) => `<a class="tool rv${i ? ' d' + Math.min(i, 3) : ''}" href="#/brief/${id}"><h3>${esc(k.t)}</h3><p>${esc(k.d)}</p><span class="lk">Start</span></a>`).join('')}</div>`).join('')}
      <p class="mute wg">Something else? <a class="lk" href="#/contact">Speak to an advisor</a></p>
      ${draft('Descriptions for Brickloop to review before launch.')}
    </div></section>`;
    return 'Work with us';
  }

  /* ================= One request form ================= */
  const field = f => {
    const id = 'bf-' + f.k, star = f.req ? ' <i class="req" aria-hidden="true">*</i>' : '', rq = f.req ? ' required aria-required="true"' : '';
    if (f.type === 'select') return `<label class="sel bsel"><span>${esc(f.t)}${star}</span><select id="${id}" name="${f.k}"${rq}><option value="">Choose</option>${f.opts.map(([k, t]) => `<option value="${esc(k)}">${esc(t)}</option>`).join('')}</select></label>`;
    if (f.type === 'textarea') return `<label class="inp ta"><span>${esc(f.t)}${star}${f.hint ? ' · ' + esc(f.hint) : ''}</span><textarea id="${id}" name="${f.k}" rows="3"${rq}></textarea></label>`;
    return `<label class="inp"><span>${esc(f.t)}${star}${f.hint ? ' · ' + esc(f.hint) : ''}</span><input id="${id}" name="${f.k}" type="${f.type === 'month' ? 'month' : 'text'}"${rq}></label>`;
  };
  async function brief(v, kind, rest) {
    if (!ready) { v.innerHTML = `<section class="sec"><div class="wrap"><p class="mute" role="status">Loading…</p></div></section>`; return 'Loading'; }
    const K = KINDS[kind];
    if (!K) { v.innerHTML = hero('Work with us', 'That form <em>does not exist.</em>', '') + `<section class="sec"><div class="wrap center"><a class="lk" href="#/work-with-us">See every kind of request</a></div></section>`; return 'Not found'; }
    const proj = rest && rest[0] && byId(rest[0]);
    let p = {};
    if (session) { const r = await sb.from('profiles').select('full_name, phone').eq('id', uid()).maybeSingle(); p = r.data || {}; }
    v.innerHTML = hero(esc(K.g), esc(K.t) + '.', esc(K.d)) + `
    <section class="sec bsec"><div class="wrap narrow">
      <form class="form bform" novalidate>
        ${proj ? `<p class="mute">About <a class="lk" href="#home/${esc(proj.id)}">${esc(proj.name)}</a></p>` : ''}
        ${K.f.map(field).join('')}
        <div class="two"><label class="inp"><span>Your name <i class="req" aria-hidden="true">*</i></span><input name="name" autocomplete="name" required value="${esc(p.full_name || '')}"></label>
        <label class="inp"><span>Mobile number <i class="req" aria-hidden="true">*</i></span><input name="mobile" type="tel" inputmode="tel" autocomplete="tel" required value="${esc(p.phone || '')}"></label></div>
        <div class="two">${sel('bf-ch', 'How should we reach you?', CHANNELS, 'phone')}<label class="inp"><span>Best time</span><input name="time" placeholder="For example weekday evenings"></label></div>
        <label class="consent"><input type="checkbox" name="consent" required><span>Brickloop may contact me about this request, the way I chose above. <span class="ph">${PH.trim()}</span></span></label>
        <p class="fine dk">Your answers stay with Brickloop. Only your name, contact details and the kind of request go to our advisors' call list.</p>
        <div class="gatebox" hidden></div>
        <button class="btn" type="submit">Send</button>
        <p class="done" role="status" hidden></p>
        <p class="fine dk"><i class="req" aria-hidden="true">*</i> Required</p>
      </form>
      ${draft('Questions for Brickloop to review before launch.')}
    </div></section>`;
    const fm = $('.bform', v);
    fm.addEventListener('submit', async e => {
      e.preventDefault();
      if (fm.dataset.busy) return;
      const done = $('.done', fm), say = t => { done.hidden = false; done.innerHTML = t; };
      const miss = K.f.find(f => f.req && !fm.elements[f.k].value.trim());
      if (miss) { say(`Please answer: ${esc(miss.t)}.`); fm.elements[miss.k].focus(); return; }
      const name = fm.elements.name.value.trim(), phone = fm.elements.mobile.value.trim();
      if (!name) { say('Please add your name.'); fm.elements.name.focus(); return; }
      if (!phoneOk(phone)) { say('Please enter a 10-digit mobile number.'); fm.elements.mobile.focus(); return; }
      if (!fm.elements.consent.checked) { say('Please tick the consent box to continue.'); fm.elements.consent.focus(); return; }
      done.hidden = true;
      await gate($('.gatebox', fm), 'One step to send it: confirm your email. We email you a code. No password.');
      const payload = {};
      K.f.forEach(f => { const x = fm.elements[f.k].value.trim(); if (x) payload[f.k] = x; });
      fm.dataset.busy = '1'; say('Sending…');
      try {
        const ref = await sendBrief({ kind, project: proj && proj.live ? proj.id : null, payload, channel: $('#bf-ch', fm).value, time: fm.elements.time.value.trim(), name, phone });
        $$('input, select, textarea, button[type=submit]', fm).forEach(x => { x.disabled = true; });
        say(doneMsg(ref));
      } catch (err) { say(esc(nice(err))); }
      delete fm.dataset.busy;
    });
    return K.t;
  }

  /* ================= Team console ================= */
  const CT = { tab: '' };
  const cell = t => `<td>${t == null || t === '' ? '<span class="mute">·</span>' : t}</td>`;
  async function rpc(name, args, msgEl) {
    const { error } = await sb.rpc(name, args);
    if (error && msgEl) { msgEl.hidden = false; msgEl.textContent = nice(error); }
    return !error;
  }
  async function consoleP(v, tab, rest) {
    if (!ready) { v.innerHTML = `<section class="sec"><div class="wrap"><p class="mute" role="status">Loading…</p></div></section>`; return 'Team console'; }
    if (!session) { location.hash = '#/account'; return 'Sign in'; }
    if (!isStaff()) {
      v.innerHTML = hero('Team console', 'For the <em>Brickloop team.</em>', 'Your account does not have a team role. An admin can add one.');
      return 'Team console';
    }
    const tabs = [['today', 'Today', true], ['enquiries', 'Enquiries', has('advisor')], ['listings', 'Listings', has('listings_editor') || has('approver')],
      ['crm', 'CRM queue', has('admin')], ['people', 'People and roles', has('admin')], ['audit', 'Audit log', has('admin')]].filter(t => t[2]);
    CT.tab = tabs.some(t => t[0] === tab) ? tab : tabs[0][0];
    v.innerHTML = `<section class="console"><div class="wrap">
      <div class="chead"><h1 class="h-l">Team console</h1><a class="lk" href="#/account">Your account</a></div>
      <nav class="ctabs" aria-label="Console sections">${tabs.map(([k, t]) => `<a href="#/console/${k}" ${k === CT.tab ? 'aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
      <div id="cbody"><p class="mute" role="status">Loading…</p></div>
    </div></section>`;
    await ({ today: cToday, enquiries: cEnq, listings: cList, crm: cCrm, people: cPeople, audit: cAudit })[CT.tab]($('#cbody'), rest && rest[0]);
    return 'Team console';
  }

  async function cEnq(box, openId) {
    const [inb, adv] = await Promise.all([
      sb.from('advisor_inbox').select('*').order('created_at', { ascending: false }).limit(200),
      has('admin') ? sb.from('user_roles').select('user_id, role').in('role', ['advisor', 'admin']) : Promise.resolve({ data: [] }),
    ]);
    if (inb.error) { box.innerHTML = `<p>${esc(nice(inb.error))}</p>`; return; }
    const rows = inb.data, advIds = [...new Set((adv.data || []).map(a => a.user_id))];
    let names = {};
    if (advIds.length) { const { data } = await sb.from('profiles').select('id, full_name').in('id', advIds); names = Object.fromEntries((data || []).map(x => [x.id, x.full_name || x.id.slice(0, 8)])); }
    box.innerHTML = `<p class="mute">${rows.length} ${rows.length === 1 ? 'enquiry' : 'enquiries'}${has('admin') ? '' : ' assigned to you'}.</p>
      <div class="ctable-wrap"><table class="ct"><thead><tr><th>Ref</th><th>Kind</th><th>Home</th><th>Client</th><th>Status</th><th>Advisor</th><th>Received</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td><button class="lk" data-open="${r.id}">${esc(r.ref)}</button></td>${cell(esc(r.item === 'eoi' ? 'EOI' : KIND_NAME(r.kind)))}${cell(esc(r.project_name || ''))}${cell(esc(r.full_name || '') + (r.phone ? '<br><span class="mute">' + esc(r.phone) + '</span>' : ''))}${cell(esc(STATUS[r.status] || r.status))}${cell(esc(r.assigned_advisor ? (names[r.assigned_advisor] || 'Assigned') : ''))}${cell(when(r.created_at))}</tr>`).join('') || '<tr><td colspan="7" class="mute">Nothing yet.</td></tr>'}
      </tbody></table></div><div id="cdetail"></div>`;
    const open = async id => {
      const r = rows.find(x => x.id === id); if (!r) return;
      const isEoi = r.item === 'eoi';
      const { data: evs } = await sb.from('enquiry_events').select('*').eq(isEoi ? 'eoi_id' : 'brief_id', id).order('at');
      const statuses = isEoi ? ['registered', 'sent_to_developer', 'receipt_confirmed', 'closed', 'withdrawn'] : ['received', 'in_review', 'needs_info', 'matched', 'closed'];
      const d = $('#cdetail');
      d.innerHTML = `<div class="cpanel"><h2 class="h-m">${esc(r.ref)} · ${esc(isEoi ? 'EOI' : KIND_NAME(r.kind))}</h2>
        <dl class="kv">${[['Client', r.full_name], ['Mobile', r.phone], ['Reach by', r.contact_channel], ['Best time', r.contact_time], ['Home', r.project_name], ['EOI type', r.eoi_type], ['Developer receipt', r.developer_receipt]].filter(x => x[1]).map(([k, x]) => `<div><dt>${k}</dt><dd>${esc(x)}</dd></div>`).join('')}
        ${Object.entries(r.payload || {}).map(([k, x]) => `<div><dt>${esc(k.replace(/_/g, ' '))}</dt><dd>${esc(Array.isArray(x) ? x.join(', ') : x)}</dd></div>`).join('')}</dl>
        <h3 class="h-s">Timeline</h3>
        <ol class="tl">${(evs || []).map(t => `<li><span>${whenT(t.at)}</span>${esc(t.kind)}${t.detail ? ': ' + esc(t.detail) : ''}${t.visible_to_client ? ' <i class="mute">(client sees this)</i>' : ''}</li>`).join('') || '<li class="mute">No entries yet.</li>'}</ol>
        <form class="cform2" data-act="status">
          ${sel('cst', 'Status', statuses.map(s => [s, STATUS[s]]), r.status)}
          ${isEoi ? sel('crc', 'Developer receipt', [['', 'No change'], ['sent', 'Sent'], ['received', 'Received'], ['declined', 'Declined']], '') : ''}
          <label class="inp"><span>Note</span><input name="note"></label>
          ${isEoi ? '' : '<label class="consent"><input type="checkbox" name="tell"><span>Show this update to the client</span></label>'}
          <button class="btn" type="submit">Update status</button></form>
        <form class="cform2" data-act="note">
          ${sel('cek', 'Log', [['note', 'Note'], ['visit', 'Site visit'], ['follow_up', 'Follow-up']], 'note')}
          <label class="inp"><span>Details</span><input name="note" required></label>
          <label class="consent"><input type="checkbox" name="tell"><span>Show this to the client</span></label>
          <button class="btn" type="submit">Add to timeline</button></form>
        ${has('admin') ? `<form class="cform2" data-act="assign">${sel('cadv', 'Assign to', [['', 'Choose an advisor'], ...advIds.map(a => [a, names[a] || a.slice(0, 8)])], r.assigned_advisor || '')}<button class="btn" type="submit">Assign</button></form>` : ''}
        <p class="done" role="status" hidden></p></div>`;
      const msg = $('.done', d);
      $$('form', d).forEach(f => f.addEventListener('submit', async e => {
        e.preventDefault();
        const a = f.dataset.act, note = f.elements.note ? f.elements.note.value.trim() || null : null, tell = !!(f.elements.tell && f.elements.tell.checked);
        let ok;
        if (a === 'status') ok = isEoi ? await rpc('set_eoi_status', { eoi: id, new_status: $('#cst', f).value, receipt: $('#crc', f).value || null, note }, msg)
          : await rpc('set_brief_status', { brief: id, new_status: $('#cst', f).value, note, tell_client: tell }, msg);
        if (a === 'note') { if (!note) return; ok = await rpc('log_enquiry_event', { item: id, event_kind: $('#cek', f).value, note, tell_client: tell }, msg); }
        if (a === 'assign') { if (!$('#cadv', f).value) return; ok = await rpc('assign_enquiry', { item: id, advisor: $('#cadv', f).value }, msg); }
        if (ok) cEnq(box, id);
      }));
      d.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    $$('[data-open]', box).forEach(b => b.addEventListener('click', () => open(b.dataset.open)));
    if (openId) open(openId);
  }

  const LF = [
    ['name', 'Project name', 'text', 1], ['developer', 'Developer', 'text', 1], ['locality', 'Locality', 'text', 1],
    ['micro_market', 'Micro-market', 'market', 1], ['home_type', 'Type', 'type', 1], ['configuration', 'Configuration', 'text'],
    ['price_label', 'Price label', 'text'], ['construction_status', 'Stage', 'text'], ['possession', 'Possession', 'text'],
    ['rera_number', 'K-RERA number', 'text'], ['checked_on', 'Checked on', 'date'], ['sources', 'Sources, one link per line', 'lines'],
    ['eoi_route', 'EOI type', 'text'],
  ];
  async function cList(box, editId) {
    const [pj, ch] = await Promise.all([
      sb.from('projects').select('*').order('updated_at', { ascending: false }),
      sb.from('project_changes').select('*').eq('state', 'submitted').order('submitted_at'),
    ]);
    if (pj.error) { box.innerHTML = `<p>${esc(nice(pj.error))}</p>`; return; }
    const rows = pj.data, canPub = has('approver');
    const act = r => {
      const b = [];
      if (canPub || ['draft', 'in_review'].includes(r.listing_state)) b.push(`<button class="lk" data-edit="${r.id}">Edit</button>`);
      else b.push(`<button class="lk" data-prop="${r.id}">Propose a change</button>`);
      if (has('listings_editor')) b.push(`<button class="lk" data-media="${r.id}">Photos and brochure</button>`);
      if (r.listing_state === 'draft') b.push(`<button class="lk" data-st="in_review" data-id="${r.id}">Send for review</button>`);
      if (canPub && ['draft', 'in_review', 'delisted'].includes(r.listing_state)) b.push(`<button class="lk" data-st="published" data-id="${r.id}">${r.listing_state === 'delisted' ? 'List again' : 'Publish'}</button>`);
      if (canPub && r.listing_state === 'published') b.push(`<button class="lk danger" data-st="delisted" data-id="${r.id}">Delist</button>`);
      return b.join(' ');
    };
    box.innerHTML = `<div class="crow"><p class="mute">${rows.length} listings. Changes reach the public site the next time a page loads.</p><button class="btn" data-new>New listing</button></div>
      ${canPub && (ch.data || []).length ? `<div class="cpanel"><h2 class="h-s">Changes waiting for approval</h2><ul class="chg">${ch.data.map(c => `<li><b>${esc((rows.find(r => r.id === c.project_id) || {}).name || c.project_id)}</b> <span class="mute">${esc(Object.entries(c.proposed).map(([k, x]) => k.replace(/_/g, ' ') + ': ' + x).join(' · '))}${c.reason ? ' · ' + esc(c.reason) : ''}</span> <button class="lk" data-rv="1" data-id="${c.id}">Approve</button> <button class="lk" data-rv="0" data-id="${c.id}">Reject</button></li>`).join('')}</ul></div>` : ''}
      <div class="ctable-wrap"><table class="ct"><thead><tr><th>Listing</th><th>Area</th><th>State</th><th>Updated</th><th>Actions</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td><b>${esc(r.name)}</b>${r.is_sample ? ' <span class="label">Sample</span>' : ''}<br><span class="mute">${esc(r.id)}</span></td>${cell(esc(r.locality) + '<br><span class="mute">' + esc(r.micro_market) + '</span>')}${cell('<span class="tag ' + r.listing_state + '">' + esc(STATUS[r.listing_state] || r.listing_state) + '</span>' + (r.delist_reason ? '<br><span class="mute">' + esc(r.delist_reason) + '</span>' : ''))}${cell(when(r.updated_at))}<td class="acts">${act(r)}</td></tr>`).join('')}
      </tbody></table></div><div id="cdetail"></div><p class="done" id="clmsg" role="status" hidden></p>`;
    const msg = $('#clmsg');
    const editor = r => {
      const d = $('#cdetail'), isNew = !r;
      r = r || { listing_state: 'draft', is_sample: false, accepts_enquiries: true, eoi_open: false, sources: [] };
      const inp = ([k, t, ty, req]) => {
        const val = r[k] == null ? '' : r[k];
        if (ty === 'market') return sel('lf-' + k, t, [['', 'Choose'], ...window.BL.markets.map(m => [m, m])], val);
        if (ty === 'type') return sel('lf-' + k, t, [['', 'Choose'], ...Object.entries(single)], val);
        if (ty === 'lines') return `<label class="inp ta"><span>${t}</span><textarea id="lf-${k}" rows="3">${esc((val || []).join('\n'))}</textarea></label>`;
        return `<label class="inp"><span>${t}${req ? ' *' : ''}</span><input id="lf-${k}" type="${ty === 'date' ? 'date' : 'text'}" value="${esc(val)}"></label>`;
      };
      d.innerHTML = `<form class="cpanel lform" novalidate><h2 class="h-m">${isNew ? 'New listing' : 'Edit ' + esc(r.name)}</h2>
        <div class="lgrid">${LF.map(inp).join('')}</div>
        <div class="checks">
          <label class="consent"><input type="checkbox" id="lf-accepts_enquiries" ${r.accepts_enquiries ? 'checked' : ''}><span>Taking enquiries</span></label>
          <label class="consent"><input type="checkbox" id="lf-eoi_open" ${r.eoi_open ? 'checked' : ''}><span>Taking EOIs (only while published)</span></label>
          <label class="consent"><input type="checkbox" id="lf-is_sample" ${r.is_sample ? 'checked' : ''}><span>This is an invented sample</span></label>
        </div>
        <p class="fine dk">A real listing needs at least one source and a checked-on date before it can be published.</p>
        <button class="btn" type="submit">${isNew ? 'Save as draft' : 'Save changes'}</button> <button class="lk" type="button" data-close>Cancel</button>
        <p class="done" role="status" hidden></p></form>`;
      const f = $('form', d), m = $('.done', f);
      $('[data-close]', f).addEventListener('click', () => { d.innerHTML = ''; });
      f.addEventListener('submit', async e => {
        e.preventDefault();
        const row = {};
        LF.forEach(([k, , ty]) => { const x = $('#lf-' + k, f).value.trim(); row[k] = ty === 'lines' ? x.split('\n').map(s => s.trim()).filter(Boolean) : (x || null); });
        ['accepts_enquiries', 'eoi_open', 'is_sample'].forEach(k => { row[k] = $('#lf-' + k, f).checked; });
        const miss = LF.find(([k, , , req]) => req && !row[k]);
        m.hidden = false;
        if (miss) { m.textContent = `Please fill in: ${miss[1]}.`; return; }
        let res;
        if (isNew) {
          row.id = row.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'listing';
          if (rows.some(x => x.id === row.id)) row.id += '-' + Math.random().toString(36).slice(2, 6);
          row.listing_state = 'draft';
          res = await sb.from('projects').insert(row);
        } else res = await sb.from('projects').update(row).eq('id', r.id);
        if (res.error) { m.textContent = nice(res.error); return; }
        cList(box);
      });
      d.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const proposer = r => {
      const d = $('#cdetail'), keys = [['price_label', 'Price label'], ['construction_status', 'Stage'], ['possession', 'Possession'], ['availability', 'Availability'], ['checked_on', 'Checked on']];
      d.innerHTML = `<form class="cpanel" novalidate><h2 class="h-m">Propose a change to ${esc(r.name)}</h2><p class="mute">An approver or admin applies it.</p>
        <div class="lgrid">${keys.map(([k, t]) => `<label class="inp"><span>${t}</span><input id="pc-${k}" type="${k === 'checked_on' ? 'date' : 'text'}" placeholder="${esc(r[k] || '')}"></label>`).join('')}</div>
        <label class="inp"><span>Why</span><input id="pc-reason"></label>
        <button class="btn" type="submit">Send for approval</button> <p class="done" role="status" hidden></p></form>`;
      $('form', d).addEventListener('submit', async e => {
        e.preventDefault();
        const proposed = {}; keys.forEach(([k]) => { const x = $('#pc-' + k, d).value.trim(); if (x) proposed[k] = x; });
        const m = $('.done', d); m.hidden = false;
        if (!Object.keys(proposed).length) { m.textContent = 'Change at least one field.'; return; }
        const { error } = await sb.from('project_changes').insert({ project_id: r.id, proposed, reason: $('#pc-reason', d).value.trim() || null });
        m.textContent = error ? nice(error) : 'Sent for approval.';
      });
    };
    $('[data-new]', box).addEventListener('click', () => editor(null));
    $$('[data-edit]', box).forEach(b => b.addEventListener('click', () => editor(rows.find(r => r.id === b.dataset.edit))));
    $$('[data-media]', box).forEach(b => b.addEventListener('click', () => cMedia($('#cdetail'), rows.find(r => r.id === b.dataset.media))));
    $$('[data-prop]', box).forEach(b => b.addEventListener('click', () => proposer(rows.find(r => r.id === b.dataset.prop))));
    $$('[data-st]', box).forEach(b => b.addEventListener('click', async () => {
      let reason = null;
      if (b.dataset.st === 'delisted') {
        reason = prompt('Why is this listing coming down? The reason is kept with the listing.');
        if (reason === null) return;
        if (!reason.trim()) { msg.hidden = false; msg.textContent = 'A reason is needed to delist.'; return; }
      }
      if (await rpc('set_listing_state', { project: b.dataset.id, new_state: b.dataset.st, reason }, msg)) cList(box);
    }));
    $$('[data-rv]', box).forEach(b => b.addEventListener('click', async () => { if (await rpc('review_project_change', { change: b.dataset.id, approve: b.dataset.rv === '1' }, msg)) cList(box); }));
    if (editId) editor(rows.find(r => r.id === editId));
  }

  /* ---------- Photos and one brochure for a listing ----------
     Photos are made smaller in the browser before they upload, so pages stay quick on a phone:
     a 1600 px copy for the gallery and a 640 px copy for cards. The first photo is the cover. */
  const IMG = 'listing-images', PDF = 'listing-brochures';
  const decode = file => (window.createImageBitmap ? createImageBitmap(file, { imageOrientation: 'from-image' }) : Promise.reject())
    .catch(() => new Promise((ok, no) => { const i = new Image(), u = URL.createObjectURL(file); i.onload = () => ok(i); i.onerror = () => no(new Error('unreadable')); i.src = u; }));
  const encode = (img, max) => {
    const w0 = img.width || img.naturalWidth, h0 = img.height || img.naturalHeight, k = Math.min(1, max / Math.max(w0, h0));
    const c = document.createElement('canvas'); c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const as = (t, q) => new Promise(ok => c.toBlob(ok, t, q));
    return as('image/webp', 0.8).then(b => b && b.type === 'image/webp' ? b : as('image/jpeg', 0.84)).then(b => ({ blob: b, w: c.width, h: c.height }));
  };
  const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const cleanName = n => String(n || 'Brochure.pdf').replace(/[\u0000-\u001f<>]/g, '').slice(0, 200);
  // Show the change on this page's public listing straight away, as a reload would
  const syncSite = (pid, items) => {
    const U = window.BLUI, l = U && U.byId(pid);
    if (l) { l.media = items; U.withMedia(l); U.redraw(); }
  };

  async function cMedia(d, r) {
    const pid = r.id, url = (b, p) => window.BLUI.fileUrl(b, p);
    const { data, error } = await sb.from('listing_media').select('*').eq('project_id', pid).order('position');
    if (error) { d.innerHTML = `<div class="cpanel"><p>${esc(nice(error))}</p></div>`; return; }
    const items = data || [], photos = items.filter(x => x.kind === 'photo').sort((a, b) => a.position - b.position), bro = items.find(x => x.kind === 'brochure');
    syncSite(pid, items);
    d.innerHTML = `<section class="cpanel media" aria-labelledby="mh"><div class="crow"><h2 class="h-m" id="mh">Photos and brochure: ${esc(r.name)}</h2><button class="lk" type="button" data-close>Close</button></div>
      <p class="mute">The first photo is the cover on cards and at the top of the page. Photos are made smaller before they upload, so they open quickly on a phone. Up to 40 photos.${r.listing_state === 'published' ? ' This listing is published, so changes show on the site straight away.' : ''}</p>
      <div class="mup"><label class="btn mfile"><input type="file" id="mphotos" accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,image/*" multiple><span>Add photos</span></label><span class="mute">JPEG, PNG, WebP or HEIC from a phone.</span></div>
      ${photos.length ? `<ol class="mlist">${photos.map((p, i) => `<li data-id="${p.id}">
        <div class="mth"><img src="${esc(url(IMG, p.thumb_path || p.path))}" alt="" loading="lazy">${i ? '' : '<span class="mcov">Cover</span>'}</div>
        <div class="mbody"><label class="inp"><span>Caption, also read out to people who cannot see the photo</span><input data-cap value="${esc(p.caption || '')}" maxlength="160" placeholder="For example: Living room facing the park"></label>
        <div class="macts">${i ? `<button class="lk" type="button" data-mv="-1">Move earlier</button>` : ''}${i < photos.length - 1 ? `<button class="lk" type="button" data-mv="1">Move later</button>` : ''}${i ? `<button class="lk" type="button" data-cover>Make cover</button>` : ''}<button class="lk danger" type="button" data-rm>Remove</button></div></div></li>`).join('')}</ol>`
        : '<p class="mempty">No photos yet. Until there are, the page shows a drawing.</p>'}
      <div class="mbro"><h3 class="h-s">Brochure</h3>
        ${bro ? `<p><a class="lk" href="${esc(url(PDF, bro.path))}" target="_blank" rel="noopener">${esc(bro.file_name || 'Brochure.pdf')}</a> <span class="mute">${bro.bytes ? window.BLUI.mb(bro.bytes) : ''}</span></p>` : '<p class="mute">No brochure yet.</p>'}
        <p class="mute">One PDF, up to 20 MB. Anyone can download it from the listing page while the listing is published.</p>
        <div class="macts"><label class="btn ghost mfile"><input type="file" id="mpdf" accept="application/pdf,.pdf"><span>${bro ? 'Replace brochure' : 'Add brochure'}</span></label>${bro ? '<button class="lk danger" type="button" data-rmb>Remove brochure</button>' : ''}</div></div>
      <p class="done" role="status" aria-live="polite" hidden></p></section>`;
    const m = $('.done', d), say = t => { m.hidden = false; m.textContent = t; };
    const again = t => cMedia(d, r).then(() => t && say(t));
    $('[data-close]', d).addEventListener('click', () => { d.innerHTML = ''; });

    $('#mphotos', d).addEventListener('change', async e => {
      const files = [...e.target.files].slice(0, 40 - photos.length);
      if (!files.length) { say('This listing already has 40 photos.'); return; }
      let pos = photos.length ? photos[photos.length - 1].position + 1 : 0, done = 0, bad = 0;
      for (const f of files) {
        say(`Preparing and uploading photo ${done + bad + 1} of ${files.length}…`);
        try {
          const img = await decode(f), big = await encode(img, 1600), small = await encode(img, 640);
          if (img.close) img.close();
          const ext = big.blob.type === 'image/webp' ? 'webp' : 'jpg', base = `${pid}/${newId()}`;
          const up = (path, x) => sb.storage.from(IMG).upload(path, x.blob, { contentType: x.blob.type, cacheControl: '31536000', upsert: false });
          const a = await up(`${base}.${ext}`, big); if (a.error) throw a.error;
          const b = await up(`${base}-s.${ext}`, small); if (b.error) throw b.error;
          const ins = await sb.from('listing_media').insert({ project_id: pid, kind: 'photo', path: `${base}.${ext}`, thumb_path: `${base}-s.${ext}`, bytes: big.blob.size, width: big.w, height: big.h, position: pos++ });
          if (ins.error) { await sb.storage.from(IMG).remove([`${base}.${ext}`, `${base}-s.${ext}`]); throw ins.error; }
          done++;
        } catch (err) { bad++; say(err && err.message === 'unreadable' ? `${f.name} could not be read as a photo.` : nice(err)); }
      }
      again(`${done} ${done === 1 ? 'photo' : 'photos'} added.${bad ? ` ${bad} could not be added.` : ''}`);
    });

    $$('.mlist li', d).forEach((li, i) => {
      const p = photos[i];
      $('[data-cap]', li).addEventListener('change', async e => {
        const { error: er } = await sb.from('listing_media').update({ caption: e.target.value.trim() || null }).eq('id', p.id);
        say(er ? nice(er) : 'Caption saved.'); if (!er) { p.caption = e.target.value.trim() || null; syncSite(pid, items); }
      });
      const order = ids => rpc('reorder_listing_photos', { project: pid, ids }, m);
      li.addEventListener('click', async e => {
        const b = e.target.closest('button'); if (!b) return;
        const ids = photos.map(x => x.id);
        if (b.dataset.mv) { const j = i + +b.dataset.mv; [ids[i], ids[j]] = [ids[j], ids[i]]; if (await order(ids)) again('Order saved.'); }
        else if ('cover' in b.dataset) { ids.splice(i, 1); ids.unshift(p.id); if (await order(ids)) again('Cover changed.'); }
        else if ('rm' in b.dataset) {
          if (!confirm('Remove this photo from the listing?')) return;
          const { error: er } = await sb.from('listing_media').delete().eq('id', p.id);
          if (er) { say(nice(er)); return; }
          await sb.storage.from(IMG).remove([p.path, p.thumb_path].filter(Boolean));
          again('Photo removed.');
        }
      });
    });

    $('#mpdf', d).addEventListener('change', async e => {
      const f = e.target.files[0]; if (!f) return;
      if (!/pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name)) { say('The brochure has to be a PDF.'); return; }
      if (f.size > 20971520) { say('That brochure is over 20 MB. Please make it smaller first.'); return; }
      say('Uploading the brochure…');
      const path = `${pid}/${newId()}.pdf`, row = { path, file_name: cleanName(f.name), bytes: f.size };
      const up = await sb.storage.from(PDF).upload(path, f, { contentType: 'application/pdf', cacheControl: '3600', upsert: false });
      if (up.error) { say(nice(up.error)); return; }
      const res = bro ? await sb.from('listing_media').update(row).eq('id', bro.id) : await sb.from('listing_media').insert({ project_id: pid, kind: 'brochure', ...row });
      if (res.error) { await sb.storage.from(PDF).remove([path]); say(nice(res.error)); return; }
      if (bro) await sb.storage.from(PDF).remove([bro.path]);
      again(bro ? 'Brochure replaced.' : 'Brochure added.');
    });
    const rmb = $('[data-rmb]', d);
    if (rmb) rmb.addEventListener('click', async () => {
      if (!confirm('Remove the brochure from this listing?')) return;
      const { error: er } = await sb.from('listing_media').delete().eq('id', bro.id);
      if (er) { say(nice(er)); return; }
      await sb.storage.from(PDF).remove([bro.path]);
      again('Brochure removed.');
    });
    d.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function cCrm(box) {
    const [st, ob] = await Promise.all([
      sb.from('settings').select('value').eq('key', 'crm_delivery').maybeSingle(),
      sb.from('outbox').select('id, state, payload, attempts, last_error, created_at, delivered_at').order('id', { ascending: false }).limit(100),
    ]);
    const mode = st.data ? st.data.value : 'held';
    box.innerHTML = `<div class="cpanel"><h2 class="h-s">Sending to the CRM is ${mode === 'on' ? '<b>on</b>' : '<b>held</b>'}.</h2>
      <p class="mute">${mode === 'on' ? 'New leads go to the CRM automatically.' : 'Leads wait here. Nothing is sent to the CRM until you turn sending on.'}</p>
      <button class="btn" data-mode="${mode === 'on' ? 'held' : 'on'}">${mode === 'on' ? 'Hold sending' : 'Turn sending on'}</button>
      <p class="done" role="status" hidden></p></div>
      <div class="ctable-wrap"><table class="ct"><thead><tr><th>#</th><th>State</th><th>Lead</th><th>Kind</th><th>Tries</th><th>Last error</th><th>Created</th><th></th></tr></thead><tbody>
      ${(ob.data || []).map(o => `<tr>${cell(o.id)}${cell('<span class="tag ' + o.state + '">' + esc(o.state) + '</span>')}${cell(esc(o.payload.lead_name || ''))}${cell(esc(o.payload.property_interest || ''))}${cell(o.attempts)}${cell(esc(o.last_error || ''))}${cell(whenT(o.created_at))}<td>${['failed', 'uncertain', 'duplicate', 'held'].includes(o.state) ? `<button class="lk" data-retry="${o.id}">Send now</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="mute">The queue is empty.</td></tr>'}
      </tbody></table></div>`;
    const msg = $('.done', box);
    $('[data-mode]', box).addEventListener('click', async e => {
      const m = e.currentTarget.dataset.mode;
      if (m === 'on' && !confirm('Turn sending on? Held and new leads will go to the Brickloop CRM.')) return;
      if (await rpc('set_crm_delivery', { mode: m }, msg)) cCrm(box);
    });
    $$('[data-retry]', box).forEach(b => b.addEventListener('click', async () => {
      if (!confirm('Send this lead to the CRM now?')) return;
      if (await rpc('retry_delivery', { item: +b.dataset.retry }, msg)) cCrm(box);
    }));
  }

  async function cPeople(box) {
    const [pf, rl] = await Promise.all([sb.from('profiles').select('id, full_name, phone, created_at').order('created_at', { ascending: false }).limit(500), sb.from('user_roles').select('user_id, role')]);
    const byU = {};
    (rl.data || []).forEach(r => { (byU[r.user_id] = byU[r.user_id] || []).push(r.role); });
    const ROLES = ['partner', 'advisor', 'listings_editor', 'approver', 'admin'];
    const label = r => ({ member: 'Member', partner: 'Partner', advisor: 'Advisor', listings_editor: 'Listings editor', approver: 'Approver', admin: 'Admin' })[r] || r;
    box.innerHTML = `<p class="mute">People appear here after they sign in once. Admins can do everything, including listing and delisting.</p>
      <div class="ctable-wrap"><table class="ct"><thead><tr><th>Person</th><th>Roles</th><th>Add a role</th></tr></thead><tbody>
      ${(pf.data || []).map(p => `<tr><td><b>${esc(p.full_name || 'No name yet')}</b><br><span class="mute">${esc(p.phone || '')} · joined ${when(p.created_at)}</span></td>
        <td class="roles">${(byU[p.id] || []).map(r => r === 'member' ? `<span class="label">${label(r)}</span>` : `<button class="chip" data-rev="${r}" data-u="${p.id}" aria-label="Remove ${label(r)} from ${esc(p.full_name || 'this person')}">${label(r)} <i aria-hidden="true">×</i></button>`).join(' ')}</td>
        <td><label class="sr" for="g-${p.id}">Role to add</label><select id="g-${p.id}" class="mini"><option value="">Choose</option>${ROLES.filter(r => !(byU[p.id] || []).includes(r)).map(r => `<option value="${r}">${label(r)}</option>`).join('')}</select> <button class="lk" data-grant="${p.id}">Add</button></td></tr>`).join('')}
      </tbody></table></div><p class="done" role="status" hidden></p>`;
    const msg = $('.done', box);
    $$('[data-grant]', box).forEach(b => b.addEventListener('click', async () => { const r = $('#g-' + b.dataset.grant).value; if (r && await rpc('grant_role', { target: b.dataset.grant, r }, msg)) cPeople(box); }));
    $$('[data-rev]', box).forEach(b => b.addEventListener('click', async () => { if (confirm(`Remove the ${label(b.dataset.rev)} role?`) && await rpc('revoke_role', { target: b.dataset.u, r: b.dataset.rev }, msg)) cPeople(box); }));
  }

  async function cAudit(box) {
    const { data, error } = await sb.from('audit_log').select('at, actor, action, table_name, row_id, after').order('at', { ascending: false }).limit(150);
    if (error) { box.innerHTML = `<p>${esc(nice(error))}</p>`; return; }
    box.innerHTML = `<p class="mute">The latest 150 changes. Request answers are never copied here.</p><div class="ctable-wrap"><table class="ct"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Record</th><th>Detail</th></tr></thead><tbody>
      ${data.map(a => `<tr>${cell(whenT(a.at))}${cell(esc((a.actor || 'system').slice(0, 8)))}${cell(esc(a.action + ' ' + a.table_name))}${cell(esc(a.row_id || ''))}${cell('<span class="mute">' + esc(JSON.stringify(a.after || {}).slice(0, 140)) + '</span>')}</tr>`).join('')}
      </tbody></table></div>`;
  }

  /* ================= Today: what needs the team next, by role ================= */
  async function cToday(box) {
    const canEnq = has('advisor'), canList = has('listings_editor') || has('approver'), admin = has('admin');
    const [inb, pj, ch, ob] = await Promise.all([
      canEnq ? sb.from('advisor_inbox').select('*').order('created_at').limit(500) : Promise.resolve({ data: [] }),
      canList ? sb.from('projects').select('id, name, listing_state') : Promise.resolve({ data: [] }),
      has('approver') ? sb.from('project_changes').select('id').eq('state', 'submitted') : Promise.resolve({ data: [] }),
      admin ? sb.from('outbox').select('id, state').limit(500) : Promise.resolve({ data: [] }),
    ]);
    const rows = inb.data || [], open = ['received', 'needs_info', 'registered'];
    const tile = (n, t, href) => `<a class="ttile" href="${href}"><b>${n}</b><span>${esc(t)}</span></a>`;
    const count = (list, f) => list.filter(f).length;
    const next = rows.filter(r => open.includes(r.status)).slice(0, 6);
    let h = '';
    if (canEnq) h += `<h2 class="h-s">Enquiries${admin ? '' : ' assigned to you'}</h2><div class="ttiles">
        ${admin ? tile(count(rows, r => !r.assigned_advisor && !['closed', 'withdrawn'].includes(r.status)), 'Not assigned yet', '#/console/enquiries') : ''}
        ${tile(count(rows, r => r.status === 'received'), 'New, not yet reviewed', '#/console/enquiries')}
        ${tile(count(rows, r => r.status === 'needs_info'), 'Waiting on the client', '#/console/enquiries')}
        ${tile(count(rows, r => r.status === 'registered'), 'EOIs to send to the developer', '#/console/enquiries')}</div>
      <h3 class="h-s">Next up</h3>
      ${next.length ? `<ul class="reqs">${next.map(r => `<li class="req"><div class="rh"><a class="lk" href="#/console/enquiries/${esc(r.id)}">${esc(r.ref)}</a><span class="tag ${r.status}">${esc(STATUS[r.status] || r.status)}</span></div><p class="mute">${esc(r.item === 'eoi' ? 'EOI: ' + (r.project_name || '') : KIND_NAME(r.kind))} · ${esc(r.full_name || '')} · ${when(r.created_at)}</p></li>`).join('')}</ul>` : '<p class="mute">Nothing waiting.</p>'}`;
    if (canList) {
      const L2 = pj.data || [];
      h += `<h2 class="h-s">Listings</h2><div class="ttiles">
        ${tile(count(L2, r => r.listing_state === 'published'), 'Published', '#/console/listings')}
        ${tile(count(L2, r => ['draft', 'in_review'].includes(r.listing_state)), 'Drafts and in review', '#/console/listings')}
        ${tile(count(L2, r => r.listing_state === 'delisted'), 'Delisted', '#/console/listings')}
        ${has('approver') ? tile((ch.data || []).length, 'Changes to approve', '#/console/listings') : ''}</div>`;
    }
    if (admin) {
      const O = ob.data || [];
      h += `<h2 class="h-s">CRM queue</h2><div class="ttiles">
        ${tile(count(O, o => o.state === 'held'), 'Leads held', '#/console/crm')}
        ${tile(count(O, o => ['failed', 'uncertain', 'duplicate'].includes(o.state)), 'Need a retry', '#/console/crm')}</div>`;
    }
    box.innerHTML = h || '<p class="mute">Nothing to show for your role yet.</p>';
  }

  /* ================= For you: one screen per persona group ================= */
  async function forYou(v, g) {
    if (!ready) { v.innerHTML = `<section class="sec"><div class="wrap"><p class="mute" role="status">Loading…</p></div></section>`; return 'For you'; }
    const G = GROUPS[g], mine = getView();
    if (!G) {
      v.innerHTML = hero('For you', 'Tell us <em>who you are.</em>', 'Pick the one closest to you. Your screen shows only what you need.') + `
      <section class="sec"><div class="wrap"><div class="wgrid">
        ${Object.entries(GROUPS).map(([k, x], i) => `<a class="tool rv${i ? ' d' + Math.min(i, 3) : ''}" href="#/for/${k}" data-group="${k}"><h3>${esc(x.t)}</h3><p>${esc(x.who)}</p><span class="lk">${k === mine ? 'Your screen' : 'Open'}</span></a>`).join('')}
      </div>${draft('Group names and descriptions for Brickloop to review before launch.')}</div></section>`;
      return 'For you';
    }
    if (G.team) {
      if (session && isStaff()) { location.hash = '#/console/today'; return 'Team console'; }
      v.innerHTML = hero('Brickloop team', 'For the <em>Brickloop team.</em>', session ? 'Your account does not have a team role yet. An admin can add one.' : 'Sign in with your work email to see what needs you today.') +
        `<section class="sec"><div class="wrap center"><a class="lk" href="#/account">${session ? 'Your account' : 'Sign in'}</a></div></section>`;
      return 'Brickloop team';
    }
    let mineH = `<p class="mute"><a class="lk" href="#/account">Sign in</a> to see your requests here.</p>`;
    if (session) {
      const kinds = [...G.kinds, ...(G.also || [])];
      const [br, eo, sh, ev] = await Promise.all([
        sb.from('briefs').select('id, ref, kind, project_id, status, created_at').eq('user_id', uid()).order('created_at', { ascending: false }),
        G.homes ? sb.from('eois').select('id, ref, project_id, status, created_at').eq('user_id', uid()).order('created_at', { ascending: false }) : Promise.resolve({ data: [] }),
        G.homes ? sb.from('shortlist_items').select('project_id, created_at').order('created_at', { ascending: false }) : Promise.resolve({ data: [] }),
        sb.from('enquiry_events').select('brief_id, eoi_id, kind, detail, at').order('at'),
      ]);
      if (!v.isConnected || location.hash !== '#/for/' + g) return G.t;
      const evs = (ev.data || []).filter(x => x.kind !== 'assignment');
      const last = (k, id) => { const e = evs.filter(x => x[k] === id).pop(); if (!e) return ''; const d = e.detail || ''; return e.kind === 'status' ? (STATUS[d.split(':')[0]] || d) + (d.includes(':') ? ':' + d.split(':').slice(1).join(':') : '') : d; };
      const row = (x, k, title) => `<li class="req"><div class="rh"><b>${esc(title)}</b><span class="tag ${x.status}">${esc(STATUS[x.status] || x.status)}</span></div>
        <p class="mute">${esc(x.ref)} · Sent ${when(x.created_at)}${last(k, x.id) ? ' · Latest: ' + esc(last(k, x.id)) : ''}</p></li>`;
      const reqs = (br.data || []).filter(b => kinds.includes(b.kind)), eois = eo.data || [];
      const savedL = (sh.data || []).map(s => byId(s.project_id)).filter(Boolean);
      mineH = `${reqs.length || eois.length ? `<ul class="reqs">${reqs.map(b => row(b, 'brief_id', KIND_NAME(b.kind))).join('')}${eois.map(x => row(x, 'eoi_id', 'EOI: ' + ((byId(x.project_id) || {}).name || x.project_id))).join('')}</ul>` : '<p class="mute">Nothing sent yet. Start with one of the requests above.</p>'}
        ${G.homes ? `<h2 class="h-m">Saved homes</h2>${savedL.length ? `<ul class="savedl">${savedL.map(l => `<li><a href="#home/${esc(l.id)}">${esc(l.name)}</a><span class="mute">${esc(l.loc)} · ${esc(l.price)}</span><button class="lk" data-save="${esc(l.id)}" aria-pressed="true">Remove</button></li>`).join('')}</ul>
          ${savedL.length > 1 ? `<p><a class="lk" href="#/compare/${savedL.slice(0, 3).map(l => l.id).join(',')}">Compare ${Math.min(3, savedL.length)} saved homes</a></p>` : ''}` : '<p class="mute">Save a home from its page and it shows here.</p>'}` : ''}
        <p><a class="lk" href="#/account">Everything in your account</a></p>`;
    }
    v.innerHTML = hero(esc(G.t), G.h[0], esc(G.h[1])) + `
    <section class="sec"><div class="wrap">
      <p class="viewbar">${mine === g ? 'This is your screen.' : `<button class="lk" data-myview="${g}">Make this my screen</button>`} <a class="lk" href="#/for">Not you? Pick again</a></p>
      <h2 class="h-m wg">Start here</h2>
      <div class="wgrid">
        ${G.kinds.map((id, i) => `<a class="tool rv${i ? ' d' + Math.min(i, 3) : ''}" href="#/brief/${id}"><h3>${esc(KINDS[id].t)}</h3><p>${esc(KINDS[id].d)}</p><span class="lk">Start</span></a>`).join('')}
        ${G.homes ? `<a class="tool rv d2" href="#/homes"><h3>Browse homes</h3><p>Filter, save the ones you like, and compare up to three.</p><span class="lk">See homes</span></a>` : ''}
      </div>
      ${G.note ? `<p class="lede gnote">${esc(G.note)}</p>` : ''}
      <h2 class="h-m wg">Yours</h2>
      ${mineH}
      <h2 class="h-m wg">Useful for you</h2>
      <p class="glinks">${G.links.map(([h, t]) => `<a class="lk" href="${h}">${esc(t)}</a>`).join('')}</p>
      ${draft('Screen wording for Brickloop to review before launch.')}
    </div></section>`;
    $('[data-myview]', v) && $('[data-myview]', v).addEventListener('click', () => { setView(g); window.BLRoute(); });
    return G.t;
  }
  window.BLAcct = { setView, getView, reload: async () => { session = (await sb.auth.getSession()).data.session; await loadRoles(); saved = null; navLink(); ready = true; } };

  /* ================= Wiring ================= */
  P.add('account', account);
  P.add('work-with-us', work);
  P.add('brief', brief);
  P.add('console', consoleP);
  P.add('for', forYou);
  if (onOurPage()) window.BLRoute(); // replaces the not-found page drawn before these pages existed

  document.addEventListener('click', async e => {
    const s = e.target.closest('[data-save]'); if (s) { e.preventDefault(); await toggleSave(s); if (location.hash === '#/account' || location.hash.startsWith('#/for/')) window.BLRoute(); return; }
    if (e.target.closest('[data-signout]')) { await sb.auth.signOut(); session = null; roles = []; saved = null; navLink(); location.hash = '#top'; return; }
    const w = e.target.closest('[data-wd]');
    if (w) {
      if (w.dataset.confirm !== '1') { w.dataset.confirm = '1'; w.textContent = 'Confirm withdrawal'; return; }
      w.disabled = true;
      const { error } = await sb.rpc(w.dataset.wd === 'eoi' ? 'withdraw_eoi' : 'withdraw_brief', w.dataset.wd === 'eoi' ? { eoi: w.dataset.id } : { brief: w.dataset.id });
      if (error) { w.disabled = false; w.textContent = nice(error); return; }
      window.BLRoute();
    }
  });

  // Add Sign in to the main menu, and Work with us to the footer
  const nav = $('#mainnav');
  if (nav && !$('#acctLink')) nav.insertAdjacentHTML('beforeend', '<a href="#/for">For you</a><a id="acctLink" class="acct" href="#/account">Sign in</a>');
  const fcol = $$('footer .cols ul')[2];
  if (fcol) fcol.insertAdjacentHTML('beforeend', '<li><a href="#/work-with-us">Work with us</a></li>');

  // A property page drawn before this file loaded gets its Save button and interest form now.
  const pm = /^#home\/([a-z0-9-]+)$/.exec(location.hash), pv = $('#prop-view'), pl = pm && byId(pm[1]);
  if (pl && pv && !pv.hidden && !$('[data-save]', pv) && !$('#p-eoi', pv)) window.BLHooks.prop(pl, pv);

  sb.auth.onAuthStateChange((ev, s) => {
    const changed = (s && s.user.id) !== uid();
    session = s;
    if (!changed) return;
    setTimeout(async () => {
      await loadRoles(); saved = null; navLink();
      // A request form keeps its own state through sign-in, so it is not redrawn.
      if (onOurPage() && !location.hash.startsWith('#/brief')) window.BLRoute();
      const sv = $('[data-save]'); if (sv) drawSave(sv.dataset.save);
    }, 0);
  });
  (async () => {
    // Back from the emailed link: sign in with the session it carried.
    if (tokens && tokens.access_token && tokens.refresh_token) {
      const { error } = await sb.auth.setSession(tokens);
      if (error) linkErr = 'invalid';
    }
    const { data } = await sb.auth.getSession();
    session = data.session; await loadRoles(); navLink(); ready = true;
    // The page before this file loaded was drawn from the link's address, so draw the right one now.
    if (linkIn || linkErr || onOurPage()) window.BLRoute();
  })();
})();
