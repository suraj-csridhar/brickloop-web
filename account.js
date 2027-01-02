/* Brickloop accounts: email sign-in, saved homes, requests for each kind of client and partner,
   EOIs, contact preferences, and the team console. Talks to the database with the publishable key
   only; row-level security in the database decides what each person may read or change. */
(() => {
  const C = window.BL_CONFIG, U = window.BLUI, P = window.BLPages;
  if (!C || !U || !P || !window.supabase) return; // the rest of the site works without accounts
  const { $, $$, esc, byId, L, observe, single } = U;
  const { hero, draft, sel } = P.parts;
  // A fragment-free return keeps the app router separate from Supabase's session fragment.
  const callback = location.origin + location.pathname.replace(/index\.html$/, '');
  const CODE = !!C.signInCode;
  const back = new URLSearchParams(location.hash.slice(1));
  const linkIn = back.has('access_token') || back.has('refresh_token');
  let linkErr = !linkIn && (back.get('error_code') || back.get('error')) ? (back.get('error_code') || back.get('error')) : '';
  const NEXT = 'bl-next';
  const remember = () => { try { localStorage.setItem(NEXT, location.hash.slice(1) || '/account'); } catch (e) { /* fine without it */ } };
  const recall = () => { try { const n = localStorage.getItem(NEXT); localStorage.removeItem(NEXT); return n; } catch (e) { return null; } };
  // Take the session out of the address at once, so it stays out of this page's history and links,
  // and put back the page the person asked from (on another device, their account).
  const tokens = linkIn ? { access_token: back.get('access_token'), refresh_token: back.get('refresh_token') } : null;
  if (linkIn || linkErr) {
    const next = recall();
    const safe = /^\/(console|account|brief|opinion|work-with-us)(\/[a-z0-9_-]+)*$/i.test(next || '') || /^home\/[a-z0-9-]+$/.test(next || '');
    const target = back.get('type') === 'recovery' ? '/account/password' : safe ? next : '/account';
    history.replaceState(null, '', location.pathname + '#' + (linkIn ? target : '/account'));
  }
  const sb = window.supabase.createClient(C.url, C.key, {
    auth: { flowType: CODE ? 'pkce' : 'implicit', persistSession: true, autoRefreshToken: true, detectSessionInUrl: CODE },
  });
  window.BLDB = sb;

  /* ================= State ================= */
  let session = null, roles = [], ready = false, active = true;
  const STAFF = ['advisor', 'listings_editor', 'admin'];
  // Mirrors private.has_role: a Super Admin holds every role and every approval (Approver is part of Super Admin),
  // and Sales and Content Manager have the same access for now (one team does both).
  const TEAM = ['advisor', 'listings_editor'];
  const has = r => roles.includes('admin') || (r !== 'approver' && roles.includes(r)) || (TEAM.includes(r) && roles.some(x => TEAM.includes(x)));
  const isStaff = () => roles.some(r => STAFF.includes(r));
  // Listing media (BL-018) and testimonials (BL-021), as in private.can_manage_media. BL-028: Sales and Content Manager are identical.
  const canMedia = () => roles.includes('admin') || roles.some(r => TEAM.includes(r));
  // BL-028: dashboard tiles link to a filtered list, e.g. #/console/listings?state=in_review
  const hashQuery = () => new URLSearchParams(location.hash.split('?')[1] || '');
  const uid = () => session && session.user.id;
  const PAGES = ['account', 'work-with-us', 'brief', 'console', 'opinion'];
  const onOurPage = () => PAGES.includes(location.hash.slice(2).split('/')[0]);

  // Roles come from the database each time they matter. A deactivated account gets no team role here,
  // and the database refuses it anyway (BL-017). Before that database change, read user_roles directly.
  let roleError = false;
  async function loadRoles() {
    roles = []; active = true; roleError = false;
    if (!session) return;
    const id = uid();
    let a;
    try { a = await sb.rpc('my_access'); } catch (e) { a = { error: e }; }
    if (id !== uid()) return; // the signed-in person changed while this was loading
    if (a && !a.error && a.data && Array.isArray(a.data.roles)) {
      active = a.data.active !== false;
      roles = active ? a.data.roles : [];
      return;
    }
    const { data, error } = await sb.from('user_roles').select('role').eq('user_id', id);
    if (id !== uid()) return;
    roleError = !!error;
    roles = (data || []).map(r => r.role);
  }
  // Sign out on this device (other devices stay signed in; a Super Admin's Deactivate ends every session).
  // If the server cannot be reached, the session stored in this browser is removed anyway.
  async function signOut() {
    let r;
    try { r = await sb.auth.signOut({ scope: 'local' }); } catch (e) { r = { error: e }; }
    if (r && r.error) { try { localStorage.removeItem('sb-' + new URL(C.url).hostname.split('.')[0] + '-auth-token'); } catch (e) { /* nothing stored */ } }
    session = null; roles = []; active = true; saved = null; PEOPLE = null; navLink();
  }
  function navLink() {
    const a = $('#acctLink'); if (!a) return;
    // Section 6: the header shows an account icon; its name is read out from the hidden label inside it.
    const t = $('.acct-t', a);
    (t || a).textContent = session ? 'Account' : 'Sign in';
    a.title = session ? 'Account' : 'Sign in';
  }

  /* ================= Words ================= */
  const nice = e => {
    const m = String((e && (e.message || e.error_description)) || e || '');
    if (/rate limit|security purposes|only request this after/i.test(m)) return 'Please wait a minute before asking for another email.';
    if (/banned|deactivated/i.test(m) && !/reactivate it first|already deactivated|not deactivated|own account/i.test(m)) return 'This account has been deactivated. Please contact a Brickloop Super Admin.';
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
    closed: 'Closed', withdrawn: 'Withdrawn', registered: 'EOI requested', sent_to_developer: 'Submitted to developer',
    receipt_confirmed: 'Developer acknowledgement received', draft: 'Draft', published: 'Published', delisted: 'Delisted',
    verified: 'Verification done', readiness_call_done: 'Launch plan agreed', launch_day: 'Launch day', not_interested: 'Closed: not interested',
  };
  // Listing states use their own words: "Being reviewed" is what a client sees on an enquiry.
  const LSTATE = { draft: 'Draft', in_review: 'Under review', published: 'Published', delisted: 'Delisted' };
  const CHANNELS = [['phone', 'Phone call'], ['whatsapp', 'WhatsApp'], ['email', 'Email']];
  const CONSENT = {
    contact_phone: 'Brickloop may call me about my requests.',
    contact_whatsapp: 'Brickloop may message me on WhatsApp about my requests.',
    contact_email: 'Brickloop may email me about my requests.',
    share_with_developer: 'Brickloop may share the details needed to submit my EOI with the developer named on the project.',
    updates: 'Brickloop may send me occasional updates on homes and neighbourhoods.',
  };
  const consentRow = (purpose, granted, wording = CONSENT[purpose]) => ({ purpose, granted, wording, wording_version: C.consentVersion });

  /* ================= Requests: one form per kind of client or partner ================= */
  const budgets = [['Under ₹1 Cr', 'Under ₹1 Cr'], ['₹1 to 2 Cr', '₹1 to 2 Cr'], ['₹2 to 4 Cr', '₹2 to 4 Cr'], ['Above ₹4 Cr', 'Above ₹4 Cr']];
  const soon = [['Within 6 months', 'Within 6 months'], ['Within a year', 'Within a year'], ['1 to 3 years', '1 to 3 years'], ['Flexible', 'Flexible']];
  const KINDS = {
    second_opinion: { g: 'Buying a home', t: 'A second opinion on a home', d: 'You have a home in mind. We look at it with you before you commit.', f: [
      { k: 'projects', t: 'Which home or homes?', type: 'textarea', req: 1, hint: 'Project names, or links to them' },
      { k: 'stage', t: 'Where are you?', type: 'select', opts: [['Just looking', 'Just looking'], ['Visited', 'Visited'], ['About to book', 'About to book'], ['Already booked', 'Already booked']] },
      { k: 'concerns', t: 'What worries you about it?', type: 'textarea' }] },
    requirements: { g: 'Buying a home', t: 'Get a shortlist', d: 'Your budget and areas are enough to start. Add more if you already know what you want.', lead: 'shortlist', f: [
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
  const INTENT_NAME = { site_visit: 'Site visit', callback: 'Call back', price: 'Price sheet', shortlist: 'Requirements', second_opinion: 'Second opinion',
    land_acquisition: 'Land Advisory', retail_leasing: 'Retail Leasing' };
  // Section 6: who is asking about a business service
  const ENQ_ROLE = { landowner: 'Landowner offering land', developer: 'Developer looking for land', occupier: 'Occupier looking for a location', owner: 'Owner offering a property' };
  // BL-024: how the console names what a request holds. Keys not listed here show as they are stored.
  const ENQ_FIELD = { intent: 'Request', message: 'Message', page: 'Sent from page', call_opt_in: 'Calls allowed', email: 'Email', purpose: 'Buying for',
    locations: 'Preferred areas', area: 'Area', property_type: 'Property type', configuration: 'Configuration', home: 'Home', budget: 'Budget',
    timeline: 'Plans to buy', unit: 'Unit', visit_day: 'Visit day', open_items: 'Open questions', localities: 'Areas', possession_by: 'Move in by', notes: 'Notes',
    service: 'Service', role: 'Role', location: 'Location', extent: 'Extent', extent_unit: 'Extent unit', structure: 'Preferred structure',
    area_sqft: 'Area (sq ft)', lease_type: 'Lease type',
    // 24 Dec review, section 10: the question-first second opinion
    concerns: 'Unsure about', concern_other: 'Something else', homes: 'Homes', no_shortlist: 'Not shortlisted yet', followup: 'Follow-up answer',
    followup_q: 'Follow-up asked', life_profile: 'Life Profile (shared by buyer)', consent_at: 'Consent given', source: 'Started from', request_id: 'Request id' };
  const SO_CONCERN = { price: 'Is the price justified?', developer: 'Can I rely on the developer?', location: 'Does the location work for me?',
    wait: 'Should I wait?', choose: 'Which shortlisted home should I choose?', other: 'Something else' };
  const SO_FOLLOW = { quote_excludes: 'What the quote leaves out', daily_journey: 'Daily journey that matters', decide_by: 'When they need to decide' };
  const soHomes = x => Array.isArray(x) ? x.map(h => h && h.project_id ? ((byId(h.project_id) || {}).name || h.project_id) + ' (listed)'
    : h ? [h.name, h.locality].filter(Boolean).join(', ') + ' (not listed)' : '').join('; ') : x;
  const SOURCE_NAME = { utm_source: 'Campaign source', utm_medium: 'Medium', utm_campaign: 'Campaign', utm_term: 'Term', utm_content: 'Ad', gclid: 'Google ad click',
    fbclid: 'Meta ad click', referrer: 'Came from', landing_page: 'First page' };
  const fieldValue = (k, x) => k === 'concerns' && Array.isArray(x) ? x.map(c => SO_CONCERN[c] || c).join('; ') : k === 'homes' ? soHomes(x)
    : k === 'followup_q' ? (SO_FOLLOW[x] || x) : k === 'purpose' ? ({ self_use: 'To live in', investment: 'As an investment' }[x] || x)
    : k === 'intent' || k === 'service' ? (INTENT_NAME[x] || x) : k === 'role' ? (ENQ_ROLE[x] || x) : typeof x === 'boolean' ? (x ? 'Yes' : 'No') : Array.isArray(x) ? x.join(', ') : x;
  const payloadRows = pl => Object.entries(pl || {}).filter(([k, x]) => k !== 'attribution' && x !== '' && x != null && !(Array.isArray(x) && !x.length))
    .map(([k, x]) => [ENQ_FIELD[k] || k.replace(/_/g, ' '), typeof x === 'object' && !Array.isArray(x) ? JSON.stringify(x) : fieldValue(k, x)]);
  const sourceRows = pl => Object.entries((pl && typeof pl.attribution === 'object' && pl.attribution) || {}).map(([k, x]) => [SOURCE_NAME[k] || k.replace(/_/g, ' '), String(x)]);
  const campaignOf = pl => { const a = (pl && pl.attribution) || {}; return [a.utm_source, a.utm_medium, a.utm_campaign].filter(Boolean).join(' / ') || (a.referrer || ''); };
  const KIND_NAME = (k, pl) => (pl && pl.intent === 'price' && /^Brochure/.test(pl.open_items || '') && 'Brochure by email') || (pl && INTENT_NAME[pl.intent] && (pl.role && ENQ_ROLE[pl.role] ? `${INTENT_NAME[pl.intent]}: ${ENQ_ROLE[pl.role]}` : INTENT_NAME[pl.intent]))
    || (KINDS[k] || {}).t || (k === 'general_enquiry' ? 'Question or call back' : k);

  /* ================= Persona groups: one screen each, with only what that group needs ================= */
  // n: the persona numbers from the Brickloop app plan. Persona 12 (research readers) needs no account: the Journal serves them.
  const GROUPS = {
    buyers: { t: 'Home buyers', who: 'Buying a home to live in: just starting, ready to decide, or planning the interiors.', n: [1, 2, 17],
      kinds: ['requirements', 'second_opinion', 'interior_advisory'], also: ['general_enquiry'], homes: true,
      h: ['Find the home that <em>earns your yes.</em>', 'Save homes and ask for a second opinion before you commit.'],
      links: [['#/homes', 'Browse homes'], ['#/yes-test', 'The Yes Test'], ['#/true-cost', 'The true cost'], ['#/journal', 'Journal']] },
    investors: { t: 'Investors', who: 'Buying for rent or growth, or several homes at once.', n: [3, 4, 11],
      kinds: ['hni_bulk', 'requirements'], homes: true,
      h: ['Invest with <em>the full picture.</em>', 'Tell us the capital and the mix. We come back with homes and the facts behind them.'],
      note: 'Rental yield and price-growth tools come once we have real rent and price data. We will not show invented numbers.',
      links: [['#/homes', 'Browse homes'], ['#/zones', 'Zones'], ['#/true-cost', 'The true cost']] },
    land: { t: 'Land and development', who: 'Landowners, developers and land investors.', n: [5, 6, 7],
      kinds: ['landowner', 'developer_mandate'],
      h: ['Land, handled <em>in confidence.</em>', 'Whether you own land or want to build on it, one brief starts the conversation.'],
      note: 'Land briefs are confidential. Nothing is shared with a buyer, developer or owner until you approve it.',
      links: [['#/how-we-assess', 'How we assess'], ['#/contact', 'Speak to an advisor']] },
    commercial: { t: 'Commercial space', who: 'Owners of shops, showrooms and offices, and businesses looking for space.', n: [9, 10],
      kinds: ['commercial_owner', 'tenant_requirement'],
      h: ['The right space, <em>the right frontage.</em>', 'List a space you own, or tell us the space your business needs.'],
      links: [['#/zones', 'Zones'], ['#/contact', 'Speak to an advisor']] },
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

  // The gate is also used inside enquiry forms. Never submit credentials to those forms.
  function gate(box, intro) {
    return new Promise(resolve => {
      if (session) return resolve(session);
      box.hidden = false;
      const embedded = !!box.closest('form');
      const tag = embedded ? 'div' : 'form';
      const staff = location.hash.startsWith('#/console');
      box.innerHTML = `<${tag} class="gate authgate" novalidate>
        <p class="gl">${intro}</p>
        <div data-login>
          <label class="inp"><span>Email</span><input type="email" autocomplete="username" required data-g-email></label>
          <label class="inp"><span>Password</span><input type="password" autocomplete="current-password" data-g-pass></label>
          <button class="btn" type="${embedded?'button':'submit'}" data-g-login>Sign in</button>
          <button class="lk" type="button" data-g-reset>Set or reset password by email</button>
          <button class="lk" type="button" data-g-send>${CODE?'Email me a code':'Email me a sign-in link'}</button>
        </div>
        <div data-sent hidden>
          <label class="inp" hidden><span>Code from the email</span><input inputmode="numeric" autocomplete="one-time-code" maxlength="10" data-g-code></label>
          <button class="btn" hidden type="button" data-g-verify>Verify code</button>
          <button class="lk" type="button" data-g-back>Back to sign in</button>
        </div>
        <p class="gmsg" role="status" aria-live="polite"></p></${tag}>`;
      const root = box.firstElementChild;
      const el = k => root.querySelector('[data-g-'+k+']');
      const email = el('email'), password = el('pass'), code = el('code');
      const msg = t => { root.querySelector('.gmsg').textContent = t; };
      let busy=false, finished=false;
      const finish = async s => {
        if (!s || finished || !root.isConnected) return;
        finished=true;
        password.value=code.value='';
        subscription.unsubscribe();
        session=s;
        await loadRoles(); navLink();
        if (root.isConnected) { box.innerHTML=''; box.hidden=true; }
        resolve(s);
      };
      const {data:{subscription}} = sb.auth.onAuthStateChange((event,s) => {
        if (event==='SIGNED_IN' && s) setTimeout(() => {
          if (!root.isConnected) subscription.unsubscribe();
          else finish(s);
        },0);
      });
      async function run(action) {
        if (busy || finished) return;
        const addr=email.value.trim();
        if (!addr || !email.checkValidity()) { msg('Enter a valid email address.'); email.focus(); return; }
        if (action==='login' && !password.value) { msg('Enter your password or use an email link.'); password.focus(); return; }
        if (action==='verify' && !/^\d{6,10}$/.test(code.value.trim())) { msg('Enter the code from your email.'); return; }
        busy=true;
        const lock = flag => root.querySelectorAll('input,button').forEach(n=>n.disabled=flag);
        lock(true);
        msg(action==='login'||action==='verify'?'Signing in…':'Sending…');
        try {
          let result;
          if (action==='login') result=await sb.auth.signInWithPassword({email:addr,password:password.value});
          else if (action==='verify') result=await sb.auth.verifyOtp({email:addr,token:code.value.trim(),type:'email'});
          else {
            password.value='';
            remember();
            result=action==='reset'
              ? await sb.auth.resetPasswordForEmail(addr,{redirectTo:callback})
              : await sb.auth.signInWithOtp({email:addr,options:{shouldCreateUser:!staff,emailRedirectTo:callback}});
          }
          if (result.error) {
            if (action==='login') password.value='';
            msg(result.error.code==='invalid_credentials' || /invalid login credentials/i.test(result.error.message)
              ? 'Email or password incorrect. If you previously used a link, set your password first.' : nice(result.error));
            return;
          }
          if (action==='login'||action==='verify') {
            if (!result.data?.session) { msg('Sign-in was not completed. Please try again.'); return; }
            recall();
            await finish(result.data.session);
            return;
          }
          el('login').closest('[data-login]').hidden=true;
          root.querySelector('[data-sent]').hidden=false;
          const useCode=CODE && action==='send';
          code.closest('label').hidden=el('verify').hidden=!useCode;
          msg(action==='reset'?'If this account exists, check your inbox for a link to set your password.':useCode?'Enter the code from your email.':'Open the new sign-in link in your email. Check spam if it does not arrive.');
        } catch { msg('Could not complete sign-in. Check your connection and retry.'); }
        finally { busy=false; lock(false); }
      }
      if (!embedded) root.onsubmit=e=>{ e.preventDefault(); run('login'); };
      else el('login').onclick=()=>run('login');
      root.onkeydown=e=>{
        if (e.key==='Enter' && e.target.tagName==='INPUT') { e.preventDefault(); run(e.target===code?'verify':'login'); }
      };
      for (const k of ['reset','send','verify']) el(k).onclick=()=>run(k);
      el('back').onclick=()=>{
        root.querySelector('[data-login]').hidden=false;
        root.querySelector('[data-sent]').hidden=true;
        code.value=''; msg(''); email.focus();
      };
      if (linkErr) { msg('This email link is invalid or expired. Request a new link.'); linkErr=''; }
    });
  }

  function setPassword(v) {
    const owner=uid();
    v.innerHTML=hero('Your account','Set your <em>password.</em>',esc(session.user.email || ''))+
      `<section class="sec acsec"><div class="wrap narrow"><form class="gate authgate" novalidate>
      <label class="inp"><span>New password · at least 12 characters</span><input type="password" autocomplete="new-password" required></label>
      <label class="inp"><span>Confirm password</span><input type="password" autocomplete="new-password" required></label>
      <button class="btn" type="submit">Save password</button><a class="lk" href="#/account">Cancel</a>
      <p class="gmsg" role="status"></p></form></div></section>`;
    const f=$('.authgate',v), [a,b]=f.querySelectorAll('input'), submit=$('button',f), status=$('.gmsg',f);
    f.onsubmit=async e=>{
      e.preventDefault();
      if (submit.disabled || owner!==uid()) return;
      if (a.value.length<12) { status.textContent='Use at least 12 characters.'; a.focus(); return; }
      if (a.value!==b.value) { status.textContent='Passwords do not match.'; b.focus(); return; }
      submit.disabled=true; status.textContent='Saving…';
      try {
        const {data,error}=await sb.auth.updateUser({password:a.value});
        if (error || data?.user?.id!==owner) { status.textContent=error?nice(error):'Please request a fresh password link.'; return; }
        f.reset();
        f.innerHTML='<p role="status">Password saved.</p><a class="btn" href="'+(isStaff()?'#/console':'#/account')+'">'+(isStaff()?'Open console':'Open account')+'</a><button type="button" class="lk" data-signout>Sign out</button>';
      } catch { status.textContent='Could not save the password. Please retry.'; }
      finally { submit.disabled=false; }
    };
    return 'Set password';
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
    if (window.BLLead && window.BLLead.crmKick) window.BLLead.crmKick();
    return data.ref;
  }
  const phoneOk = p => /^\+?[0-9 ]{10,16}$/.test(p);
  const doneMsg = ref => `Sent. Your reference is <b>${esc(ref)}</b>. An advisor will be in touch, and you can follow it in <a class="lk" href="#/account">your account</a>.`;

  // Quick enquiries (site visit, call back, price sheet, shortlist) need no account: lead.js sends them.

  /* ================= Property page: save, and register an EOI ================= */
  window.BLHooks.prop = (l, v) => {
    if (!l.live) return;
    const bar = $('.lnav .in', v);
    bar.insertAdjacentHTML('beforeend', `<button class="lk save" data-save="${esc(l.id)}" aria-pressed="false">Save</button>`);
    drawSave(l.id);
    // 1 Jan 2027 (BL-04): only inside an open, approved official window (the database checks the same), and confirmed afresh.
    if (l.eoi && C.eoiIntakeEnabled === true && (!window.BLUI || !window.BLUI.eoiLive || window.BLUI.eoiLive(l))) {
      const shareWording = 'I agree that Brickloop may share the information needed to submit my EOI with ' + l.dev + '.';
      $('#p-ask', v).insertAdjacentHTML('beforebegin', `<section class="sec eoisec" id="p-eoi"><div class="wrap center">
        <p class="eyebrow dk rv">Accepting EOIs now</p>
        <h2 class="h-xl rv d1">Request an <em>EOI.</em></h2>
        <p class="lede rv d2">${esc(l.eoiRoute || 'EOI')}. We register it with the developer and tell you each step. Nothing is paid here. <button type="button" class="lk" data-eoi>What is an EOI?</button></p>
        <form class="form eoiform rv d2" novalidate>
          ${sel('eoich', 'How should we reach you?', CHANNELS, 'whatsapp')}
          <label class="consent"><input type="checkbox" name="confirm" required><span>I want Brickloop to request an EOI for me with ${esc(l.dev)}. I understand this does not book or allocate a home.</span></label>
          <label class="consent"><input type="checkbox" name="share" required><span>${esc(shareWording)}</span></label>
          <p class="fine dk"><a class="lk" href="#/privacy" target="_blank" rel="noopener">Privacy notice<span class="sr"> (opens in a new tab)</span></a></p>
          <div class="gatebox" hidden></div>
          <button class="btn" type="submit">Request an EOI</button>
          <p class="done" role="status" hidden></p>
        </form></div></section>`);
      observe($('#p-eoi', v));
      $('.eoiform', v).addEventListener('submit', async e => {
        e.preventDefault();
        const fm = e.target, done = $('.done', fm), say = t => { done.hidden = false; done.innerHTML = t; };
        if (!fm.elements.confirm.checked) { say('Please confirm that you want us to request an EOI for you.'); fm.elements.confirm.focus(); return; }
        if (!fm.elements.share.checked) { say('Please tick the box so we can share your details with the developer.'); fm.elements.share.focus(); return; }
        done.hidden = true;
        await gate($('.gatebox', fm), 'Sign in to request your EOI.');
        const ch = $('#eoich', fm).value;
        say('Sending…');
        try {
          const c = await sb.from('consents').insert([consentRow('share_with_developer', true, shareWording), consentRow('contact_' + ch, true)]);
          if (c.error) throw c.error;
          const { data, error } = await sb.from('eois').insert({ project_id: l.id, contact_channel: ch }).select('ref').single();
          if (error) throw error;
          if (window.BLLead && window.BLLead.crmKick) window.BLLead.crmKick();
          say(`EOI requested. Your reference is <b>${esc(data.ref)}</b>. Nothing is allocated until the developer acknowledges it. You can follow each step, or withdraw, in <a class="lk" href="#/account">your account</a>.`);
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
  // Every Save for the home: the project page's button and the heart on its cards (2 Jan 2027).
  const paint = (b, on) => {
    b.setAttribute('aria-pressed', on);
    if (b.classList.contains('cc-save')) b.setAttribute('aria-label', (on ? 'Saved: ' : 'Save ') + (b.dataset.name || ''));
    else b.textContent = on ? 'Saved' : 'Save';
  };
  async function drawSave(id) {
    const bs = $$(`[data-save="${id}"]`); if (!bs.length) return;
    if (saved === null) await loadSaved();
    const on = saved.has(id);
    bs.forEach(b => paint(b, on));
  }
  // The hearts on the homepage and All homes cards, filled for the homes this buyer has saved.
  async function paintHearts() {
    const hs = $$('.cc-save'); if (!hs.length) return;
    if (saved === null) await loadSaved();
    hs.forEach(h => paint(h, saved.has(h.dataset.save)));
  }
  Object.defineProperty(window, 'BLSaved', { get: () => saved, configurable: true });
  document.addEventListener('bl-cards', () => { if (ready) paintHearts(); });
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
  async function account(v, mode) {
    if (!ready) { v.innerHTML = `<section class="sec"><div class="wrap"><p class="mute" role="status">Loading…</p></div></section>`; return 'Your account'; }
    if (session && linkErr) {
      linkErr='';
      v.innerHTML=hero('Your account','Link expired or invalid.', 'You are already signed in as '+esc(session.user.email || '')+'.') +
        '<section class="sec"><div class="wrap"><a class="btn" href="#/account">Your account</a> <button class="lk" data-signout>Sign out</button></div></section>';
      return 'Invalid link';
    }
    if (session && mode === 'password') return setPassword(v);
    if (!session) {
      v.innerHTML = hero('Your account', 'Sign <em>in.</em>', 'Follow your requests, keep the homes you like, and choose how we contact you.') +
        `<section class="sec acsec"><div class="wrap narrow"><div class="gatebox"></div></div></section>`;
      gate($('.gatebox', v), 'Use your email and password, or request a sign-in link. New here? Use the link to create your account.').then(async () => {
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
    const strip = '';
    const showSaved = !G || G.homes || savedL.length;
    v.innerHTML = hero('Your account', `Hello${p.full_name ? ', <em>' + esc(p.full_name.split(' ')[0]) + '.</em>' : '.'}`, esc(session.user.email || '')) + `
    <section class="sec acsec"><div class="wrap">${strip}</div><div class="wrap acgrid">
      <div class="acmain">
        <div id="acOpinions"></div>
        <h2 class="h-m">Your requests</h2>
        ${(br.data || []).length ? `<ul class="reqs">${br.data.map(b => item(b, 'brief_id', KIND_NAME(b.kind, b.payload), 'brief')).join('')}</ul>` : `<p class="mute">No requests yet.</p>`}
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
          <p class="fine dk">Each change is recorded with the date.</p>
          <p class="done" id="prefMsg" role="status" hidden></p>
        </fieldset>
        <div class="acfoot"><a class="lk" href="#/account/password">Set or change password</a>${isStaff() ? `<a class="btn" href="#/console">Open the ${has('admin') ? 'admin' : 'team'} console</a>` : ''}<button class="lk" data-signout>Sign out</button></div>
      </aside>
    </div></section>`;
    observe(v);
    if (window.BLAssessConsole) window.BLAssessConsole.accountList($('#acOpinions'));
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
      ${groups.map(g => `<h2 class="h-m wg rv">${esc(g)}</h2><div class="wgrid">${Object.entries(KINDS).filter(([, k]) => k.g === g).map(([id, k], i) => `<a class="tool rv${i ? ' d' + Math.min(i, 3) : ''}" href="#/brief/${id}"${k.lead ? ` data-lead="${k.lead}"` : ''}><h3>${esc(k.t)}</h3><p>${esc(k.d)}</p><span class="lk">Start</span></a>`).join('')}</div>`).join('')}
      <p class="mute wg">Something else? <a class="lk" href="#/contact">Speak to an advisor</a></p>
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
  async function brief(v, kind, rest, query) {
    // 24 Dec review, section 10: a second opinion starts with the buyer's question and needs no sign-in (opinion.js).
    if (kind === 'second_opinion' && window.BLOpinion) return window.BLOpinion.page(v, query);
    if (!ready) { v.innerHTML = `<section class="sec"><div class="wrap"><p class="mute" role="status">Loading…</p></div></section>`; return 'Loading'; }
    const K = KINDS[kind];
    if (!K) { v.innerHTML = hero('Work with us', 'That form <em>does not exist.</em>', '') + `<section class="sec"><div class="wrap center"><a class="lk" href="#/work-with-us">See every kind of request</a></div></section>`; return 'Not found'; }
    if (K.lead && window.BLLead) {
      v.innerHTML = hero(esc(K.g), esc(K.t) + '.', esc(K.d)) + `<section class="sec bsec"><div class="wrap narrow">${window.BLLead.form(K.lead, { title: false, lede: false, page: 'work-with-us' })}</div></section>`;
      return K.t;
    }
    const proj = rest && rest[0] && byId(rest[0]);
    let p = {};
    if (session) { const r = await sb.from('profiles').select('full_name, phone').eq('id', uid()).maybeSingle(); p = r.data || {}; }
    v.innerHTML = hero(esc(K.g), esc(K.t) + '.', esc(K.d)) + `
    <section class="sec bsec"><div class="wrap narrow">
      <form class="form bform" novalidate>
        ${proj ? `<p class="mute">About <a class="lk" href="#home/${esc(proj.id)}">${esc(proj.name)}</a></p>` : ''}
        ${K.f.map(field).join('')}
        <div class="two"><label class="inp"><span>Your name <i class="req" aria-hidden="true">*</i></span><input name="name" autocomplete="name" required value="${esc(p.full_name || '')}"></label>
        <label class="inp"><span>Mobile number <i class="req" aria-hidden="true">*</i></span><input name="mobile" type="tel" inputmode="tel" autocomplete="tel" required value="${esc(p.phone || '')}" aria-describedby="bf-mob-h"></label></div>
        <p class="fine dk" id="bf-mob-h">Needed for a call or WhatsApp. With Email chosen, we reply to ${session && session.user.email ? 'your sign-in email, ' + esc(session.user.email) : 'the email you sign in with'}, and the mobile is optional.</p>
        <div class="two">${sel('bf-ch', 'How should we reach you?', CHANNELS, p.phone || !session ? 'whatsapp' : 'email')}<label class="inp"><span>Best time</span><input name="time" placeholder="For example weekday evenings"></label></div>
        <label class="consent"><input type="checkbox" name="consent" required><span>I agree that Brickloop may contact me about this request using the method I selected.</span></label>
        <p class="fine dk"><a class="lk" href="#/privacy" target="_blank" rel="noopener">Privacy notice<span class="sr"> (opens in a new tab)</span></a></p>
        <p class="fine dk">Your answers stay with Brickloop. Only your name, contact details and the kind of request go to our advisors' call list.</p>
        <div class="gatebox" hidden></div>
        <button class="btn" type="submit">Send</button>
        <p class="done" role="status" hidden></p>
        <p class="fine dk"><i class="req" aria-hidden="true">*</i> Required</p>
      </form>
    </div></section>`;
    const fm = $('.bform', v);
    // The star and the required flag follow the chosen way to reach them (BL-QA-002).
    const mobNeeded = () => $('#bf-ch', fm).value !== 'email';
    const syncMob = () => { const m = fm.elements.mobile, star = m.parentElement.querySelector('.req'); m.required = mobNeeded(); if (star) star.hidden = !mobNeeded(); };
    $('#bf-ch', fm).addEventListener('change', syncMob); syncMob();
    fm.addEventListener('submit', async e => {
      e.preventDefault();
      if (fm.dataset.busy) return;
      const done = $('.done', fm), say = t => { done.hidden = false; done.innerHTML = t; };
      const miss = K.f.find(f => f.req && !fm.elements[f.k].value.trim());
      if (miss) { say(`Please answer: ${esc(miss.t)}.`); fm.elements[miss.k].focus(); return; }
      const name = fm.elements.name.value.trim(), phone = fm.elements.mobile.value.trim();
      if (!name) { say('Please add your name.'); fm.elements.name.focus(); return; }
      if (phone ? !phoneOk(phone) : mobNeeded()) { say(phone ? 'Please enter a 10-digit mobile number.' : 'Please add a mobile number, or choose Email.'); fm.elements.mobile.focus(); return; }
      if (!fm.elements.consent.checked) { say('Please tick the consent box to continue.'); fm.elements.consent.focus(); return; }
      done.hidden = true;
      await gate($('.gatebox', fm), 'Sign in to send your request.');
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

  /* ---------- Admin helpers: filter a table in place, export what is shown ---------- */
  const fbar = (k, ph, sels) => `<div class="fbar" role="search" aria-label="Filter this list">
      <label class="inp fq"><span>Search</span><input type="search" id="${k}-q" placeholder="${esc(ph)}" autocomplete="off"></label>
      ${sels.map(([id, t, opts]) => sel(`${k}-${id}`, t, [['', 'All'], ...opts], '')).join('')}
      <p class="mute fcount" id="${k}-n" role="status" aria-live="polite"></p></div>`;
  const wireFilter = (box, k, noun) => {
    const trs = $$('tbody tr[data-s]', box), sels = $$(`select[id^="${k}-"]`, box);
    const run = () => {
      const q = $(`#${k}-q`, box).value.trim().toLowerCase(); let n = 0;
      trs.forEach(tr => {
        const ok = (!q || tr.dataset.s.includes(q)) && sels.every(x => !x.value || (tr.getAttribute('data-f-' + x.id.slice(k.length + 1)) || '').split(' ').includes(x.value));
        tr.hidden = !ok; if (ok) n++;
      });
      $(`#${k}-n`, box).textContent = n === trs.length ? `${n} ${noun}.` : `Showing ${n} of ${trs.length} ${noun}.`;
    };
    $(`#${k}-q`, box).addEventListener('input', run); sels.forEach(x => x.addEventListener('change', run));
    // A dashboard link may name a filter (?state=in_review); an unknown value is ignored.
    const hq = hashQuery();
    sels.forEach(x => { const v = hq.get(x.id.slice(k.length + 1)); if (v && [...x.options].some(o => o.value === v)) x.value = v; });
    if (hq.get('q')) $(`#${k}-q`, box).value = hq.get('q').slice(0, 80);
    run();
    return () => trs.filter(t => !t.hidden);
  };
  const srch = (...a) => esc(a.filter(Boolean).join(' ').toLowerCase());
  // A spreadsheet-safe CSV: cells that start like a formula are made plain text
  const csv = (name, head, rows) => {
    const q = v => { let x = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(x)) x = "'" + x; return '"' + x.replace(/"/g, '""') + '"'; };
    const blob = new Blob(['﻿' + [head, ...rows].map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  };
  const today = () => new Date().toISOString().slice(0, 10);
  let PEOPLE = null; // admin's list of everyone, kept for names in other tabs
  const people = async () => { if (!PEOPLE) { const { data } = await sb.rpc('admin_users'); PEOPLE = data || []; } return PEOPLE; };
  const whoName = (id, list) => { if (!id) return 'System'; const p = list.find(x => x.id === id); return p ? (p.full_name || p.email || id.slice(0, 8)) : id.slice(0, 8); };
  // BL-017: Super Admin, Content Manager and Sales are the existing admin, listings_editor and advisor roles.
  const ROLE_NAME = { member: 'Member', partner: 'Partner', advisor: 'Sales', listings_editor: 'Content Manager', approver: 'Approver (now part of Super Admin)', admin: 'Super Admin' };
  const TEAM_SAYS = 'Same access as the other team role: draft listings, photos, floor plans, brochures, testimonials, assessments and Decision Notes sent to a Super Admin for approval, and the enquiries and EOIs assigned to them with those clients\' details';
  const ROLE_SAYS = { advisor: TEAM_SAYS, listings_editor: TEAM_SAYS,
    admin: 'Controls everything: every approval (publishing, unpublishing, delisting, featuring, listing changes, media, testimonials, assessments, market figures, second opinions), people, roles, deactivation, enquiry assignment, the CRM queue and the audit log', partner: 'Sends partner requests' };
  const INVITE_DAYS = 14;

  /* ================= Team console ================= */
  const CT = { tab: '' };
  const cell = t => `<td>${t == null || t === '' ? '<span class="mute">·</span>' : t}</td>`;
  async function rpc(name, args, msgEl) {
    const { error } = await sb.rpc(name, args);
    if (error && msgEl) { msgEl.hidden = false; msgEl.textContent = nice(error); }
    return !error;
  }
  async function consoleP(v, tab, rest) {
    document.body.classList.remove('in-console');
    if (!ready) { v.innerHTML = `<section class="sec"><div class="wrap"><p class="mute" role="status">Loading…</p></div></section>`; return 'Team console'; }
    if (!session) {
      v.innerHTML = hero('Brickloop team','Console <em>sign-in.</em>', 'Use the email associated with your team account.') +
        '<section class="sec acsec"><div class="wrap narrow"><div class="gatebox"></div></div></section>';
      gate($('.gatebox',v),'First time using a password? Choose “Set or reset password by email” below.').then(()=>{
        if (location.hash.startsWith('#/console')) window.BLRoute();
      });
      return 'Console sign-in';
    }
    await loadRoles(); // a role removed or an account deactivated since sign-in takes effect here too
    if (!active) {
      v.innerHTML = hero('Team console', 'This account is <em>deactivated.</em>', 'A Brickloop Super Admin has turned off this account. Contact them if you think this is a mistake.');
      return 'Team console';
    }
    if (roleError) {
      v.innerHTML = hero('Team console','Could not load your access.', 'Check your connection and refresh the page.');
      return 'Team console';
    }
    if (!isStaff()) {
      v.innerHTML = hero('Team console', 'For the <em>Brickloop team.</em>', 'Your account does not have a team role. A Super Admin can add one.');
      return 'Team console';
    }
    // 29 Dec 2026: the console is a full-screen app with a left sidebar (design approved by Suraj the same day).
    // 30 Dec 2026 (listing simplification): five modules, Overview, Listings, Enquiries, Content and Settings, each with its
    // parts under it. Who sees each part is unchanged. Assessments and the Life Profile visit figures wait for Phase 2:
    // their old addresses open Listings and Customer requirements, and their data stays in the database.
    const MOVED_TAB = { assess: 'listings', discovery: 'requirements' };
    if (MOVED_TAB[tab]) { tab = MOVED_TAB[tab]; rest = []; try { history.replaceState(history.state, '', '#/console/' + tab); } catch (e) { /* the page still opens */ } }
    const onListings = has('listings_editor') || has('approver'), onAssess = has('advisor') || has('listings_editor') || has('approver');
    const groups = [
      ['', [['today', 'Overview', true, 'grid']]],
      ['Listings', [['listings', 'Projects', onListings, 'building'], ['collections', 'Collections', onListings, 'grid'], ['builders', 'Developers', onListings, 'people'],
        ['corridors', 'Corridors', onAssess, 'map'], ['media', 'Media', canMedia() && onListings, 'image']]],
      ['Enquiries', [['enquiries', 'All enquiries', has('advisor'), 'inbox'], ['requirements', 'Customer requirements', has('advisor'), 'user'],
        ['opinions', 'Second opinions', has('advisor') || has('approver'), 'chat'], ['brochures', 'Brochure requests', has('advisor'), 'doc']]],
      ['Content', [['clients', 'Testimonials', canMedia(), 'quote']]],
      ['Settings', [['people', 'Users and roles', has('admin'), 'people'], ['crm', 'CRM integration', has('admin'), 'send'], ['audit', 'Audit log', has('admin'), 'clock']]],
    ].map(([g, items]) => [g, items.filter(t => t[2])]).filter(([, items]) => items.length);
    const tabs = groups.flatMap(([g, items]) => items.map(t => [...t, g]));
    const title = has('admin') ? 'Admin console' : 'Team console';
    if (!tab) PEOPLE = null;
    CT.tab = tabs.some(t => t[0] === tab) ? tab : tabs[0][0];
    const cur = tabs.find(t => t[0] === CT.tab);
    const me = (session.user.user_metadata || {}).full_name || (session.user.email || '').split('@')[0] || 'Team member';
    const roleLabel = has('admin') ? 'Super Admin' : roles.includes('listings_editor') ? 'Content Manager' : 'Sales';
    const mini = (() => { try { return localStorage.getItem('bl-console-mini') === '1'; } catch (e) { return false; } })();
    document.body.classList.add('in-console');
    v.innerHTML = `<div class="cshell${mini ? ' mini' : ''}">
      <div class="cs-scrim" data-cs-close hidden></div>
      <aside class="cside" id="cside" aria-label="${title}">
        <div class="cs-top"><a class="cs-logo" href="#/console/today"><img src="horizontal_two_color.svg" alt="Brickloop, ${title}"><img class="cs-mono" src="monogram_b.svg" alt=""></a>
          <button class="cs-ico cs-collapse" type="button" data-cs-mini aria-label="${mini ? 'Expand' : 'Collapse'} the sidebar" aria-pressed="${mini}">${ICO('panel')}</button>
          <button class="cs-ico cs-x" type="button" data-cs-close aria-label="Close menu">${ICO('x')}</button></div>
        <form class="cs-search" role="search" data-cs-search><label><span class="sr">Search the console</span>${ICO('search')}<input id="csq" type="search" placeholder="Search refs or homes" autocomplete="off"></label><kbd aria-hidden="true">/</kbd></form>
        <nav class="cs-nav" aria-label="Console sections">${groups.map(([g, items]) => `${g ? `<p class="cs-g">${g}</p>` : ''}${items.map(([k, t, , ic]) =>
          `<a class="cs-i" href="#/console/${k}" data-k="${k}" title="${t}"${k === CT.tab ? ' aria-current="page"' : ''}>${ICO(ic)}<span class="cs-t">${t}</span><span class="cs-n" data-n="${k}" hidden></span></a>`).join('')}`).join('')}</nav>
        <div class="cs-foot">
          <a class="cs-i" href="#top" title="View website">${ICO('out')}<span class="cs-t">View website</span></a>
          <div class="cs-me"><span class="cs-av" aria-hidden="true">${esc(me.slice(0, 1).toUpperCase())}</span><span class="cs-t"><b>${esc(me)}</b><small>${roleLabel}</small></span></div>
          <div class="cs-links"><a class="cs-i" href="#/account" title="Your account">${ICO('user')}<span class="cs-t">Your account</span></a><button class="cs-i" type="button" data-signout title="Sign out">${ICO('exit')}<span class="cs-t">Sign out</span></button></div>
        </div>
      </aside>
      <div class="cmain">
        <header class="cbar"><button class="cs-ico cs-open" type="button" data-cs-open aria-label="Open menu" aria-controls="cside" aria-expanded="false">${ICO('menu')}</button>
          <p class="ccrumb">${cur[4] ? `<span>${esc(cur[4])}</span><span aria-hidden="true">/</span>` : '<span>Console</span><span aria-hidden="true">/</span>'}<b>${esc(cur[1])}</b></p>
          <div class="cbar-act">${CT.tab === 'today' ? `${has('admin') ? '<a class="btn ghost" href="#/console/people">Invite a team member</a>' : ''}${has('listings_editor') ? '<a class="btn" href="#/console/listings?new=1">Add listing</a>' : ''}` : ''}</div></header>
        <div class="cpage"><h1 class="h-l">${esc(cur[1])}</h1>${CT.tab === 'today' ? `<p class="mute csub">${new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}. What needs the team next.</p>` : ''}
          <div id="cbody"><p class="mute" role="status">Loading…</p></div></div>
      </div></div>`;
    wireShell(v);
    const AC = window.BLAssessConsole, later = () => { $('#cbody').innerHTML = '<p class="mute">Still loading. Try again in a moment.</p>'; };
    await ({ today: cToday, clients: box => window.BLClients.manage(box, sb, { boss: has('admin'), me: uid() }), enquiries: cEnq, listings: cList, collections: cColl, crm: cCrm, people: cPeople, audit: cAudit,
      requirements: (b, x) => cEnq(b, x, 'requirements'), brochures: cDocs, builders: cDev, media: cMediaTab,
      opinions: (b, x) => AC ? AC.opinionTab(b, x) : later(), corridors: (b, x) => AC ? AC.corridorTab(b, x) : later() })[CT.tab]($('#cbody'), rest && rest[0]);
    return title;
  }

  /* ================= Listings → Collections (1 Jan 2027, Residential Discovery revamp) =================
     A light page, not a content system: the seven homepage collections with their name, write-up, position and whether
     they show, and the homes in each in the order they appear. First Look is always first and always shown. A Super
     Admin edits; the rest of the team can look. Every change is in the audit log (the database writes it). */
  async function cColl(box, _x, notice = '') {
    const [cq, pq] = await Promise.all([
      sb.from('homepage_collections').select('*').order('display_order'),
      sb.from('projects').select('id, name, listing_state, is_sample, homepage_collection, launch_classification, collection_order').order('name'),
    ]);
    if (cq.error || pq.error) { box.innerHTML = `<p>${esc(nice(cq.error || pq.error))}</p><p class="mute">Collections need the 1 Jan 2027 database change.</p>`; return; }
    const boss = has('admin'), cols = cq.data || [], rows = (pq.data || []).filter(r => r.listing_state !== 'delisted');
    // Keep the names the rest of the console and the site use in step with the database.
    window.BL.homeCollections = cols.map(c => ({ key: c.key, name: c.name, write: c.write_up || '', accent: c.accent || '', order: c.display_order, visible: c.visible }));
    const inCol = k => rows.filter(r => r.homepage_collection === k)
      .sort((a, b) => ((a.collection_order ?? 1e6) - (b.collection_order ?? 1e6)) || a.name.localeCompare(b.name));
    const unc = rows.filter(r => !r.homepage_collection);
    const stateTag = r => `<span class="tag ${r.listing_state}">${esc(LSTATE[r.listing_state] || r.listing_state)}</span>${r.is_sample ? ' <span class="label">Sample</span>' : ''}`;
    const moveSel = (r, here) => `<label class="sel ccmove"><span class="sr">Move ${esc(r.name)} to</span><select data-move="${esc(r.id)}">
      <option value="">Move to…</option>
      ${cols.flatMap(c => c.key === 'first_look' ? [['first_look:eoi', 'First Look · EOI'], ['first_look:newly_launched', 'First Look · Newly launched']] : [[c.key, c.name]])
        .filter(([v]) => v.split(':')[0] !== here || (here === 'first_look' && v !== 'first_look:' + r.launch_classification))
        .map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('')}
      ${r.listing_state !== 'published' && here ? '<option value="-">Not in a collection</option>' : ''}</select></label>`;
    const home = (r, i, list, key) => `<li><b>${esc(r.name)}</b> ${stateTag(r)}${r.launch_classification ? ` <span class="mute">· ${esc(LAUNCH_NAME[r.launch_classification])}</span>` : ''}
      ${boss ? `<span class="ract">${key ? `<button class="lk" type="button" data-up="${esc(r.id)}" data-k="${esc(key)}" ${i ? '' : 'disabled'} aria-label="Move ${esc(r.name)} up">Up</button><button class="lk" type="button" data-down="${esc(r.id)}" data-k="${esc(key)}" ${i < list.length - 1 ? '' : 'disabled'} aria-label="Move ${esc(r.name)} down">Down</button>` : ''}${moveSel(r, key)}</span>` : ''}</li>`;
    box.innerHTML = `<p class="mute">The homepage shows First Look first, then each collection that has a published home, in the position set here. A home sits in one collection only; moving it takes it out of the old one. ${boss ? '' : 'Only a Super Admin can change collections.'}</p>
      ${unc.some(r => r.listing_state === 'published' && !r.is_sample) ? `<div class="cpanel"><h2 class="h-s">Published homes not in a collection</h2><p class="mute">They show only under All homes until they have one.</p><ul class="cclist">${unc.filter(r => r.listing_state === 'published').map((r, i, l) => home(r, i, l, '')).join('')}</ul></div>` : ''}
      ${cols.map(c => {
        const list = inCol(c.key), fl = c.key === 'first_look', dis = boss ? '' : ' disabled';
        return `<section class="cpanel cccol" aria-labelledby="cc-${c.key}-h"><h2 class="h-m" id="cc-${c.key}-h">${esc(c.name)} <span class="mute">· ${list.filter(r => r.listing_state === 'published').length} published</span></h2>
          <form data-cform="${esc(c.key)}" novalidate><div class="lgrid">
            <label class="inp"><span>Name</span><input name="name" maxlength="60" required value="${esc(c.name)}"${dis}></label>
            ${fl ? '<p class="fine dk">First Look is always first and always shown. With no launch listed, it says "Waiting for the next launch near you?" with Notify me.</p>'
              : `<label class="inp"><span>Position on the homepage, 1 comes right after First Look</span><input name="display_order" type="number" min="1" max="99" step="1" value="${esc(c.display_order)}"${dis}></label>
                 <label class="consent"><input type="checkbox" name="visible"${c.visible ? ' checked' : ''}${dis}><span>Show on the homepage when it has homes</span></label>`}
          </div>
          <label class="inp ta"><span>Supporting write-up</span><textarea name="write_up" rows="2" maxlength="300"${dis}>${esc(c.write_up || '')}</textarea></label>
          ${fl ? `<label class="inp"><span>Second line, in brick red</span><input name="accent" maxlength="120" value="${esc(c.accent || '')}"${dis}></label>` : ''}
          ${boss ? '<button class="btn ghost" type="submit">Save</button>' : ''}</form>
          <h3 class="h-s">Homes, in the order they show</h3>
          ${list.length ? `<ol class="cclist">${list.map((r, i) => home(r, i, list, c.key)).join('')}</ol>` : '<p class="mute">No homes yet, so it does not show on the homepage.</p>'}
        </section>`;
      }).join('')}
      <p class="done" id="ccmsg" role="status" hidden></p>`;
    const msg = $('#ccmsg', box);
    const report = t => { msg.hidden = false; msg.textContent = t; msg.tabIndex = -1; msg.focus(); };
    if (notice) report(notice);
    if (!boss) return;
    $$('form[data-cform]', box).forEach(fm => fm.addEventListener('submit', async e => {
      e.preventDefault();
      const k = fm.dataset.cform, g = n => fm.elements[n];
      const row = { name: g('name').value.trim().replace(/\s+/g, ' '), write_up: g('write_up').value.trim() || null };
      if (row.name.length < 2) return report('Give the collection a name of at least 2 characters.');
      if (g('accent')) row.accent = g('accent').value.trim() || null;
      if (g('display_order')) {
        if (!g('display_order').checkValidity() || !g('display_order').value) return report('Use a whole number from 1 to 99 for the position.');
        row.display_order = Number(g('display_order').value); row.visible = g('visible').checked;
      }
      const { error } = await sb.from('homepage_collections').update(row).eq('key', k);
      if (error) return report(nice(error));
      cColl(box, null, `${row.name} saved. Refresh the website to see it.`);
    }));
    const reorder = async (key, id, by) => {
      const list = inCol(key), i = list.findIndex(r => r.id === id), j = i + by;
      if (i < 0 || j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]];
      const changes = list.map((r, n) => [r, n + 1]).filter(([r, n]) => r.collection_order !== n);
      const res = await Promise.all(changes.map(([r, n]) => sb.from('projects').update({ collection_order: n }).eq('id', r.id).select('id').maybeSingle()));
      const bad = res.find(x => x.error || !x.data);
      if (bad) return report(bad.error ? nice(bad.error) : 'A home could not be moved. Refresh and try again.');
      cColl(box, null, `Order saved for ${collName(key) || key}.`);
    };
    $$('[data-up]', box).forEach(b => b.addEventListener('click', () => reorder(b.dataset.k, b.dataset.up, -1)));
    $$('[data-down]', box).forEach(b => b.addEventListener('click', () => reorder(b.dataset.k, b.dataset.down, 1)));
    $$('select[data-move]', box).forEach(s => s.addEventListener('change', async () => {
      const r = rows.find(x => x.id === s.dataset.move), v = s.value; if (!r || !v) return;
      const [key, launch] = v === '-' ? [null, null] : v.split(':');
      const to = key ? (collName(key) || key) + (launch ? ` (${LAUNCH_NAME[launch]})` : '') : 'no collection';
      if (!confirm(`Move ${r.name} to ${to}? It leaves ${collName(r.homepage_collection) || 'where it is'}.`)) { s.value = ''; return; }
      const { data, error } = await sb.from('projects').update({ homepage_collection: key, launch_classification: launch || null }).eq('id', r.id).select('id').maybeSingle();
      if (error || !data) return report(error ? nice(error) : 'The home could not be moved. Refresh and try again.');
      cColl(box, null, `${r.name} moved to ${to}.`);
    }));
  }

  /* ================= Console shell: sidebar, phone menu, search, counts ================= */
  const ICONS = {
    grid: '<path d="M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2zM9 9h5v5H9z"/>', inbox: '<path d="M2 9h3l1 2h4l1-2h3M2 9l2-6h8l2 6v4H2z"/>', chat: '<path d="M2 3h12v8H6l-3 3v-3H2z"/>',
    building: '<path d="M3 14V2h7v12M10 6h3v8M1 14h14M5 5h2M5 8h2M5 11h2"/>', check: '<path d="M3 2h10v12H3zM5.5 8l2 2 3-4"/>', map: '<path d="M1 4l4-2 6 2 4-2v10l-4 2-6-2-4 2zM5 2v10M11 4v10"/>',
    quote: '<path d="M3 9h3v4H2V8c0-3 1-4 3-5M10 9h3v4H9V8c0-3 1-4 3-5"/>', people: '<circle cx="6" cy="5" r="2.5"/><path d="M1.5 14c0-3 2-4.5 4.5-4.5s4.5 1.5 4.5 4.5M11 2.6a2.5 2.5 0 010 4.8M12.5 10c1.5.5 2 2 2 4"/>',
    send: '<path d="M14 2L1 7l5 2 2 5zM14 2L6 9"/>', chart: '<path d="M2 2v12h12M5 11V8M8 11V5M11 11V7"/>', clock: '<circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/>',
    out: '<path d="M9 2h5v5M14 2L7 9M12 9v5H2V4h5"/>', user: '<circle cx="8" cy="5" r="3"/><path d="M2.5 14.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5"/>', exit: '<path d="M6 2H2v12h4M10 4l4 4-4 4M14 8H6"/>',
    dots: '<circle cx="3" cy="8" r="1"/><circle cx="8" cy="8" r="1"/><circle cx="13" cy="8" r="1"/>',
    image: '<path d="M2 3h12v10H2zM2 11l3.5-3.5 3 3 2-2L14 12"/><circle cx="10.5" cy="6" r="1"/>', doc: '<path d="M4 2h5l3 3v9H4zM9 2v3h3M6 8h4M6 11h4"/>',
    search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14"/>', panel: '<path d="M2 2h12v12H2zM6 2v12"/>', menu: '<path d="M2 4h12M2 8h12M2 12h12"/>', x: '<path d="M3 3l10 10M13 3L3 13"/>',
  };
  const ICO = k => `<svg class="cs-svg" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true" focusable="false">${ICONS[k] || ''}</svg>`;
  function wireShell(v) {
    const shell = $('.cshell', v), side = $('#cside', v), scrim = $('.cs-scrim', v), opener = $('[data-cs-open]', v);
    const phone = () => matchMedia('(max-width: 900px)').matches;
    const setOpen = open => {
      shell.classList.toggle('open', open); scrim.hidden = !open; opener.setAttribute('aria-expanded', open);
      if (open) { const a = $('[aria-current]', side) || $('a', side); a && a.focus(); } else if (phone()) opener.focus();
    };
    opener.addEventListener('click', () => setOpen(true));
    $$('[data-cs-close]', v).forEach(b => b.addEventListener('click', () => setOpen(false)));
    side.addEventListener('keydown', e => { if (e.key === 'Escape' && shell.classList.contains('open')) setOpen(false); });
    side.addEventListener('click', e => { if (e.target.closest('a[href]') && phone()) { shell.classList.remove('open'); scrim.hidden = true; opener.setAttribute('aria-expanded', 'false'); } });
    $('[data-cs-mini]', v).addEventListener('click', e => {
      const on = shell.classList.toggle('mini'), b = e.currentTarget;
      b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', (on ? 'Expand' : 'Collapse') + ' the sidebar');
      try { localStorage.setItem('bl-console-mini', on ? '1' : '0'); } catch (x) { /* the toggle still works for this visit */ }
    });
    // Search: typing narrows the sidebar; Enter opens a matching section, an enquiry ref, or a listing search.
    const q = $('#csq', v), items = $$('.cs-nav .cs-i', v);
    q.addEventListener('input', () => {
      const t = q.value.trim().toLowerCase();
      items.forEach(a => { a.hidden = !!t && !a.textContent.toLowerCase().includes(t); });
      $$('.cs-g', v).forEach(g => { let n = g.nextElementSibling, any = false; while (n && !n.classList.contains('cs-g')) { if (!n.hidden) any = true; n = n.nextElementSibling; } g.hidden = !!t && !any; });
    });
    $('[data-cs-search]', v).addEventListener('submit', e => {
      e.preventDefault();
      const t = q.value.trim(); if (!t) return;
      const hit = items.filter(a => !a.hidden);
      const go = h => { q.value = ''; q.dispatchEvent(new Event('input')); location.hash = h; };
      if (/^BL-/i.test(t) && has('advisor')) return go('#/console/enquiries?q=' + encodeURIComponent(t));
      if (hit.length === 1) return go(hit[0].getAttribute('href'));
      if (has('listings_editor') || has('approver')) return go('#/console/listings?q=' + encodeURIComponent(t));
      if (has('advisor')) go('#/console/enquiries?q=' + encodeURIComponent(t));
    });
    // Row menus (Listings): close after a choice, on a click elsewhere or on Escape.
    v.addEventListener('click', e => {
      const inMenu = e.target.closest('details.rmenu');
      $$('details.rmenu[open]', v).forEach(d => { if (d !== inMenu || e.target.closest('.rm-list button, .rm-list a')) d.open = false; });
    });
    v.addEventListener('keydown', e => { if (e.key === 'Escape') { const d = e.target.closest('details.rmenu[open]'); if (d) { d.open = false; $('summary', d).focus(); } } });
    // 30 Dec 2026: leaving a listing with unsaved changes asks first, from any link in the console.
    v.addEventListener('click', e => {
      const a = e.target.closest('a[href^="#"]');
      if (!a || !EDIT.dirty) return;
      if (confirm(DISCARD)) EDIT.dirty = false; else { e.preventDefault(); e.stopPropagation(); }
    }, true);
    // The counts are a convenience: if any cannot be read, the sidebar simply shows none.
    sideCounts(v).catch(() => {});
  }
  // Square count marks beside the sidebar items, from exact counts the person may read.
  async function sideCounts(v) {
    const cnt = (t, f) => f(sb.from(t).select(t === 'pending_roles' ? 'email' : 'id', { count: 'exact', head: true }));
    const want = [
      has('advisor') && ['enquiries', cnt('advisor_inbox', q => q.eq('status', 'received')), ''],
      has('admin') && ['crm', cnt('outbox', q => q.in('state', ['failed', 'uncertain'])), 'warn'],
      has('admin') && ['people', cnt('pending_roles', q => q), 'soft'],
    ].filter(Boolean);
    Promise.resolve(sb.from('profiles').select('full_name').eq('id', uid()).limit(1)).then(({ data }) => {
      const n = data && data[0] && data[0].full_name && String(data[0].full_name).trim(), b = $('.cs-me b', v), av = $('.cs-av', v);
      if (n && b) { b.textContent = n; av.textContent = n.slice(0, 1).toUpperCase(); }
    }, () => {});
    const got = await Promise.all(want.map(w => w[1]));
    want.forEach(([k, , tone], i) => {
      const n = got[i] && !got[i].error ? got[i].count || 0 : 0, el = $(`[data-n="${k}"]`, v); if (!el || !n) return;
      el.hidden = false; el.textContent = n > 99 ? '99+' : n; if (tone) el.classList.add(tone);
      el.setAttribute('aria-label', `${n} ${k === 'crm' ? 'failed' : k === 'people' ? 'invitations open' : 'new'}`);
    });
  }
  addEventListener('hashchange', () => { if (!location.hash.startsWith('#/console')) document.body.classList.remove('in-console'); });
  // Press / to search the console, as in most dashboards, unless typing somewhere already.
  document.addEventListener('keydown', e => {
    if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || !document.body.classList.contains('in-console')) return;
    if (e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    const q = $('#csq'); if (q) { e.preventDefault(); q.focus(); }
  });

  /* ================= 29 Dec 2026: Delete for good (Super Admin only) =================
     Suraj asked for a Delete on each console tab that only Super Admins see, removing the record for good with its brochures
     and images. The database checks the role again (admin_delete), shows what would go (admin_delete_preview) and refuses
     what must be deleted in another order. Stored files are removed through Storage right after, since the database
     cannot remove them itself; any that fail wait in file_deletions and are tried again on the next delete or Overview. */
  const DEL_NOUN = { enquiry: 'enquiry', eoi: 'EOI', opinion: 'second opinion', listing: 'listing', assessment: 'assessment', corridor: 'corridor',
    testimonial: 'testimonial', crm: 'CRM queue entry', person: 'account', builder: 'builder' };
  const nOf = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
  // What goes, what stays and what has to happen first, in plain words, from the database's own count.
  function delWords(p) {
    const c = p.counts || {}, f = p.flags || {}, crm = p.crm || {}, k = p.kind, go = [], stay = [], first = [];
    const files = (p.files || []).length;
    const crmLines = () => {
      if (crm.waiting) go.push(`${nOf(crm.waiting, 'enquiry', 'enquiries')} waiting for the CRM, so ${crm.waiting === 1 ? 'it is' : 'they are'} never sent`);
      if (crm.delivered) stay.push(`${crm.delivered === 1 ? 'The lead already sent' : nOf(crm.delivered, 'lead') + ' already sent'} to the Brickloop CRM ${crm.delivered === 1 ? 'stays' : 'stay'} there. Delete ${crm.delivered === 1 ? 'it' : 'them'} in the CRM if ${crm.delivered === 1 ? 'it was a test' : 'they were tests'}.`);
      if (crm.uncertain) stay.push(`${nOf(crm.uncertain, 'enquiry', 'enquiries')} may already be in the CRM (the CRM did not reply clearly). Check the CRM.`);
    };
    if (k === 'enquiry' || k === 'eoi') {
      go.push(`The ${DEL_NOUN[k]} ${p.label}, with what the client sent`);
      if (c.timeline) go.push(`Its timeline (${nOf(c.timeline, 'entry', 'entries')})`);
      if (c.opinions) go.push('Its second opinion, so the buyer no longer sees it in their account');
      if (crm.entries) go.push(`Its ${nOf(crm.entries, 'entry', 'entries')} in the CRM queue`);
      crmLines();
    } else if (k === 'opinion') {
      go.push(`The second opinion for ${p.label}${c.homes ? `, with its ${nOf(c.homes, 'home')}` : ''}`);
      if (f.shared) go.push('The buyer no longer sees it in their account');
      stay.push('The enquiry stays under Enquiries.');
    } else if (k === 'listing') {
      go.push(`The listing ${p.label}${f.published ? ', which is live on the website now' : ''}${f.featured ? ' and featured on the homepage' : ''}`);
      if (c.photos) go.push(nOf(c.photos, 'photo, render or floor plan', 'photos, renders and floor plans'));
      if (c.brochures) go.push('Its brochure');
      if (files) go.push(`${nOf(files, 'stored file')} removed from storage`);
      if (c.assessments) go.push(nOf(c.assessments, 'assessment') + ', with every version');
      if (c.changes) go.push(nOf(c.changes, 'proposed change'));
      if (c.saved) go.push(`It leaves ${nOf(c.saved, 'buyer')}’s saved homes`);
      if (c.testimonials) stay.push(`${nOf(c.testimonials, 'testimonial')} that named this home ${c.testimonials === 1 ? 'stays' : 'stay'}, without the home.`);
    } else if (k === 'assessment') {
      go.push(`The assessment for ${p.label}, all ${nOf(c.versions || 0, 'version')} and their checks`);
      if (f.public) go.push('Its score and checks on the property page');
      if (f.opinions) stay.push(`${nOf(f.opinions, 'second opinion')} that used it ${f.opinions === 1 ? 'keeps' : 'keep'} the home, without this assessment.`);
    } else if (k === 'corridor') {
      go.push(`The corridor ${p.label}`);
      if (c.figures) go.push(nOf(c.figures, 'set of market figures', 'sets of market figures'));
      if (c.projects) go.push(`Its link to ${nOf(c.projects, 'project')}`);
      if (c.infra) go.push(`Its link to ${nOf(c.infra, 'metro line, road or job hub', 'metro lines, roads and job hubs')}`);
      stay.push('The homes and the metro lines, roads and job hubs themselves stay.');
    } else if (k === 'testimonial') {
      go.push(`The testimonial from ${p.label}${f.published ? ', which is on the website now' : ''}`);
      if (files) go.push('Its photograph, removed from storage');
    } else if (k === 'crm') {
      go.push(`The website’s queue entry for ${p.label}`);
      crmLines();
      stay.push('The enquiry stays under Enquiries.');
    } else if (k === 'person') {
      go.push(`${p.label}’s account, so they can no longer sign in`);
      if (c.roles) go.push(`Their ${nOf(c.roles, 'team role')}`);
      if (c.enquiries) go.push(nOf(c.enquiries, 'enquiry', 'enquiries') + ' they sent');
      if (c.eois) go.push(nOf(c.eois, 'EOI') + ' they registered');
      if (c.saved) go.push(nOf(c.saved, 'saved home'));
      crmLines();
      if (c.assigned) stay.push(`${nOf(c.assigned, 'enquiry', 'enquiries')} assigned to them ${c.assigned === 1 ? 'stays' : 'stay'}, unassigned.`);
      stay.push('Listings, photos and assessments they worked on stay.');
    } else if (k === 'builder') {
      go.push(`The builder ${p.label}`);
    }
    (p.blockers || []).forEach(b => {
      if (b.what === 'enquiries') first.push(`Delete its ${nOf(b.n, 'enquiry or EOI', 'enquiries and EOIs')} under Enquiries first${b.refs ? ` (${b.refs})` : ''}.`);
      if (b.what === 'opinions') first.push(`Delete the ${nOf(b.n, 'second opinion')} that ${b.n === 1 ? 'compares' : 'compare'} this home first.`);
      if (b.what === 'findings') first.push(`${nOf(b.n, 'assessment check')} ${b.n === 1 ? 'uses' : 'use'} these market figures. Delete those assessments first.`);
      if (b.what === 'listings') first.push(`${nOf(b.n, 'listing')} ${b.n === 1 ? 'uses' : 'use'} this builder. Change ${b.n === 1 ? 'its' : 'their'} developer first.`);
      if (b.what === 'self') first.push('You cannot delete your own account.');
      if (b.what === 'super_admin') first.push('Remove their Super Admin role first. A Super Admin’s account cannot be deleted.');
    });
    return { go, stay, first };
  }
  // Remove queued files through Storage, then clear them from the list. A file Storage no longer has counts as removed.
  async function purgeFiles(list) {
    if (!has('admin')) return { done: 0, left: 0 };
    if (!list) { const { data } = await sb.from('file_deletions').select('id, bucket, path').limit(500); list = data || []; }
    let done = 0, left = 0;
    const byBucket = {};
    list.forEach(x => { (byBucket[x.bucket] = byBucket[x.bucket] || []).push(x); });
    for (const [bucket, xs] of Object.entries(byBucket)) {
      for (let i = 0; i < xs.length; i += 100) {
        const part = xs.slice(i, i + 100);
        let ok = false;
        try { const r = await sb.storage.from(bucket).remove(part.map(x => x.path)); ok = !r.error; } catch (e) { ok = false; }
        if (ok) {
          const { error } = await sb.from('file_deletions').delete().in('id', part.map(x => x.id));
          if (!error) { done += part.length; continue; }
        }
        left += part.length;
      }
    }
    return { done, left };
  }
  // Ask, then delete. onDone(message) redraws the tab. Only a Super Admin ever sees the button that calls this.
  async function superDelete(kind, target, onDone) {
    if (!has('admin')) return;
    const { data: p, error } = await sb.rpc('admin_delete_preview', { kind, target: String(target) });
    if (error) { alert(/not found/.test(error.message || '') ? 'This was already deleted. Refresh the page.' : nice(error)); return; }
    const w = delWords(p), back = document.activeElement;
    const box = document.createElement('div');
    box.className = 'cdel-scrim';
    box.innerHTML = `<div class="cdel" role="${w.first.length ? 'dialog' : 'alertdialog'}" aria-modal="true" aria-labelledby="cdel-h" aria-describedby="cdel-d">
      <h2 class="h-m" id="cdel-h" tabindex="-1">${w.first.length ? `This ${DEL_NOUN[kind]} cannot be deleted yet` : `Delete this ${DEL_NOUN[kind]} for good?`}</h2>
      <div id="cdel-d">${w.first.length ? `<ul class="cdel-l">${w.first.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`
        : `<p class="mute">This removes:</p><ul class="cdel-l go">${w.go.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
           ${w.stay.length ? `<p class="mute">What stays:</p><ul class="cdel-l">${w.stay.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
           <p class="mute">It cannot be undone. The audit log keeps one line saying you deleted it.</p>`}</div>
      <p class="done" role="status" hidden></p>
      <div class="cdel-b"><button class="btn ghost" type="button" data-no>${w.first.length ? 'Close' : 'Cancel'}</button>${w.first.length ? '' : '<button class="btn danger" type="button" data-yes>Delete for good</button>'}</div></div>`;
    document.body.appendChild(box);
    const close = () => { box.remove(); document.removeEventListener('keydown', onKey, true); back && back.focus && back.isConnected && back.focus(); };
    const onKey = e => {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      const f = $$('button:not([disabled]), [tabindex="-1"]', box), a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    box.addEventListener('click', e => { if (e.target === box) close(); });
    $('[data-no]', box).addEventListener('click', close);
    $('#cdel-h', box).focus();
    const yes = $('[data-yes]', box);
    if (!yes) return;
    yes.addEventListener('click', async () => {
      const m = $('.done', box);
      yes.disabled = true; $('[data-no]', box).disabled = true; m.hidden = false; m.textContent = 'Deleting…';
      const { data: r, error: er } = await sb.rpc('admin_delete', { kind, target: String(target) });
      if (er) {
        yes.disabled = false; $('[data-no]', box).disabled = false;
        m.textContent = /cannot delete yet/.test(er.message || '') ? 'Something changed since you opened this. Close and try again.' : /not found/.test(er.message || '') ? 'This was already deleted.' : nice(er);
        return;
      }
      const files = (r && r.files) || [];
      if (files.length) m.textContent = `Deleted. Removing ${nOf(files.length, 'file')} from storage…`;
      const pf = files.length ? await purgeFiles(files) : { done: 0, left: 0 };
      close();
      const name = `${DEL_NOUN[kind][0].toUpperCase() + DEL_NOUN[kind].slice(1)} ${(r && r.label) || p.label}`;
      onDone && onDone(`${name} deleted for good.${pf.done ? ` ${nOf(pf.done, 'file')} removed from storage.` : ''}${pf.left ? ` ${nOf(pf.left, 'file')} could not be removed from storage yet; the console tries again on the next delete or when you open the Overview.` : ''}`);
    });
  }
  const delBtn = (kind, id, text = 'Delete') => has('admin') ? `<button class="lk danger" type="button" data-del="${esc(kind)}" data-delid="${esc(id)}">${text}</button>` : '';
  // Wires every Delete button in a box; after a delete the tab redraws and says what happened.
  function wireDelete(box, redraw) {
    $$('[data-del]', box).forEach(b => b.addEventListener('click', e => {
      e.preventDefault();
      superDelete(b.dataset.del, b.dataset.delid, async text => { await redraw(); const m = $('[data-delmsg]', box.isConnected ? box : document) || $('[role=status]', box); if (m) { m.hidden = false; m.textContent = text; m.tabIndex = -1; m.focus(); } });
    }));
  }

  // 30 Dec 2026: one Enquiries module for every way a client reaches Brickloop, filtered by type. A request can be of more
  // than one type (a site visit is also about a project). YES Test and True Cost requests are those sent from those pages,
  // which always carry the client's consent. Second opinions also have their own work screen (Second opinions).
  const ENQ_TYPES = [['general', 'General enquiry'], ['project', 'About a project'], ['requirements', 'Home requirements'], ['opinion', 'Second opinion'],
    ['brochure', 'Brochure, floor plans or price sheet'], ['tools', 'From the YES Test or True Cost'], ['eoi', 'EOI'], ['eoireq', 'EOI requested on the website'], ['eoinotify', 'Notify when EOIs open'], ['interest', 'Interest before launch'], ['launch', 'Upcoming launch interest'], ['service', 'Land or retail leasing']];
  // 1 Jan 2027 (defect resolution BL-04): two more kinds, kept apart from general launch interest and from EOI records.
  const EOI_REQ_TAG = 'EOI requested', EOI_NOTIFY_TAG = 'Notify when EOIs open';
  const INTEREST_TAG = 'Interest before launch'; // set by the register-interest form on EOI-stage projects (lead.js)
  const LAUNCH_TAG = 'Upcoming Launch Interest'; // 1 Jan 2027: launch alerts (lead.js), never an EOI until the buyer confirms afresh
  const TOOL_PAGE = /(^|[#/])(yes-test|true-cost)(\/|$)/;
  const enqTypes = r => {
    const pl = r.payload || {}, t = [];
    if (r.item === 'eoi') t.push('eoi', 'interest');
    else if (pl.open_items === INTEREST_TAG) t.push('interest');
    else if (pl.open_items === LAUNCH_TAG) t.push('launch');
    else if (pl.open_items === EOI_REQ_TAG) t.push('eoireq', 'interest');
    else if (pl.open_items === EOI_NOTIFY_TAG) t.push('eoinotify', 'interest');
    else if (r.kind === 'second_opinion' || pl.intent === 'second_opinion') t.push('opinion');
    else if (pl.intent === 'price') t.push('brochure');
    else if (pl.intent === 'shortlist' || r.kind === 'requirements' || pl.life_profile) t.push('requirements');
    else if (['land_acquisition', 'retail_leasing'].includes(pl.intent) || ['landowner', 'developer_mandate', 'commercial_owner', 'tenant_requirement'].includes(r.kind)) t.push('service');
    if (r.project_name && r.item !== 'eoi') t.push('project');
    if (TOOL_PAGE.test(String(pl.page || '')) || ['yes-test', 'true-cost'].includes(pl.source)) t.push('tools');
    if (!t.length) t.push('general');
    return t;
  };
  async function cEnq(box, openId, preset = '') {
    const [inb, adv, off] = await Promise.all([
      sb.from('advisor_inbox').select('*').order('created_at', { ascending: false }).limit(has('admin') ? 2000 : 300),
      has('admin') ? sb.from('user_roles').select('user_id, role').in('role', ['advisor', 'listings_editor', 'admin']) : Promise.resolve({ data: [] }),
      has('admin') ? sb.from('user_deactivations').select('user_id') : Promise.resolve({ data: [] }),
    ]);
    if (inb.error) { box.innerHTML = `<p>${esc(nice(inb.error))}</p>`; return; }
    const offIds = new Set(((off && off.data) || []).map(x => x.user_id));
    const rows = inb.data, advIds = [...new Set((adv.data || []).map(a => a.user_id))], pickIds = advIds.filter(a => !offIds.has(a));
    let names = {};
    if (advIds.length) { const { data } = await sb.from('profiles').select('id, full_name').in('id', advIds); names = Object.fromEntries((data || []).map(x => [x.id, x.full_name || x.id.slice(0, 8)])); }
    const kindOf = r => r.item === 'eoi' ? 'EOI' : KIND_NAME(r.kind, r.payload), advOf = r => r.assigned_advisor ? (names[r.assigned_advisor] || 'Advisor') : '';
    // BL-028: an enquiry may carry only a mobile or only an email. The inbox's email column needs the BL-028 database change.
    const mailOf = r => r.email || (r.payload || {}).email || '', acctOf = r => r.user_id ? 'Signed in' : 'Guest';
    const sts = [...new Set(rows.map(r => r.status))], kinds = [...new Set(rows.map(kindOf))];
    box.innerHTML = `<div class="crow"><p class="mute">${has('admin') ? 'Every enquiry from the website and signed-in clients.' : 'Enquiries assigned to you.'}</p>${has('admin') && rows.length ? '<button class="btn ghost" data-csv>Download shown as CSV</button>' : ''}</div>
      ${rows.length ? fbar('fe', 'Ref, name, mobile, email or home', [['type', 'Type', ENQ_TYPES], ['status', 'Status', sts.map(x => [x, STATUS[x] || x])], ['kind', 'Kind', kinds.map((x, i) => ['k' + i, x])],
        ['acct', 'Account', [['user', 'Signed in'], ['guest', 'Guest']]],
        ...(has('admin') ? [['adv', 'Assigned to', [['none', 'Not assigned'], ...advIds.map(a => [a, esc(names[a] || 'Team member')])]]] : [])]) : ''}
      <div class="ctable-wrap" tabindex="0" role="region" aria-label="Table, scrolls sideways on small screens"><table class="ct"><thead><tr><th>Ref</th><th>Kind</th><th>Home</th><th>Client</th><th>Status</th><th>Advisor</th><th>Received</th>${has('admin') ? '<th><span class="sr">Delete</span></th>' : ''}</tr></thead><tbody>
      ${rows.map(r => `<tr data-s="${srch(r.ref, r.full_name, r.phone, mailOf(r), r.project_name, kindOf(r))}" data-f-type="${enqTypes(r).join(' ')}" data-f-status="${esc(r.status)}" data-f-kind="k${kinds.indexOf(kindOf(r))}" data-f-acct="${r.user_id ? 'user' : 'guest'}" data-f-adv="${esc(r.assigned_advisor || 'none')}"><td><button class="lk" data-open="${r.id}">${esc(r.ref)}</button></td>${cell(esc(r.item === 'eoi' ? 'EOI' : KIND_NAME(r.kind, r.payload)))}${cell(esc(r.project_name || ''))}${cell(esc(r.full_name || 'No name given') + (r.phone ? '<br><span class="mute">' + esc(r.phone) + '</span>' : '') + (mailOf(r) ? '<br><span class="mute">' + esc(mailOf(r)) + '</span>' : '') + '<br><span class="mute">' + acctOf(r) + '</span>')}${cell(esc(STATUS[r.status] || r.status))}${cell(esc(r.assigned_advisor ? (names[r.assigned_advisor] || 'Assigned') : ''))}${cell(when(r.created_at))}${has('admin') ? `<td>${delBtn(r.item === 'eoi' ? 'eoi' : 'enquiry', r.id)}</td>` : ''}</tr>`).join('') || `<tr><td colspan="${has('admin') ? 8 : 7}" class="mute">Nothing yet.</td></tr>`}
      </tbody></table></div>${rows.length ? '' : '<p class="mute">No enquiries yet.</p>'}<p class="done" data-delmsg role="status" hidden></p><div id="cdetail"></div>`;
    if (rows.length) {
      if (preset && $('#fe-type', box)) $('#fe-type', box).value = preset;
      const shown = wireFilter(box, 'fe', 'enquiries'), byId = Object.fromEntries(rows.map(r => [r.id, r]));
      const b = $('[data-csv]', box);
      if (b) b.addEventListener('click', () => csv(`brickloop-enquiries-${today()}.csv`, ['Ref', 'Kind', 'Home', 'Client', 'Mobile', 'Email', 'Status', 'Advisor', 'Source', 'Campaign', 'Received'],
        shown().map(tr => byId[$('[data-open]', tr).dataset.open]).map(r => [r.ref, kindOf(r), r.project_name, r.full_name, r.phone, mailOf(r), STATUS[r.status] || r.status, advOf(r), r.source, campaignOf(r.payload), r.created_at])));
    }
    const open = async id => {
      const r = rows.find(x => x.id === id); if (!r) return;
      const isEoi = r.item === 'eoi';
      const [{ data: evs }, sync] = await Promise.all([
        sb.from('enquiry_events').select('*').eq(isEoi ? 'eoi_id' : 'brief_id', id).order('at'),
        // BL-028: CRM delivery status for this enquiry, read from the queue (Super Admin only, as the queue's row rules say)
        has('admin') ? sb.from('outbox').select('id, state, crm_lead_id, attempts, last_error, last_attempt_at, delivered_at').eq('source_id', id).order('id', { ascending: false }).limit(1) : Promise.resolve({ data: [] }),
      ]);
      const ob = ((sync && sync.data) || [])[0];
      const statuses = isEoi ? ['registered', 'sent_to_developer', 'verified', 'receipt_confirmed', 'readiness_call_done', 'launch_day', 'closed', 'not_interested', 'withdrawn'] : ['received', 'in_review', 'needs_info', 'matched', 'closed'];
      const d = $('#cdetail');
      d.innerHTML = `<div class="cpanel"><h2 class="h-m">${esc(r.ref)} · ${esc(isEoi ? 'EOI' : KIND_NAME(r.kind, r.payload))}</h2>
        <dl class="kv">${[['Client', r.full_name || 'No name given'], ['Mobile', r.phone], ['Email', mailOf(r)], ['Account', r.user_id ? 'Signed in when they sent it' : 'Guest, no account'], ['Assigned to', advOf(r) || (has('admin') ? 'Not assigned' : '')], ['Reach by', r.contact_channel], ['Best time', r.contact_time], ['Home', r.project_name], ['EOI type', r.eoi_type], ['Developer receipt', r.developer_receipt]].filter(x => x[1]).map(([k, x]) => `<div><dt>${k}</dt><dd>${esc(x)}</dd></div>`).join('')}
        ${payloadRows(r.payload).map(([k, x]) => `<div><dt>${esc(k)}</dt><dd>${esc(x)}</dd></div>`).join('')}</dl>
        ${sourceRows(r.payload).length ? `<h3 class="h-s">Where this enquiry came from</h3><dl class="kv">${sourceRows(r.payload).map(([k, x]) => `<div><dt>${esc(k)}</dt><dd>${esc(x)}</dd></div>`).join('')}</dl>` : ''}
        ${has('admin') ? `<h3 class="h-s">CRM</h3><p>${ob ? `<span class="tag ${esc(ob.state)}">${esc(SYNC[ob.state] || ob.state)}</span>${ob.crm_lead_id ? ' · CRM lead id ' + esc(ob.crm_lead_id) : ''}${ob.last_attempt_at ? ' · last tried ' + whenT(ob.last_attempt_at) : ''}${ob.last_error && ob.state !== 'delivered' ? '<br><span class="mute">' + esc(ob.last_error) + '</span>' : ''} <a class="lk" href="#/console/crm">Open the CRM queue</a>` : '<span class="mute">Not in the CRM queue.</span>'}</p>` : ''}
        <h3 class="h-s">Timeline</h3>
        <ol class="tl">${(evs || []).map(t => `<li><span>${whenT(t.at)}</span>${t.kind === 'assignment' ? 'Assigned to ' + esc(names[t.detail] || 'a team member') : esc(t.kind) + (t.detail ? ': ' + esc(t.detail) : '')}${t.visible_to_client ? ' <i class="mute">(client sees this)</i>' : ''}</li>`).join('') || '<li class="mute">No entries yet.</li>'}</ol>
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
        ${!isEoi && window.BLAssessConsole && (r.kind === 'second_opinion' || (r.payload || {}).intent === 'second_opinion') && (has('advisor') || has('approver')) ? `<p><a class="btn" href="#/console/opinions/${esc(id)}">Open the second opinion</a></p>` : ''}
        ${has('admin') ? `<form class="cform2" data-act="assign">${sel('cadv', 'Assign to', [['', 'Choose a team member'], ...pickIds.map(a => [a, names[a] || a.slice(0, 8)])], pickIds.includes(r.assigned_advisor) ? r.assigned_advisor : '')}<button class="btn" type="submit">Assign</button></form>` : ''}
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
    wireDelete(box, () => cEnq(box));
    if (openId) open(openId);
  }

  // Listing fields: key, label, kind, needed (1 to save, 2 before a real listing goes for approval or is published) and the
  // editor tab it lives on (30 Dec 2026).
  const LF = [
    ['name', 'Project name', 'text', 1, 'ess'], ['developer', 'Developer', 'text', 1, 'ess'], ['locality', 'Detailed location', 'text', 1, 'ess'],
    // 1 Jan 2027 (BL-07): the short location the cards show, for example Hoskote. The detailed wording stays on the project page.
    ['display_location', 'Short display location', 'short', 2, 'ess'],
    ['micro_market', 'Region', 'market', 1, 'ess'], ['home_type', 'Property type', 'type', 1, 'ess'], ['sales_stage', 'Project status', 'stage', 1, 'ess'],
    ['construction_status', 'Status wording on the page', 'text', 0, 'ess'], ['price_label', 'Price range or starting price', 'text', 2, 'ess'],
    ['configuration', 'Configurations', 'text', 2, 'ess'], ['possession', 'Possession timeline', 'text', 0, 'ess'],
    // 1 Jan 2027 (BL-02, BL-03): structured possession replaces the free text where the database has it.
    ['possession_status', 'Possession', 'poss', 2, 'ess'], ['rera_number', 'K-RERA number', 'text', 0, 'ess'],
    ['eoi_route', 'EOI type, for example Online, non-paid', 'text', 0, 'ess'],
    // 1 Jan 2027: the homepage collection (one per listing) and, inside First Look, the launch classification.
    ['homepage_collection', 'Homepage Collection', 'coll', 2, 'ess'], ['launch_classification', 'Launch Classification', 'launch', 0, 'ess'],
    ['suits', 'Ideal customer profile', 'area', 0, 'adv'],
    ['sources', 'Source references, one link per line', 'lines', 2, 'media'], ['checked_on', 'Last verified on', 'date', 2, 'rev'],
  ];
  // Property page detail (BL-020): shown on the public page only when filled in.
  const pinText = r => r.map_lat != null && r.map_lng != null ? `${r.map_lat}, ${r.map_lng}` : '';
  function detailFields(r) {
    const ta = (k, t, hint, val) => `<label class="inp ta"><span>${t}</span><textarea id="lf-${k}" rows="4" aria-describedby="lf-${k}-hint">${esc((val || []).join('\n'))}</textarea></label><p class="fine dk" id="lf-${k}-hint">${hint}</p>`;
    return `<fieldset class="eoiopt" id="lf-detail"><legend>Specifications, amenities and map</legend>
      <p class="fine dk">Optional. Public once the listing is published. Enter only what the developer states for this project; anything left blank is not shown.</p>
      ${ta('amenities', 'Amenities, one per line', 'For example Clubhouse. Up to 60 lines of 120 characters.', r.amenities)}
      ${ta('specifications', 'Specifications, one per line', 'For example Flooring: vitrified tiles. The words before a colon show as the label. Up to 60 lines of 240 characters.', r.specifications)}
      <label class="inp"><span>Map pin: latitude, longitude</span><input id="lf-pin" inputmode="decimal" placeholder="13.035542, 77.597022" aria-describedby="lf-pin-hint" value="${esc(pinText(r))}"></label>
      <p class="fine dk" id="lf-pin-hint">Copy it from the project's location in Google Maps. Leave blank to show the schematic map.</p>
    </fieldset>`;
  }
  function readDetail(f) {
    const lines = (k, max, len, name) => {
      const xs = $('#lf-' + k, f).value.split('\n').map(t => t.trim()).filter(Boolean);
      if (xs.length > max) throw Error(`Use at most ${max} ${name}.`);
      const long = xs.find(t => t.length > len);
      if (long) throw Error(`Keep each of the ${name} to ${len} characters: "${long.slice(0, 40)}…"`);
      return xs;
    };
    const out = { amenities: lines('amenities', 60, 120, 'amenities'), specifications: lines('specifications', 60, 240, 'specifications'), map_lat: null, map_lng: null };
    const pin = $('#lf-pin', f).value.trim();
    if (pin) {
      const m = /^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/.exec(pin);
      const la = m && +m[1], lo = m && +m[2];
      if (!m || la < 11.5 || la > 18.5 || lo < 74 || lo > 78.6) throw Error('Enter the map pin as latitude, longitude inside Karnataka, for example 13.035542, 77.597022.');
      out.map_lat = +la.toFixed(6); out.map_lng = +lo.toFixed(6);
    }
    return out;
  }
  const STAGES = [['pre_launch', 'Pre-launch'], ['new_launch', 'New launch'], ['under_construction', 'Under construction'], ['ready_to_move', 'Ready to move']];
  const EOI_STAGES = ['pre_launch', 'new_launch'];
  const stageName = k => (STAGES.find(x => x[0] === k) || [k, k || ''])[1];
  // One configuration ties each public reason to the same dated quote.
  function lifeFields(life) {
    const K = window.BLDiscoveryCore;
    if (!K) return '';
    const x = life || {};
    return `<fieldset class="eoiopt" id="lf-life"><legend>Life Profile</legend>
      <p class="fine dk">Optional. Choose one configuration. Everything here is public after publication. Tick only the answers your explanation supports. Clear all priorities to remove this home from matching.</p>
      <div class="lgrid">
        <label class="inp"><span>Configuration or plot</span><input id="life-unit" maxlength="100" value="${esc(x.unit || '')}"></label>
        <label class="inp"><span>Bedrooms (leave blank for plots)</span><input id="life-bhk" type="number" min="1" max="20" value="${x.bhk ?? ''}"></label>
        <label class="inp"><span>Verified all-in cost in ₹, including mandatory charges</span><input id="life-total" type="number" min="1" max="999999999999" value="${x.total ?? ''}"></label>
        <label class="inp"><span>Quote valid through</span><input id="life-until" type="date" value="${esc(x.until || '')}"></label>
      </div>
      <p class="fine dk">Leave cost and date blank if unconfirmed. An expired quote cannot establish a budget match.</p>
      ${K.PRIORITIES.map(({ id, label }) => {
        const tag = x.tags?.[id];
        return `<div data-priority="${id}">
          <label class="consent"><input type="checkbox" data-tag ${tag ? 'checked' : ''}><span>${label}</span></label>
          <div data-proof ${tag ? '' : 'hidden'}>
            <label class="inp ta"><span>Why this fits · ${label}</span><textarea rows="2" maxlength="320">${esc(tag?.reason || '')}</textarea></label>
            <div class="checks">${K.CONTEXT[id].options.map(([key, title]) =>
              `<label class="consent"><input type="checkbox" data-answer value="${key}" ${tag?.answers.includes(key) ? 'checked' : ''}><span>${title}</span></label>`).join('')}</div>
          </div></div>`;
      }).join('')}
    </fieldset>`;
  }
  function readLife(f) {
    const tags = {};
    for (const block of f.querySelectorAll('[data-priority]')) {
      if (!$('[data-tag]', block).checked) continue;
      const reason = $('textarea', block).value.trim();
      if (!reason) throw Error('Add a public reason for each selected priority.');
      const answers = Array.from(block.querySelectorAll('[data-answer]:checked'), x => x.value);
      tags[block.dataset.priority] = { reason, answers };
    }
    if (!Object.keys(tags).length) return null;
    const unit = $('#life-unit', f).value.trim(), until = $('#life-until', f).value || null;
    const number = id => {
      const input = $(id, f);
      if (!input.checkValidity()) throw Error('Check the bedroom count and all-in cost. Use whole numbers.');
      return input.value ? Number(input.value) : null;
    };
    const bhk = number('#life-bhk'), total = number('#life-total');
    if (!unit) throw Error('Name the configuration or plot these reasons describe.');
    if (!!total !== !!until) throw Error('Enter both cost and quote expiry or leave both blank.');
    return { unit, bhk, total, until, tags };
  }

  /* ================= Listings → Projects (30 Dec 2026 listing simplification) =================
     The table shows what a curated 8 to 15 project portfolio needs: project, developer, location, status, when it was last
     verified and last updated, and quick actions. The editor is five tabs (Essentials, Development, Advisory, Media and
     documents, Review and publish) over one form, so nothing typed is lost when moving between them. The lifecycle, the
     approvals and who may do what are unchanged: Draft → Under review → Published → Delisted. */
  // 1 Jan 2027 (BL-13): brochure and layout requests, one line per document, then the enquiries they came with.
  // Nothing here says a document was sent unless the delivery service confirmed it (Sent) or a team member recorded
  // sending it by hand. Failed sends can be retried; automatic sending needs the email service key (not set yet).
  async function cDocs(box, x) {
    box.innerHTML = '<div id="cdocs"><p class="mute">Loading…</p></div><div id="cdocs-enq"></div>';
    const docs = $('#cdocs', box);
    const draw = async notice => {
      const { data, error } = await sb.from('document_requests').select('id, project_id, doc_kind, availability, state, attempts, last_error, note, doc_version, created_at, sent_at, briefs(ref, contact_name, payload)').order('created_at', { ascending: false }).limit(300);
      if (error) { docs.innerHTML = ''; return; }
      const rows = data || [], open = rows.filter(r => ['pending', 'failed'].includes(r.state));
      const STATE = { pending: 'Waiting to be sent', sending: 'Sending', sent: 'Sent (confirmed by the email service)', failed: 'Not delivered', fulfilled_manually: 'Sent by hand', cancelled: 'Cancelled' };
      const AV = { available: 'Approved and available', via_advisor: 'Advisor to obtain', unavailable: 'Notify when available' };
      const pname = id => ((window.BLUI && window.BLUI.byId(id)) || {}).name || id || '';
      docs.innerHTML = `<div class="cpanel"><h2 class="h-s">Document requests</h2>
        <p class="mute">${open.length ? `${open.length} waiting. ` : 'Nothing waiting. '}Automatic sending is off until the email service is set up, so each request is sent by the team and recorded here.</p>
        ${rows.length ? `<div class="ctable-wrap" tabindex="0" role="region" aria-label="Document requests, scrolls sideways on small screens"><table class="ct"><thead><tr><th>Ref</th><th>Home</th><th>Document</th><th>Availability</th><th>Status</th><th>Requested</th><th></th></tr></thead><tbody>
          ${rows.map(r => `<tr><td>${esc((r.briefs || {}).ref || '')}<br><span class="mute">${esc((r.briefs || {}).contact_name || '')}${(r.briefs && r.briefs.payload && r.briefs.payload.email) ? ', ' + esc(r.briefs.payload.email) : ''}</span></td>
            <td>${esc(pname(r.project_id))}</td><td>${r.doc_kind === 'layout' ? 'Floor plans' : 'Brochure'}${r.doc_version ? `<br><span class="mute">${esc(r.doc_version)}</span>` : '<br><span class="mute">No approved file on record</span>'}</td>
            <td>${esc(AV[r.availability] || r.availability)}</td><td>${esc(STATE[r.state] || r.state)}${r.last_error ? `<br><span class="mute">${esc(r.last_error)}</span>` : ''}${r.note ? `<br><span class="mute">${esc(r.note)}</span>` : ''}</td>
            <td>${esc(when(r.created_at))}</td>
            <td><span class="ract">${['pending', 'failed'].includes(r.state) ? `<button class="lk" type="button" data-dsent="${r.id}">Mark sent by hand</button><button class="lk" type="button" data-dcancel="${r.id}">Cancel</button>` : ''}${r.state === 'failed' ? `<button class="lk" type="button" data-dretry="${r.id}">Retry</button>` : ''}</span></td></tr>`).join('')}
          </tbody></table></div>` : ''}
        <p class="done" role="status" ${notice ? '' : 'hidden'}>${esc(notice || '')}</p></div>`;
      const upd = async (id, row, done) => { const { error: er } = await sb.from('document_requests').update(row).eq('id', id); draw(er ? nice(er) : done); };
      $$('[data-dsent]', docs).forEach(b => b.addEventListener('click', () => { const note = prompt('How was it sent? For example: emailed from info@brickloop.co.in'); if (note === null) return; upd(b.dataset.dsent, { state: 'fulfilled_manually', note: note.trim().slice(0, 500) || null }, 'Recorded as sent by hand.'); }));
      $$('[data-dcancel]', docs).forEach(b => b.addEventListener('click', () => { if (confirm('Cancel this document request?')) upd(b.dataset.dcancel, { state: 'cancelled' }, 'Cancelled.'); }));
      $$('[data-dretry]', docs).forEach(b => b.addEventListener('click', () => upd(b.dataset.dretry, { state: 'pending' }, 'Queued again.')));
    };
    await Promise.all([draw(), cEnq($('#cdocs-enq', box), x, 'brochure')]);
  }
  const VERIFY_DAYS = 90;
  const ageDays = d => d ? Math.floor((Date.now() - new Date(String(d).slice(0, 10) + 'T00:00:00').getTime()) / 864e5) : Infinity;
  const srcList = r => (Array.isArray(r.sources) ? r.sources : []).filter(x => typeof x === 'string' && x.trim());
  // A real listing on its way to the site needs a source and a check within the last 90 days.
  const needsCheck = r => !r.is_sample && r.listing_state !== 'delisted' && (!srcList(r).length || ageDays(r.checked_on) > VERIFY_DAYS);
  const EDIT_TABS = [['ess', 'Essentials'], ['dev', 'Development'], ['adv', 'Advisory'], ['media', 'Media and documents'], ['rev', 'Review and publish']];
  const TAB_NAME = Object.fromEntries(EDIT_TABS);
  // What a listing still lacks before it can go to the site, from its saved row or from the form.
  const gapsOf = (v, real) => {
    // Fields from the 1 Jan 2027 database change: checked only where the listing (or the form) has them, so an older database still works.
    const NEW_COLS = ['homepage_collection', 'launch_classification', 'display_location', 'possession_status'];
    const out = [];
    // 31 Dec 2026 (Suraj): a project in its EOI stage (pre-launch) has no K-RERA registration and only an expected launch
    // price, so it needs that price but not configurations before it goes for approval.
    const pre = v.sales_stage === 'pre_launch';
    LF.forEach(([k, t, , req, tab]) => {
      const x = v[k], empty = Array.isArray(x) ? !x.length : x == null || String(x).trim() === '';
      if (pre && k === 'configuration') return;
      if (NEW_COLS.includes(k) && !(k in v)) return;
      if ((req === 1 || (req === 2 && real)) && empty) out.push([tab, 'Fill in ' + (pre && k === 'price_label' ? 'Expected launch price' : t.replace(/, one link per line$/, ''))]);
    });
    if ('homepage_collection' in v && v.homepage_collection === 'first_look' && !v.launch_classification) out.push(['ess', 'Choose a launch classification for First Look (Awaiting EOIs or Newly launched)']);
    // 1 Jan 2027 (BL-03): the stage and the possession agree before a listing goes to the site.
    if (real && 'possession_status' in v && v.possession_status && v.sales_stage && (v.possession_status === 'ready_to_move') !== (v.sales_stage === 'ready_to_move'))
      out.push(['ess', 'Stage and possession disagree: choose Ready to move for both, or for neither']);
    if ('possession_status' in v && v.possession_status === 'expected' && v._possOk === false) out.push(['ess', 'Enter the expected possession date, for example Jul 2032, 31/07/2032, Q4 2030 or 2032']);
    if (real && v.checked_on) {
      if (ageDays(v.checked_on) < 0) out.push(['rev', 'Last verified on cannot be in the future']);
      else if (ageDays(v.checked_on) > VERIFY_DAYS) out.push(['rev', `Verify the details again: the last check is more than ${VERIFY_DAYS} days old`]);
    }
    // In the order of the tabs, so the list reads top to bottom
    const at = k => EDIT_TABS.findIndex(x => x[0] === k);
    return out.sort((a, b) => at(a[0]) - at(b[0]));
  };
  const EDIT = { dirty: false };
  const DISCARD = 'You have unsaved changes to this listing. Leave without saving them?';
  const leaveOk = () => !EDIT.dirty || (confirm(DISCARD) && !(EDIT.dirty = false));
  addEventListener('beforeunload', e => { if (EDIT.dirty && location.hash.startsWith('#/console')) { e.preventDefault(); e.returnValue = ''; } });

  // 1 Jan 2027: the seven homepage collections (names from the database copy boot.js loaded, else data.js) and property types.
  const COLLS = () => (window.BL.homeCollections || []).slice().sort((a, b) => a.order - b.order);
  const collName = k => (COLLS().find(c => c.key === k) || {}).name || '';
  const LAUNCH_NAME = { eoi: 'Awaiting EOIs', newly_launched: 'Newly launched' };
  // 1 Jan 2027 (defect resolution): structured possession and the developer's EOI window.
  const POSS = [['', 'Choose'], ['expected', 'Expected possession'], ['ready_to_move', 'Ready to move'], ['not_confirmed', 'Not yet confirmed'], ['not_applicable', 'Not applicable (plots and land)']];
  const PREC_NAME = { day: 'exact date', month: 'month and year', quarter: 'quarter and year', year: 'year only' };
  const possText = r => { const P = window.BLPoss; if (!P || !r.possession_date) return ''; const d = r.possession_date, [y, m, dd] = d.split('-');
    return r.possession_precision === 'day' ? `${+dd}/${m}/${y}` : r.possession_precision === 'quarter' ? `Q${Math.ceil(+m / 3)} ${y}` : r.possession_precision === 'year' ? y : P.when({ date: d, precision: 'month' }, 'card'); };
  const phaseText = r => (Array.isArray(r.possession_phases) ? r.possession_phases : []).map(x => x && x.label ? `${x.label}: ${possText({ possession_date: x.date, possession_precision: x.precision })}` : '').filter(Boolean).join('\n');
  const EOI_STATE = [['not_open', 'Not open yet'], ['open', 'Open'], ['closed', 'Closed']];
  const DOC_AVAIL = [['', 'Not set: an advisor obtains it'], ['available', 'Approved and available'], ['via_advisor', 'Available through an advisor'], ['unavailable', 'Not available yet']];
  const SUBS = () => (window.BLUI && window.BLUI.SUBTYPES) || [];
  const LEGACY = { apartment: 'apartment', duplex: 'apartment', penthouse: 'apartment', independent_villa: 'villa', courtyard_villa: 'villa',
    row_villa: 'rowvilla', villament: 'villament', residential_plot: 'plot', villa_plot: 'plot', farmhouse: 'farm', managed_farmland: 'farm', weekend_home: 'farm' };
  const primaryOfSub = sub => (SUBS().find(([, , xs]) => xs.some(x => x[0] === sub)) || [])[0] || '';
  const subName = sub => (SUBS().flatMap(([, , xs]) => xs).find(x => x[0] === sub) || [])[1] || '';
  const uncategorised = r => !r.is_sample && r.listing_state === 'published' && 'homepage_collection' in r && !r.homepage_collection;

  async function cList(box, editId, notice = '', editTab = '') {
    EDIT.dirty = false;
    const [pj, ch, mq, rj, bq, nq, rq] = await Promise.all([
      sb.from('projects').select('*').order('updated_at', { ascending: false }),
      sb.from('project_changes').select('*').eq('state', 'submitted').order('submitted_at'),
      canMedia() ? sb.from('listing_media').select('project_id').eq('review_state', 'pending') : Promise.resolve({ data: [] }),
      // BL-028: changes a Super Admin did not approve in the last 30 days, with the reason
      sb.from('project_changes').select('*').eq('state', 'rejected').gte('reviewed_at', new Date(Date.now() - 30 * 864e5).toISOString()).limit(20).order('reviewed_at', { ascending: false }),
      // QA 23 Dec (BL-QA-006): the builder master. An older database without it gives an error: the Developer field stays free text.
      sb.from('builders').select('id, name, name_key').order('name'),
      // 30 Dec 2026: internal advisory notes, never public. An older database without the table gives an error: the field is hidden.
      sb.from('project_notes').select('project_id, notes, updated_at'),
      // 1 Jan 2027 (defect resolution): what needs a person's look. An older database without it gives an error: none shown.
      sb.rpc('listing_review_list'),
    ]);
    const builders = bq && !bq.error ? bq.data || [] : null;
    const notesOk = !!(nq && !nq.error), NOTES = Object.fromEntries((notesOk ? nq.data || [] : []).map(x => [x.project_id, x]));
    const bkey = t => String(t || '').trim().replace(/\s+/g, ' ').toLowerCase();
    // Files waiting for approval, per listing. An older database without the approval column gives an error: show none.
    const waiting = {};
    (mq.error ? [] : mq.data || []).forEach(m => { waiting[m.project_id] = (waiting[m.project_id] || 0) + 1; });
    if (pj.error) { box.innerHTML = `<p>${esc(nice(pj.error))}</p>`; return; }
    const rows = pj.data, canPub = has('approver');
    // BL-028: who sent a listing for approval, who approved or returned it, when and why. Names need the admin people list.
    const staffList = has('admin') ? await people() : [];
    const nameOf = id => !id ? '' : id === uid() ? 'you' : has('admin') ? whoName(id, staffList) : 'a team member';
    const mine = r => r.submitted_by && r.submitted_by === uid();
    const trail = r => {
      const t = [];
      if (r.listing_state === 'in_review' && r.submitted_by) t.push(`Sent for approval by ${nameOf(r.submitted_by)}, ${when(r.submitted_at)}`);
      if (r.listing_state === 'draft' && r.review_note && r.reviewed_by) t.push(`Returned by ${nameOf(r.reviewed_by)}, ${when(r.reviewed_at)}: ${r.review_note}`);
      if (r.listing_state === 'published' && (r.reviewed_by || r.published_by)) t.push(`Approved by ${nameOf(r.reviewed_by || r.published_by)}, ${when(r.reviewed_at || r.published_at)}${r.submitted_by ? ` · sent by ${nameOf(r.submitted_by)}` : ''}`);
      return t.map(x => '<br><span class="mute">' + esc(x) + '</span>').join('');
    };
    const rejected = rj && !rj.error ? rj.data || [] : [];
    const reviewItems = rq && !rq.error ? rq.data || [] : [];
    const reviewBy = reviewItems.reduce((a, x) => { (a[x.project_id] = a[x.project_id] || { name: x.name, state: x.listing_state, items: [] }).items.push(x); return a; }, {});
    const REVIEW_WORD = { possession: 'Possession', possession_overdue: 'Possession date passed', cover_image: 'Cover image', rera: 'K-RERA', display_location: 'Short location', eoi_window: 'EOI window' };
    // BL-028: the property page as visitors would see it, with approved media only, before anything is published
    const preview = async r => {
      if (!r) return;
      const U = window.BLUI;
      if (!U || !U.preview) return report('The preview is still loading. Try again in a moment.');
      const { data: media } = await sb.from('listing_media').select('*').eq('project_id', r.id).order('position');
      const ok = U.preview({ ...r, listing_media: (media || []).filter(m => !m.review_state || m.review_state === 'approved') });
      if (!ok) report('Refresh the page to preview this listing.');
    };
    const editable = r => (canPub && r.listing_state !== 'delisted') || r.listing_state === 'draft';
    const act = r => {
      const b = [];
      if (editable(r)) b.push(`<button class="lk" data-edit="${r.id}">Edit</button>`);
      else if (r.listing_state === 'published') b.push(`<button class="lk" data-prop="${r.id}">Propose a change</button>`);
      if (canMedia() && r.listing_state !== 'delisted') b.push(`<button class="lk" data-media="${r.id}">Photos and media${waiting[r.id] ? ` <span class="mrev pending">${waiting[r.id]} to approve</span>` : ''}</button>`);
      // BL-028: see the property page as visitors would before it is published
      b.push(r.listing_state === 'published' ? `<a class="lk" href="#home/${esc(r.id)}">View on site</a>` : `<button class="lk" data-preview="${r.id}">Preview</button>`);
      if (r.listing_state === 'draft') b.push(`<button class="lk" data-st="in_review" data-id="${r.id}">Send for approval</button>`);
      if (r.listing_state === 'in_review') {
        if (canPub) b.push(`<button class="lk" data-st="published" data-id="${r.id}">Approve and publish</button>`);
        b.push(mine(r) ? `<button class="lk" data-st="draft" data-id="${r.id}">Take back to draft</button>`
          : `<button class="lk" data-st="draft" data-ask="return" data-id="${r.id}">Return for corrections</button>`);
      }
      if (canPub && r.listing_state === 'delisted') b.push(`<button class="lk" data-st="draft" data-id="${r.id}">Restore as draft</button>`);
      if (canPub && r.listing_state === 'published') b.push(`<button class="lk" data-st="draft" data-ask="unpublish" data-id="${r.id}">Unpublish</button>`, `<button class="lk danger" data-st="delisted" data-id="${r.id}">Delist</button>`);
      if (has('admin')) b.push(`<button class="lk" data-hist="${r.id}">History</button>`);
      if (has('admin')) b.push(delBtn('listing', r.id, 'Delete for good'));
      // 29 Dec 2026: Edit and the listing's next step stay on the row, so a listing can always be moved on without opening a menu.
      const STEP = { draft: 'in_review', in_review: canPub ? 'published' : 'draft', delisted: 'draft' }[r.listing_state];
      const step = STEP && b.find(x => x.includes(`data-st="${STEP}"`));
      const edit = b.find(x => /data-(edit|prop)=/.test(x));
      const shown = [edit, step].filter(Boolean);
      if (!shown.length && b.length) shown.push(b[0]);
      const more = b.filter(x => !shown.includes(x)), flag = waiting[r.id] ? `<span class="rm-dot" aria-hidden="true"></span>` : '';
      const first = shown.map(x => x === step ? x.replace('class="lk"', 'class="lk next"') : x).join('');
      return `<span class="ract">${first}${more.length ? `<details class="rmenu"><summary aria-label="More actions for ${esc(r.name)}${waiting[r.id] ? ', media waiting for approval' : ''}">${ICO('dots')}${flag}</summary><div class="rm-list">${more.join('')}</div></details>` : ''}</span>`;
    };
    const verified = r => r.is_sample ? '<span class="mute">Sample</span>'
      : `${r.checked_on ? esc(when(r.checked_on)) : '<span class="mute">Not verified</span>'}${needsCheck(r) ? '<br><span class="tag warn">Needs verification</span>' : ''}`;
    const hasColl = rows.some(r => 'homepage_collection' in r), unc = rows.filter(uncategorised);
    const collCell = r => !('homepage_collection' in r) ? '' : r.homepage_collection
      ? esc(collName(r.homepage_collection) || r.homepage_collection) + (r.launch_classification ? `<br><span class="mute">${esc(LAUNCH_NAME[r.launch_classification] || '')}</span>` : '')
      : uncategorised(r) ? '<span class="tag warn">Needs a collection</span>' : '<span class="mute">Not chosen</span>';
    const reviewPanel = Object.keys(reviewBy).length ? `<div class="cpanel lreviews"><h2 class="h-s">Needs a look (${Object.keys(reviewBy).length} ${Object.keys(reviewBy).length === 1 ? 'listing' : 'listings'})</h2>
      <p class="fine dk">Found when the 1 Jan 2027 changes were applied, or since. Nothing here changes a listing by itself, and published listings stay published.</p>
      <ul class="chg">${Object.entries(reviewBy).map(([id, x]) => `<li><b>${esc(x.name)}</b> <span class="tag ${esc(x.state)}">${esc(LSTATE[x.state] || x.state)}</span>
        <ul>${x.items.map(i => `<li><b>${esc(REVIEW_WORD[i.issue] || i.issue)}:</b> ${esc(i.detail)}</li>`).join('')}</ul>
        ${rows.some(r => r.id === id && editable(r)) ? `<button class="lk" type="button" data-edit="${esc(id)}">Open</button>` : ''}</li>`).join('')}</ul></div>` : '';
    box.innerHTML = `${reviewPanel}${unc.length ? `<div class="cpanel"><p><b>${unc.length} published ${unc.length === 1 ? 'listing is' : 'listings are'} not in a homepage collection yet:</b> ${unc.map(r => esc(r.name)).join(', ')}. ${unc.length === 1 ? 'It shows' : 'They show'} only under All homes until a Super Admin picks a collection with Edit.</p></div>` : ''}
      <div class="crow"><p class="mute">${rows.length} ${rows.length === 1 ? 'listing' : 'listings'}. Add a draft, fill in its tabs, preview it and send it for approval. Only a Super Admin can publish, unpublish, feature or delist.</p>${has('listings_editor') ? '<button class="btn" data-new>Add project</button>' : ''}</div>
      ${canPub && (ch.data || []).length ? `<div class="cpanel"><h2 class="h-s">Changes waiting for approval</h2><ul class="chg">${ch.data.map(c => `<li><b>${esc((rows.find(r => r.id === c.project_id) || {}).name || c.project_id)}</b> <span class="mute">${esc(Object.entries(c.proposed).map(([k, x]) => k.replace(/_/g, ' ') + ': ' + (k === 'sales_stage' ? stageName(x) : x)).join(' · '))}${c.reason ? ' · ' + esc(c.reason) : ''}</span> <span class="mute">· sent ${when(c.submitted_at)}</span> <button class="lk" data-rv="1" data-id="${c.id}">Approve</button> <button class="lk" data-rv="0" data-id="${c.id}">Reject</button></li>`).join('')}</ul></div>` : ''}
      ${rejected.length ? `<div class="cpanel"><h2 class="h-s">Changes not approved in the last 30 days</h2><ul class="chg">${rejected.map(c => `<li><b>${esc((rows.find(r => r.id === c.project_id) || {}).name || c.project_id)}</b> <span class="mute">${esc(Object.keys(c.proposed || {}).map(k => k.replace(/_/g, ' ')).join(', '))} · ${when(c.reviewed_at)}${c.review_note ? ' · Reason: ' + esc(c.review_note) : ''}</span></li>`).join('')}</ul></div>` : ''}
      ${fbar('fl', 'Project, developer or area', [['state', 'Status', Object.entries(LSTATE)], ...(hasColl ? [['coll', 'Collection', [...COLLS().map(c => [c.key, c.name]), ['none', 'Not in a collection']]]] : []), ['check', 'Verification', [['need', 'Needs verification'], ['ok', 'Verified']]], ['sample', 'Data', [['sample', 'Samples'], ['real', 'Real listings']]]])}
      <div class="ctable-wrap" tabindex="0" role="region" aria-label="Table, scrolls sideways on small screens"><table class="ct"><thead><tr><th>Project</th><th>Developer</th><th>Location</th>${hasColl ? '<th>Collection</th>' : ''}<th>Status</th><th>Last verified</th><th>Last updated</th><th>Actions</th></tr></thead><tbody>
      ${rows.map(r => `<tr data-s="${srch(r.name, r.developer, r.locality, r.micro_market, r.id)}" data-f-state="${esc(r.listing_state)}"${hasColl ? ` data-f-coll="${esc(r.homepage_collection || 'none')}"` : ''} data-f-check="${needsCheck(r) ? 'need' : r.is_sample ? '' : 'ok'}" data-f-sample="${r.is_sample ? 'sample' : 'real'}"><td><b>${esc(r.name)}</b>${r.is_sample ? ' <span class="label">Sample</span>' : ''}${r.featured ? `<br><span class="mute">Featured · position ${esc(r.featured_order || 'not set')}</span>` : ''}</td>${cell(esc(r.developer || ''))}${cell(esc(r.locality) + '<br><span class="mute">' + esc(r.micro_market) + '</span>')}${hasColl ? cell(collCell(r)) : ''}${cell('<span class="tag ' + r.listing_state + '">' + esc(LSTATE[r.listing_state] || r.listing_state) + '</span>' + (r.delist_reason && r.listing_state === 'delisted' ? '<br><span class="mute">' + esc(r.delist_reason) + '</span>' : '') + trail(r))}${cell(verified(r))}${cell(when(r.updated_at))}<td class="acts">${act(r)}</td></tr>`).join('')}
      </tbody></table></div><div id="cdetail"></div><p class="done" id="clmsg" data-delmsg role="status" hidden></p>`;
    const msg = $('#clmsg');
    const report = text => { msg.hidden = false; msg.textContent = text; msg.tabIndex = -1; msg.focus(); };
    if (notice) report(notice);
    wireDelete(box, () => cList(box));
    if (ch.error && canPub) report('Change requests could not be loaded. Refresh to retry.');
    wireFilter(box, 'fl', 'listings');

    /* ---------- The five-tab editor ---------- */
    const editor = (r, startTab = 'ess') => {
      if (!leaveOk()) return;
      const d = $('#cdetail'), isNew = !r;
      r = r || { listing_state: 'draft', is_sample: false, accepts_enquiries: true, eoi_open: false, sales_stage: '', sources: [] };
      // A column is offered only once the database has it, so an older database still saves (BL-019, BL-020, 23 and 30 Dec).
      const present = k => isNew ? rows.some(x => k in x) : k in r;
      const canFeature = has('admin') && present('featured');
      const hasDetail = present('amenities'), hasNotes = present('selection_reason'), hasDev = present('development');
      const hasSuits = present('suits'), hasSize = present('carpet_sqft_min');
      const hasSub = present('property_subtype'), hasColl = present('homepage_collection');
      const hasPoss = present('possession_status'), hasEoiWin = present('developer_eoi_status'), hasDocs = present('brochure_availability'), hasResearch = present('research');
      const RS = (r.research && typeof r.research === 'object') ? r.research : {};
      const D = (r.development && typeof r.development === 'object') ? r.development : {};
      const note0 = (NOTES[r.id] || {}).notes || '';
      const mk = req => req === 1 ? ' <abbr class="req" title="Needed to save">*</abbr>' : req === 2 ? ' <abbr class="req2" title="Needed before a real listing goes for approval">†</abbr>' : ' <i class="opt">Optional</i>';
      const inp = ([k, t, ty, req]) => {
        const val = r[k] == null ? '' : r[k];
        if (ty === 'market') return sel('lf-' + k, t + mk(req), [['', 'Choose'], ...window.BL.markets.map(m => [m, m])], val);
        // 1 Jan 2027: property type and subtype, two separate choices; the subtype sets the older project type (kept hidden).
        if (ty === 'type' && hasSub) {
          const sub = r.property_subtype || '', prim = primaryOfSub(sub) || ({ villa: 'villa', rowvilla: 'villa', villament: 'villa' }[val] || val || '');
          return `${sel('lf-ptype', 'Property type' + mk(1), [['', 'Choose'], ...SUBS().map(([p, n]) => [p, n])], prim)}
            ${sel('lf-property_subtype', 'Subtype' + mk(1), [['', 'Choose'], ...((SUBS().find(x => x[0] === prim) || [, , []])[2])], sub)}
            <input type="hidden" id="lf-${k}" value="${esc(val)}">`;
        }
        if (ty === 'type') return sel('lf-' + k, t + mk(req), [['', 'Choose'], ...Object.entries(single)], val);
        if (ty === 'coll') return hasColl ? `${sel('lf-' + k, t + mk(req), [['', 'Not in a collection yet'], ...COLLS().map(c => [c.key, c.name])], val)}` : '';
        if (ty === 'launch') return hasColl ? `<div id="lf-launch-box">${sel('lf-' + k, t + mk(0), [['', 'Choose'], ['eoi', 'Awaiting official EOIs'], ['newly_launched', 'Newly launched']], val)}</div>` : '';
        if (ty === 'short') return hasPoss ? `<label class="inp"><span>${t}${mk(req)}</span><input id="lf-${k}" maxlength="40" placeholder="For example Hoskote" aria-describedby="lf-short-hint" value="${esc(val)}"></label><p class="fine dk" id="lf-short-hint">One or two words for the cards, with no commas. Cards show it with the region: Hoskote · East Bengaluru.</p>` : '';
        if (ty === 'poss') return hasPoss ? `<fieldset class="eoiopt lposs"><legend>Possession${mk(req)}</legend><div class="lgrid">
            ${sel('lf-' + k, 'Status', POSS, val)}
            <label class="inp" id="lf-poss-when-box"><span>Expected possession date</span><input id="lf-poss-when" autocomplete="off" placeholder="Jul 2032, 31/07/2032, Q4 2030 or 2032" aria-describedby="lf-poss-read" value="${esc(possText(r))}"></label></div>
            <p class="fine dk" id="lf-poss-read" aria-live="polite"></p>
            <label class="inp ta"><span>Phase timelines, one per line <i class="opt">Optional</i></span><textarea id="lf-poss-phases" rows="2" placeholder="Phase 1 (Wings 1 &amp; 2): 31/07/2032" aria-describedby="lf-phase-hint">${esc(phaseText(r))}</textarea></label>
            <p class="fine dk" id="lf-phase-hint">Only when phases hand over at different times. The site lists each phase on the project page.</p>
            ${has('admin') ? `<label class="consent"><input type="checkbox" id="lf-poss-reg" ${r.possession_registered ? 'checked' : ''}><span>The exact date is the K-RERA registered possession date (checked on K-RERA)</span></label>` : r.possession_registered ? '<p class="fine dk">Marked as the K-RERA registered date by a Super Admin.</p>' : ''}
            ${r.possession_review ? `<div class="lreview"><p><b>Needs a look:</b> ${esc(r.possession_review)}</p><p class="fine dk">Earlier text: ${esc(r.possession_legacy || r.possession || 'none')}</p><label class="consent"><input type="checkbox" id="lf-poss-ok"><span>I have checked the possession fields</span></label></div>` : ''}
            <p class="fine dk">Ready to move only when the project is ready and the stage says so. A passed date never makes a home ready: it is flagged for you to check instead.</p></fieldset>` : '';
        if (ty === 'stage') return sel('lf-' + k, t + mk(req), [['', 'Choose'], ...STAGES], val);
        if (k === 'possession' && hasPoss) return '';
        if (ty === 'lines') return `<label class="inp ta"><span>${t}${mk(req)}</span><textarea id="lf-${k}" rows="3">${esc((val || []).join('\n'))}</textarea></label>`;
        if (ty === 'area') return `<label class="inp ta"><span>${t}${mk(req)}</span><textarea id="lf-${k}" rows="3" maxlength="600">${esc(val)}</textarea></label>`;
        // BL-QA-006: type to search the builder list; a name not on it is added to the list once, after a check.
        if (k === 'developer' && builders) return `<label class="inp"><span>${t}${mk(req)}</span><input id="lf-${k}" list="lf-builders" autocomplete="off" aria-describedby="lf-dev-hint" value="${esc(val)}"></label>
          <datalist id="lf-builders">${builders.map(b => `<option value="${esc(b.name)}"></option>`).join('')}</datalist>
          <p class="fine dk" id="lf-dev-hint">Pick from the developer list. A new name is added to the list when you save.</p>`;
        return `<label class="inp"><span>${t}${mk(req)}</span><input id="lf-${k}" type="${ty === 'date' ? 'date' : 'text'}" value="${esc(val)}"></label>`;
      };
      const field = k => inp(LF.find(x => x[0] === k));
      const dtext = (k, t, ph) => `<label class="inp"><span>${t}${mk(0)}</span><input id="ld-${k}" maxlength="120" placeholder="${esc(ph)}" value="${esc(D[k] || '')}"></label>`;
      const dlist = (k, t, hint) => `<label class="inp ta"><span>${t}, one per line${mk(0)}</span><textarea id="ld-${k}" rows="3" aria-describedby="ld-${k}-hint">${esc((Array.isArray(D[k]) ? D[k] : []).join('\n'))}</textarea></label><p class="fine dk" id="ld-${k}-hint">${hint} Up to 20 lines of 120 characters.</p>`;
      const ro = (t, x) => `<div class="inp ro"><span>${t}</span><p>${x ? esc(x) : '<span class="mute">Not written yet</span>'}</p></div>`;
      const panel = (k, html) => `<div class="ltp" role="tabpanel" id="lp-${k}" aria-labelledby="lt-${k}" tabindex="0" hidden>${html}</div>`;
      const stateTag = isNew ? '<span class="tag draft">New draft</span>' : `<span class="tag ${r.listing_state}">${esc(LSTATE[r.listing_state] || r.listing_state)}</span>`;
      d.innerHTML = `<section class="cpanel lform lfx" aria-labelledby="lf-h">
        <div class="crow"><h2 class="h-m" id="lf-h">${isNew ? 'New listing' : esc(r.name)}</h2>${stateTag}<button class="lk" type="button" data-close>Close</button></div>
        <div class="ltabs" role="tablist" aria-label="Listing sections">${EDIT_TABS.map(([k, t], i) => `<button type="button" role="tab" id="lt-${k}" aria-controls="lp-${k}" aria-selected="false" tabindex="-1" data-tab="${k}"><span>${i + 1}. ${t}</span><i class="lt-err" hidden></i></button>`).join('')}</div>
        <p class="fine dk lf-key"><abbr class="req">*</abbr> needed to save a draft. <abbr class="req2">†</abbr> needed before a real listing is sent for approval or published. Leave blank what is not confirmed: the site then says Not yet confirmed.</p>
        <form id="lf-form" class="lform" novalidate>
        ${panel('ess', `<div class="lgrid">${['name', 'developer', 'display_location', 'locality', 'micro_market', 'home_type', 'sales_stage', 'construction_status', 'price_label', 'configuration', 'possession', 'rera_number'].map(field).join('')}</div>
          ${field('possession_status')}
          ${hasEoiWin ? `<fieldset class="eoiopt"><legend>K-RERA registration</legend>
            ${has('admin') ? `<label class="consent"><input type="checkbox" id="lf-rera-ok" ${r.rera_verified_on ? 'checked' : ''}><span>I have checked this K-RERA number on the Karnataka RERA website${r.rera_verified_on ? ` (verified ${esc(when(r.rera_verified_on))})` : ''}</span></label>
              <label class="inp"><span>Registration not needed, because <i class="opt">Optional</i></span><input id="lf-rera-exempt" maxlength="300" value="${esc(r.rera_exempt_reason || '')}" placeholder="Only where K-RERA registration is not required"></label>`
            : `<p class="fine dk">${r.rera_verified_on ? 'Verified by a Super Admin on ' + esc(when(r.rera_verified_on)) + '.' : 'Not verified yet. A Super Admin checks the number on K-RERA before the listing is published.'}</p>`}
            <p class="fine dk">A new listing is published only once its K-RERA registration is verified. Changing the number clears the verification.</p></fieldset>` : ''}
          ${hasColl ? `<fieldset class="eoiopt"><legend>Homepage</legend><div class="lgrid">${field('homepage_collection')}${field('launch_classification')}</div>
            <p class="fine dk" id="lf-coll-hint">Each published home sits in exactly one collection on the homepage. Moving it removes it from the old one. First Look needs a launch classification: Awaiting official EOIs offers "Notify me when EOIs open"; Newly launched stays until you change it. The classification never opens EOIs by itself: that needs the official EOI window below. ${has('approver') ? '' : 'Only a Super Admin can change the collection of a published home.'}</p></fieldset>` : ''}
          <p class="fine dk" id="lf-pre-hint" hidden>EOI stage: there is no K-RERA registration yet, so the site shows only the expected launch price, marked Expected, and visitors can register their interest. At launch, change the status, add the K-RERA number and the launch price, and follow up everyone who registered interest.</p>
          <p class="fine dk">Write the price as the developer states a range or starting price, for example ₹1.6 Cr to ₹2.4 Cr. The site always calls it indicative.</p>
          <div class="checks">
            <label class="consent"><input type="checkbox" id="lf-accepts_enquiries" ${r.accepts_enquiries ? 'checked' : ''}><span>Taking enquiries</span></label>
            <label class="consent"><input type="checkbox" id="lf-is_sample" ${r.is_sample ? 'checked' : ''}><span>This is an invented sample</span></label>
          </div>
          <fieldset class="eoiopt"><legend>${hasEoiWin ? 'Official developer EOIs' : 'Expressions of interest'}</legend>
            ${hasEoiWin ? `<div class="lgrid">${sel('lf-eoi-state', 'Developer EOI status', EOI_STATE, r.developer_eoi_status || 'not_open')}
              <label class="inp"><span>EOIs open on <i class="opt">Optional</i></span><input id="lf-eoi-opens" type="date" value="${esc(r.eoi_opens_on || '')}"></label>
              <label class="inp"><span>EOIs close on <i class="opt">Optional</i></span><input id="lf-eoi-closes" type="date" value="${esc(r.eoi_closes_on || '')}"></label>
              ${field('eoi_route')}</div>
              ${has('admin') ? `<label class="consent"><input type="checkbox" id="lf-eoi-ok" ${r.eoi_approved_at ? 'checked' : ''}><span>Approve official EOI requests for this window</span></label>` : `<p class="fine dk">${r.eoi_approved_at ? 'Approved by a Super Admin.' : 'A Super Admin approves official EOI requests.'}</p>`}
              <p class="fine dk" id="lf-eoi-hint">The site says "Accepting EOIs now" and takes EOI requests only while the listing is published, its K-RERA registration is verified, the developer's window is open, a Super Admin has approved it, and today is inside the dates. Moving the dates or closing the window needs a new approval. Notify-me requests and launch alerts are never turned into EOIs.</p>`
            : `<label class="consent"><input type="checkbox" id="lf-eoi_open" aria-describedby="lf-eoi-hint" ${r.eoi_open && EOI_STAGES.includes(r.sales_stage) ? 'checked' : ''}><span>Taking EOIs</span></label>
            <p class="fine dk" id="lf-eoi-hint"></p>
            <div class="lgrid">${field('eoi_route')}</div>`}
          </fieldset>`)}
        ${panel('dev', `${hasDev ? `<fieldset class="eoiopt"><legend>The development</legend><p class="fine dk">As the developer states it. Public once the listing is published.</p>
            <div class="lgrid">${dtext('extent', 'Project extent', 'For example 7.5 acres')}${dtext('towers', 'Towers', 'For example 4 towers')}${dtext('floors', 'Floors', 'For example G+24')}
            ${dtext('total_homes', 'Total homes', 'For example 612 homes')}${dtext('density', 'Density', 'For example 82 homes per acre')}${dtext('open_space', 'Open space', 'For example 75% open space')}</div></fieldset>` : '<p class="fine dk">The development fields need the 30 Dec database change.</p>'}
          ${hasSize ? `<fieldset class="eoiopt"><legend>Configuration sizes</legend><div class="lgrid">
            <label class="inp"><span>Smallest carpet area in sq ft${mk(0)}</span><input id="lf-carpet_sqft_min" type="number" min="50" max="100000" step="1" inputmode="numeric" value="${esc(r.carpet_sqft_min ?? '')}"></label>
            <label class="inp"><span>Largest carpet area in sq ft${mk(0)}</span><input id="lf-carpet_sqft_max" type="number" min="50" max="100000" step="1" inputmode="numeric" value="${esc(r.carpet_sqft_max ?? '')}"></label></div></fieldset>` : ''}
          ${hasDetail ? detailFields(r) : ''}
          ${hasDev ? `<fieldset class="eoiopt"><legend>The neighbourhood</legend>${dlist('connectivity', 'Connectivity', 'For example Hebbal metro station, 2.1 km.')}${dlist('work_hubs', 'Employment corridors', 'For example Manyata Tech Park, 6 km.')}${dlist('social', 'Schools, hospitals and daily needs', 'For example Aster CMI Hospital, 4 km.')}</fieldset>` : ''}`)}
        ${panel('adv', `${hasNotes ? (has('admin')
            ? `<label class="inp ta"><span>Why we selected it${mk(0)}</span><textarea id="lf-selection_reason" rows="3" maxlength="400" aria-describedby="lf-notes-hint lf-why-count">${esc(r.selection_reason || '')}</textarea></label>
               <p class="fine dk" id="lf-why-count" aria-live="polite"></p>
               <label class="inp ta"><span>What you should consider${mk(0)}</span><textarea id="lf-selection_compromise" rows="3" maxlength="400" aria-describedby="lf-notes-hint">${esc(r.selection_compromise || '')}</textarea></label>
               <p class="fine dk" id="lf-notes-hint">Public on the project page. Write for a buyer: about 30 to 50 words on why, and the genuine compromises, in plain words. Every claim backed by the sources; no superlatives or predictions of price rises. Only a Super Admin can change them.</p>`
            : ro('Why we selected it', r.selection_reason) + ro('What you should consider', r.selection_compromise) + '<p class="fine dk">Only a Super Admin writes these two notes.</p>') : ''}
          ${hasResearch ? `<fieldset class="eoiopt"><legend>Detailed supporting research</legend><p class="fine dk">Public, in closed sections under The neighbourhood. One point per line, each with its source in Sources. Connectivity and employment corridors are on Development.</p>
            ${[['infrastructure', 'Infrastructure'], ['surroundings', 'Surrounding development'], ['market', 'Market considerations']].map(([k, t]) => `<label class="inp ta"><span>${t}, one per line${mk(0)}</span><textarea id="lr-${k}" rows="3">${esc((Array.isArray(RS[k]) ? RS[k] : []).join('\n'))}</textarea></label>`).join('')}
            <p class="fine dk">Up to 12 lines of 300 characters each.</p></fieldset>` : ''}
          ${hasDev ? `<label class="inp ta"><span>More reasons we selected it, one per line${mk(0)}</span><textarea id="lf-strengths" rows="4" aria-describedby="lf-str-hint">${esc((Array.isArray(r.strengths) ? r.strengths : []).join('\n'))}</textarea></label><p class="fine dk" id="lf-str-hint">Public. Up to 8 lines of 200 characters, each one you can back with a source.</p>` : ''}
          ${hasSuits ? field('suits') : ''}
          ${notesOk ? `<label class="inp ta"><span>Internal advisory notes${mk(0)}</span><textarea id="lf-notes" rows="4" maxlength="4000" aria-describedby="lf-int-hint">${esc(note0)}</textarea></label><p class="fine dk" id="lf-int-hint">Never shown on the site. Seen only by the team working on listings.</p>` : ''}
          ${isNew || 'life_profile' in r
            ? lifeFields(r.life_profile ?? (r.is_sample && L.find(l => l.sample && l.id === r.id && l.name === r.name)?.life))
            : '<p class="fine dk">Life Profile storage is not available yet.</p>'}`)}
        ${panel('media', `${hasDocs ? `<fieldset class="eoiopt"><legend>Brochure and layouts on the project page</legend><div class="lgrid">
            ${sel('lf-bro-avail', 'Brochure', DOC_AVAIL, r.brochure_availability || '')}${sel('lf-lay-avail', 'Floor plans and layouts', DOC_AVAIL, r.layout_availability || '')}</div>
            <p class="fine dk">Approved and available: "Email me the brochure". Through an advisor: "Request brochure", and the team gets it. Not available: "Notify me when available". Documents are always sent by email, never linked. Requests are listed under Enquiries, Brochure requests.</p></fieldset>` : ''}
          ${field('sources')}<p class="fine dk">The developer's own pages, the K-RERA page or the documents the details come from.</p>`)}
        ${panel('rev', `<div class="lgrid">${field('checked_on')}</div><p class="fine dk">The day someone last checked these details against the sources. A real listing needs a check within the last ${VERIFY_DAYS} days before it goes for approval or is published.</p>
          <div class="lcheck" id="lf-check" aria-live="polite"></div>
          <div class="lcheck" id="lf-ready" aria-live="polite"></div>
          ${canFeature ? `<fieldset class="eoiopt"><legend>Featured on the site</legend>
            <label class="consent"><input type="checkbox" id="lf-featured" aria-describedby="lf-feat-hint" ${r.featured ? 'checked' : ''}><span>Featured</span></label>
            <div class="lgrid"><label class="inp"><span>Position among featured homes, 1 shows first</span><input id="lf-featured_order" type="number" min="1" max="999" step="1" inputmode="numeric" value="${esc(r.featured_order ?? '')}"></label></div>
            <p class="fine dk" id="lf-feat-hint">Featured homes come first on Homes, in this order, while the listing is published. Delisting a home takes it off the featured list.</p>
          </fieldset>` : ''}
          ${isNew ? '' : `<div class="lstep"><h3 class="h-s">Preview and status</h3><p class="mute">${esc(LSTATE[r.listing_state] || r.listing_state)}${trail(r).replace(/<br>/g, ' ')}</p><div class="ract">
            ${r.listing_state === 'published' ? `<a class="lk" href="#home/${esc(r.id)}">View on site</a>` : `<button class="lk" type="button" data-preview="${r.id}">Preview the customer page</button>`}
            ${r.listing_state === 'in_review' && canPub ? `<button class="lk next" type="button" data-st="published" data-id="${r.id}">Approve and publish</button>` : ''}
            ${r.listing_state === 'in_review' ? (mine(r) ? `<button class="lk" type="button" data-st="draft" data-id="${r.id}">Take back to draft</button>` : `<button class="lk" type="button" data-st="draft" data-ask="return" data-id="${r.id}">Return for corrections</button>`) : ''}
            ${r.listing_state === 'published' && canPub ? `<button class="lk" type="button" data-st="draft" data-ask="unpublish" data-id="${r.id}">Unpublish</button><button class="lk danger" type="button" data-st="delisted" data-id="${r.id}">Delist</button>` : ''}
            ${has('admin') ? `<button class="lk" type="button" data-hist="${r.id}">History</button>` : ''}</div>
            <p class="fine dk">Publishing, unpublishing and delisting use the saved listing. Save your changes first.</p></div>`}`)}
        </form>
        <div class="ltp lf-media" id="lf-mediabox" hidden></div>
        <div class="lform-acts">${isNew || r.listing_state === 'draft' ? `<button class="btn ghost" type="submit" form="lf-form">${isNew ? 'Save as draft' : 'Save draft'}</button> <button class="btn" type="submit" form="lf-form" data-send="1">Save and send for approval</button>` : `<button class="btn" type="submit" form="lf-form">Save changes</button>`} <button class="lk" type="button" data-cancel>Cancel</button></div>
        <p class="done" role="status" hidden></p></section>`;
      const f = $('#lf-form', d), m = $('.done', d), tabBtns = $$('[role=tab]', d);
      let cur = '';
      // Completeness, from what is in the form now
      const formValues = () => {
        const v = {};
        LF.forEach(([k, , ty]) => { const el = $('#lf-' + k, f); if (!el) return; const x = el.value.trim(); v[k] = ty === 'lines' ? x.split('\n').map(t => t.trim()).filter(Boolean) : x; });
        return v;
      };
      const drawCheck = () => {
        const box2 = $('#lf-check', d); if (!box2) return;
        const real = !$('#lf-is_sample', f).checked, fv = formValues();
        if ('possession_status' in fv) fv._possOk = possRead().ok;
        const gaps = gapsOf(fv, real);
        box2.innerHTML = `<h3 class="h-s">Listing completeness</h3>${gaps.length
          ? `<p class="mute">${real ? 'Before this listing can be sent for approval or published:' : 'Before this sample can be saved:'}</p><ul class="lgaps">${gaps.map(([tab, t]) => `<li><button class="lk" type="button" data-go="${tab}">${esc(TAB_NAME[tab])}</button> ${esc(t)}</li>`).join('')}</ul>`
          : `<p class="lok-l">Everything needed is filled in.${real ? '' : ' This is a sample, so it shows on the site with a Sample label.'}</p>`}`;
        $$('[data-go]', box2).forEach(b => b.addEventListener('click', () => show(b.dataset.go, true)));
      };
      // 1 Jan 2027: what the possession date field reads as, said back as the editor types (the same reading as the site).
      const possRead = () => {
        const P = window.BLPoss, stSel = $('#lf-possession_status', f), w = $('#lf-poss-when', f), out = $('#lf-poss-read', f);
        if (!P || !stSel || !w) return { ok: true };
        const box3 = $('#lf-poss-when-box', f); box3.hidden = stSel.value !== 'expected';
        if (stSel.value !== 'expected') { out.textContent = ''; return { ok: true }; }
        const x = P.parse(w.value, 'under_construction');
        const ok = x.status === 'expected' && !!x.date;
        out.textContent = !w.value.trim() ? 'Enter the date as the developer or K-RERA states it.' : ok ? `Reads as ${P.when(x, x.precision === 'day' ? 'exact' : 'overview')} (${PREC_NAME[x.precision]}). Cards show ${P.when(x, 'card')}.` : 'Not understood. Use for example Jul 2032, 31/07/2032, Q4 2030 or 2032.';
        return { ok, x };
      };
      if ($('#lf-poss-when', f)) { ['input', 'change'].forEach(ev => { $('#lf-poss-when', f).addEventListener(ev, possRead); $('#lf-possession_status', f).addEventListener(ev, possRead); }); possRead(); }
      const whyCount = () => { const t = $('#lf-selection_reason', f), c = $('#lf-why-count', f); if (!t || !c) return; const n = t.value.trim() ? t.value.trim().split(/\s+/).length : 0; c.textContent = n ? `${n} words${n > 60 ? ': shorter reads better, aim for 30 to 50' : ''}` : ''; };
      if ($('#lf-selection_reason', f)) { $('#lf-selection_reason', f).addEventListener('input', whyCount); whyCount(); }
      // Publication readiness (section 14): cover image, K-RERA, possession and EOI, from the saved listing.
      let coverN = null;
      const drawReady = async () => {
        const box4 = $('#lf-ready', d); if (!box4 || isNew || r.is_sample) return;
        if (coverN === null) { const q = await sb.from('listing_media').select('id', { count: 'exact', head: true }).eq('project_id', r.id).in('kind', ['photo', 'render', 'brickloop_render']).eq('review_state', 'approved'); coverN = q.error ? -1 : q.count || 0; }
        const items = [
          ['Approved cover image', coverN > 0, coverN < 0 ? 'Could not check.' : 'Add an image on Media and documents; a Super Admin approves it.'],
          hasEoiWin ? ['K-RERA registration verified', !!r.rera_verified_on || !!r.rera_exempt_reason, 'A Super Admin checks the number on K-RERA (Essentials).'] : null,
          hasPoss ? ['Possession status and date', !!r.possession_status && !r.possession_review, r.possession_review ? 'The possession fields need a look (Essentials).' : 'Choose the possession status (Essentials).'] : null,
          hasPoss && r.possession_status === 'expected' && window.BLPoss && window.BLPoss.overdue({ status: 'expected', date: r.possession_date }) ? ['Possession date still ahead', false, 'The expected date has passed. Check with the developer; the listing is not marked Ready on its own.'] : null,
          hasEoiWin && r.developer_eoi_status === 'open' ? ['Official EOIs', !!r.eoi_approved_at && !!r.eoi_open, r.eoi_approved_at ? 'EOIs show only while published and inside the dates.' : 'Waiting for a Super Admin to approve the EOI window.'] : null,
        ].filter(Boolean);
        box4.innerHTML = `<h3 class="h-s">Publication readiness</h3><ul class="lgaps">${items.map(([t, ok, how]) => `<li>${ok ? '✓' : '✗'} ${esc(t)}${ok ? '' : ` <span class="mute">${esc(how)}</span>`}</li>`).join('')}</ul>
          <p class="fine dk">${r.listing_state === 'published' ? 'This listing is published. Anything marked ✗ is flagged for correction; the listing stays published.' : 'A new listing can be published only with every item ticked.'}</p>`;
      };
      const mediaBox = $('#lf-mediabox', d);
      let mediaDrawn = false;
      const show = (k, focus) => {
        cur = k;
        tabBtns.forEach(b => { const on = b.dataset.tab === k; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
        $$('.ltp[role=tabpanel]', d).forEach(p => { p.hidden = p.id !== 'lp-' + k; });
        mediaBox.hidden = k !== 'media';
        if (k === 'media' && !mediaDrawn) {
          mediaDrawn = true;
          if (isNew) mediaBox.innerHTML = '<p class="fine dk">Save the draft first. Photos, renders, floor plans and the brochure are added to a saved listing.</p>';
          else if (!canMedia()) mediaBox.innerHTML = '<p class="fine dk">Your role does not manage media.</p>';
          else { const done = () => {}; done.embedded = true; cMedia(mediaBox, r, done); }
        }
        if (k === 'rev') { drawCheck(); drawReady(); }
      };
      tabBtns.forEach((b, i) => {
        b.addEventListener('click', () => show(b.dataset.tab));
        b.addEventListener('keydown', e => {
          const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabBtns.length - 1 }[e.key];
          if (j == null) return;
          e.preventDefault(); show(tabBtns[(j + tabBtns.length) % tabBtns.length].dataset.tab, true);
        });
      });
      show(EDIT_TABS.some(t => t[0] === startTab) ? startTab : 'ess');
      f.addEventListener('input', () => { EDIT.dirty = true; if (cur === 'rev') drawCheck(); });
      f.addEventListener('change', () => { EDIT.dirty = true; if (cur === 'rev') drawCheck(); });
      f.querySelectorAll('[data-tag]').forEach(input => input.addEventListener('change', () => {
        $('[data-proof]', input.closest('[data-priority]')).hidden = !input.checked;
      }));
      const eoiBox = $('#lf-eoi_open', f), eoiHint = $('#lf-eoi-hint', f), stageSel = $('#lf-sales_stage', f);
      const syncEoi = () => {
        if (!eoiBox) return;   // 1 Jan 2027: the official EOI window replaces the single switch
        const ok = EOI_STAGES.includes(stageSel.value);
        if (!ok) eoiBox.checked = false;
        eoiBox.disabled = !ok;
        $('#lf-eoi_route', f).disabled = !ok;
        eoiHint.textContent = ok
          ? 'Shows the EOI explainer on this property page while the listing is published. It switches off by itself when the stage moves past launch.'
          : 'EOIs are only for pre-launch and new-launch projects. Set the status to one of those to turn this on.';
      };
      // Keep the page wording in step with the stage unless someone has written their own.
      const wording = $('#lf-construction_status', f);
      // 31 Dec 2026: in the EOI stage the price is the expected launch price, configurations are optional and K-RERA comes at launch.
      const syncPre = () => {
        const pre = stageSel.value === 'pre_launch', lab = (k, t, req) => { const el = $('#lf-' + k, f); if (el && el.previousElementSibling) el.previousElementSibling.innerHTML = t + mk(req); };
        lab('price_label', pre ? 'Expected launch price' : 'Price range or starting price', 2);
        lab('configuration', 'Configurations', pre ? 0 : 2);
        lab('rera_number', pre ? 'K-RERA number (comes at launch)' : 'K-RERA number', 0);
        const h = $('#lf-pre-hint', f); if (h) h.hidden = !pre;
      };
      // 1 Jan 2027: the subtype list follows the property type; plots and farmland hide the apartment-only fields.
      const ptSel = $('#lf-ptype', f), subSel = $('#lf-property_subtype', f), legacy = $('#lf-home_type', f);
      const syncType = () => {
        if (!ptSel) return;
        const p = ptSel.value, list = (SUBS().find(x => x[0] === p) || [, , []])[2], keep = subSel.value;
        subSel.innerHTML = `<option value="">Choose</option>` + list.map(([k, t]) => `<option value="${esc(k)}"${k === keep ? ' selected' : ''}>${esc(t)}</option>`).join('');
        if (!list.some(x => x[0] === keep)) subSel.value = list.length === 1 ? list[0][0] : '';
        legacy.value = LEGACY[subSel.value] || '';
        const land = p === 'plot' || p === 'farm';
        const cfgLab = $('#lf-configuration', f); if (cfgLab && cfgLab.previousElementSibling && stageSel.value !== 'pre_launch') cfgLab.previousElementSibling.innerHTML = (land ? 'Plot or land sizes' : 'Configurations') + mk(2);
        ['#lf-carpet_sqft_min', '#ld-towers', '#ld-floors'].forEach(id => { const el = $(id, f); const box3 = el && (el.closest('fieldset') && id.startsWith('#lf-carpet') ? el.closest('fieldset') : el.closest('label')); if (box3) box3.hidden = land; });
      };
      if (ptSel) { ptSel.addEventListener('change', syncType); subSel.addEventListener('change', () => { legacy.value = LEGACY[subSel.value] || ''; }); syncType(); }
      const collSel = $('#lf-homepage_collection', f), lbox = $('#lf-launch-box', f);
      const syncColl = () => { if (!collSel || !lbox) return; lbox.hidden = collSel.value !== 'first_look'; if (lbox.hidden) $('#lf-launch_classification', f).value = ''; };
      if (collSel) { collSel.addEventListener('change', syncColl); syncColl(); }
      stageSel.addEventListener('change', () => { if (!wording.value.trim() || STAGES.some(x => x[1] === wording.value.trim())) wording.value = stageName(stageSel.value) || ''; syncEoi(); syncPre(); drawCheck(); });
      syncEoi(); syncPre();
      const close = () => { if (!leaveOk()) return; EDIT.dirty = false; d.innerHTML = ''; };
      $('[data-close]', d).addEventListener('click', close);
      $('[data-cancel]', d).addEventListener('click', close);
      $$('[data-preview]', d).forEach(b => b.addEventListener('click', () => { if (EDIT.dirty) return say('Save your changes first, then preview.'); preview(r); }));
      $$('[data-st]', d).forEach(b => b.addEventListener('click', () => { if (EDIT.dirty) return say('Save your changes first. Publishing, unpublishing and delisting use the saved listing.'); step(b); }));
      $$('[data-hist]', d).forEach(b => b.addEventListener('click', () => { if (leaveOk()) showHistory(r); }));
      const say = t => { m.hidden = false; m.textContent = t; };
      // Problems are shown against their tab; the first tab with one opens.
      const fail = (errs, send) => {
        tabBtns.forEach(b => { const n = errs.filter(e => e[0] === b.dataset.tab).length, i = $('.lt-err', b); i.hidden = !n; i.textContent = n || ''; b.setAttribute('aria-describedby', n ? 'lf-errs' : ''); if (n) i.setAttribute('aria-label', `${n} to fix`); });
        m.hidden = false;
        m.innerHTML = `<span id="lf-errs">${errs.length === 1 ? 'One thing to fix' : errs.length + ' things to fix'} before ${send ? 'sending for approval' : 'saving'}:</span><ul class="lgaps">${errs.map(([tab, t]) => `<li><button class="lk" type="button" data-go="${tab}">${esc(TAB_NAME[tab])}</button> ${esc(t)}</li>`).join('')}</ul>`;
        $$('[data-go]', m).forEach(b => b.addEventListener('click', () => show(b.dataset.go, true)));
        if (!errs.some(e => e[0] === cur)) show(errs[0][0]);
        m.tabIndex = -1; m.focus();
      };
      const lines = (id, max, len, name) => {
        const el = $(id, f); if (!el) return [];
        const xs = el.value.split('\n').map(t => t.trim()).filter(Boolean);
        if (xs.length > max) throw Error(`Use at most ${max} ${name}.`);
        const long = xs.find(t => t.length > len);
        if (long) throw Error(`Keep each of the ${name} to ${len} characters: "${long.slice(0, 40)}…"`);
        return xs;
      };
      f.addEventListener('submit', async e => {
        e.preventDefault();
        // 29 Dec 2026: "Save and send for approval" saves, then moves the draft on in one step.
        const send = !!(e.submitter && e.submitter.dataset.send);
        const row = {}, errs = [];
        const tryTab = (tab, fn) => { try { fn(); } catch (error) { errs.push([tab, error.message]); } };
        tryTab('adv', () => {
          if (!$('#lf-life', f)) return;
          const profile = readLife(f);
          const sample = $('#lf-is_sample', f).checked;
          if (profile && r.is_sample && !sample) throw Error('Clear all sample priorities before switching to a real listing.');
          if (profile && !isNew && !('life_profile' in r)) throw Error('Life Profile storage is not available yet.');
          // An empty object suppresses bundled sample defaults after an explicit clear.
          if (profile || r.life_profile || (r.is_sample && 'life_profile' in r)) row.life_profile = profile || (sample ? {} : null);
        });
        LF.forEach(([k, , ty]) => { const el = $('#lf-' + k, f); if (!el) return; const x = el.value.trim(); row[k] = ty === 'lines' ? x.split('\n').map(t => t.trim()).filter(Boolean) : (x || null); });
        if (hasDetail) tryTab('dev', () => Object.assign(row, readDetail(f)));
        if (hasSize) tryTab('dev', () => {
          const n = id => { const el = $(id, f); if (!el.checkValidity()) throw Error('Use whole numbers from 50 to 100000 for the carpet areas.'); return el.value ? Number(el.value) : null; };
          row.carpet_sqft_min = n('#lf-carpet_sqft_min'); row.carpet_sqft_max = n('#lf-carpet_sqft_max');
          if (row.carpet_sqft_min && row.carpet_sqft_max && row.carpet_sqft_min > row.carpet_sqft_max) throw Error('The smallest carpet area is larger than the largest.');
        });
        if (hasDev) {
          tryTab('dev', () => {
            const dv = {};
            ['extent', 'towers', 'floors', 'total_homes', 'density', 'open_space'].forEach(k => { const x = $('#ld-' + k, f).value.trim().replace(/\s+/g, ' '); if (x) dv[k] = x.slice(0, 120); });
            [['connectivity', 'connectivity lines'], ['work_hubs', 'employment hubs'], ['social', 'schools, hospitals and daily needs']].forEach(([k, name]) => { const xs = lines('#ld-' + k, 20, 120, name); if (xs.length) dv[k] = xs; });
            row.development = dv;
          });
          tryTab('adv', () => { row.strengths = lines('#lf-strengths', 8, 200, 'key strengths'); });
        }
        ['accepts_enquiries', 'eoi_open', 'is_sample'].forEach(k => { const el = $('#lf-' + k, f); if (el) row[k] = el.checked; });
        // 1 Jan 2027 (defect resolution): structured possession, K-RERA verification, the EOI window, documents and research.
        if (hasPoss) {
          delete row.possession;
          const st = row.possession_status, rd = possRead(), P = window.BLPoss;
          if (st === 'expected') {
            if (!rd.ok) errs.push(['ess', 'Enter the expected possession date, for example Jul 2032, 31/07/2032, Q4 2030 or 2032.']);
            else { row.possession_date = rd.x.date; row.possession_precision = rd.x.precision; }
          } else { row.possession_date = null; row.possession_precision = null; }
          tryTab('ess', () => {
            const ph = lines('#lf-poss-phases', 12, 120, 'phase lines').map(t => {
              const i = t.lastIndexOf(':'), label = i > 0 ? t.slice(0, i).trim() : '', x = P.parse(i > 0 ? t.slice(i + 1) : '', 'under_construction');
              if (!label || x.status !== 'expected' || !x.date) throw Error(`Write each phase as "Phase 1: Jul 2032": "${t.slice(0, 40)}"`);
              return { label: label.slice(0, 60), date: x.date, precision: x.precision };
            });
            row.possession_phases = ph;
          });
          if ($('#lf-poss-reg', f)) row.possession_registered = $('#lf-poss-reg', f).checked && st === 'expected';
          if (row.possession_registered && row.possession_precision !== 'day') errs.push(['ess', 'A registered possession date needs the exact day from K-RERA, for example 31/07/2032.']);
          if ($('#lf-poss-ok', f) && $('#lf-poss-ok', f).checked) row.possession_review = null;
          // The older free-text field follows the structured one, for anything that still reads it.
          row.possession = st === 'ready_to_move' ? 'Ready to move' : st === 'expected' && rd.ok ? 'Possession ' + P.when(rd.x, 'card') : null;
          if (row.display_location !== undefined && row.display_location && /[,;]/.test(row.display_location)) errs.push(['ess', 'Keep the short display location to a place name, without commas.']);
        }
        if (hasEoiWin) {
          row.developer_eoi_status = $('#lf-eoi-state', f).value;
          row.eoi_opens_on = $('#lf-eoi-opens', f).value || null; row.eoi_closes_on = $('#lf-eoi-closes', f).value || null;
          if (row.eoi_opens_on && row.eoi_closes_on && row.eoi_closes_on < row.eoi_opens_on) errs.push(['ess', 'The EOI closing date is before the opening date.']);
          if (has('admin')) {
            const rv = $('#lf-rera-ok', f).checked;
            row.rera_verified_on = rv ? (r.rera_verified_on && (row.rera_number || '') === (r.rera_number || '') ? r.rera_verified_on : new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10)) : null;
            if (rv && !String(row.rera_number || '').trim()) errs.push(['ess', 'Add the K-RERA number before marking it verified.']);
            const ex = $('#lf-rera-exempt', f).value.trim(); row.rera_exempt_reason = ex || null;
            if (ex && ex.length < 5) errs.push(['ess', 'Say in a few words why K-RERA registration is not needed.']);
            const ok = $('#lf-eoi-ok', f).checked;
            row.eoi_approved_at = ok ? (r.eoi_approved_at || new Date().toISOString()) : null;
            if (ok && row.developer_eoi_status !== 'open') errs.push(['ess', 'Approve EOI requests only while the developer\'s window is open.']);
            if (row.developer_eoi_status === 'open' && !row.rera_verified_on) errs.push(['ess', 'Verify the K-RERA registration before opening the EOI window.']);
          }
          delete row.eoi_open;
        }
        if (hasDocs) { row.brochure_availability = $('#lf-bro-avail', f).value || null; row.layout_availability = $('#lf-lay-avail', f).value || null; }
        if (hasResearch) tryTab('adv', () => {
          const rs = {};
          [['infrastructure', 'infrastructure lines'], ['surroundings', 'surrounding development lines'], ['market', 'market considerations']].forEach(([k, name]) => { const xs = lines('#lr-' + k, 12, 300, name); if (xs.length) rs[k] = xs; });
          row.research = rs;
        });
        if (hasSub && $('#lf-property_subtype', f)) {
          row.property_subtype = $('#lf-property_subtype', f).value || null;
          if (!row.property_subtype) errs.push(['ess', 'Choose the property type and its subtype.']);
          else row.home_type = LEGACY[row.property_subtype];
        }
        if (!hasColl) { delete row.homepage_collection; delete row.launch_classification; }
        else if (row.homepage_collection !== 'first_look') row.launch_classification = null;
        if (!EOI_STAGES.includes(row.sales_stage) && 'eoi_open' in row) row.eoi_open = false;
        if (canFeature) {
          const pos = $('#lf-featured_order', f);
          row.featured = $('#lf-featured', f).checked;
          if (!pos.checkValidity()) errs.push(['rev', 'Use a whole number from 1 to 999 for the featured position.']);
          row.featured_order = row.featured && pos.value ? Number(pos.value) : null;
        }
        if (hasNotes && has('admin')) ['selection_reason', 'selection_compromise'].forEach(k => { row[k] = $('#lf-' + k, f).value.trim() || null; });
        const real = !row.is_sample;
        if (row.name && (row.name.length < 2 || row.name.length > 120)) errs.push(['ess', 'Use 2 to 120 characters for the project name.']);
        if (hasColl && !isNew && r.listing_state === 'published' && !row.is_sample && !row.homepage_collection && r.homepage_collection) errs.push(['ess', 'A published home needs a homepage collection. Pick one, or unpublish it first.']);
        // Sending for approval needs what publishing needs, so an incomplete or unverified real listing never reaches the site.
        gapsOf({ ...row, ...(hasPoss ? { _possOk: row.possession_status !== 'expected' || !!row.possession_date } : {}) }, send && real).forEach(g => { if (!errs.some(e => e[1].startsWith(g[1]))) errs.push([g[0], g[1] + '.']); });
        // 31 Dec 2026: leaving the EOI stage means the project has launched, with its K-RERA number and launch price.
        const launching = !isNew && real && r.sales_stage === 'pre_launch' && row.sales_stage && row.sales_stage !== 'pre_launch';
        if (launching && !String(row.rera_number || '').trim()) errs.push(['ess', 'Add the K-RERA number: the project is moving past its EOI stage.']);
        if (errs.length) return fail(errs.sort((a, b) => EDIT_TABS.findIndex(x => x[0] === a[0]) - EDIT_TABS.findIndex(x => x[0] === b[0])), send);
        if (launching && (row.price_label || '') === (r.price_label || '') && !confirm(`The price is still ${row.price_label || 'blank'}, the expected launch price. After launch the site shows it as the starting price. Save it as the launch price?`)) {
          return fail([['ess', 'Update the price to the launch price, then save.']], send);
        }
        tabBtns.forEach(b => { $('.lt-err', b).hidden = true; b.removeAttribute('aria-describedby'); });
        m.hidden = false;
        if (builders) {
          // The same builder however it was typed; a new one only after a check, so the list has no near-copies.
          const typed = row.developer.replace(/\s+/g, ' ').trim();
          let b = builders.find(x => x.name_key === bkey(typed));
          if (!b) {
            if (typed.length < 2 || typed.length > 120) return fail([['ess', 'Use 2 to 120 characters for the developer.']]);
            if (!confirm(`"${typed}" is not in the developer list. Add it as a new developer?`)) return fail([['ess', 'Pick a developer from the list, or confirm the new one.']]);
            const ins = await sb.from('builders').insert({ name: typed }).select('id, name, name_key').single();
            if (ins.error && ins.error.code === '23505') {
              const again = await sb.from('builders').select('id, name, name_key').eq('name_key', bkey(typed)).maybeSingle();
              b = again.data;
            } else if (ins.error) { m.textContent = nice(ins.error); return; } else b = ins.data;
            if (!b) { m.textContent = 'The developer could not be added. Refresh and try again.'; return; }
            builders.push(b);
          }
          row.builder_id = b.id; row.developer = b.name;
        }
        const btns = $$('button[type=submit]', d);
        if (btns.some(x => x.disabled)) return;
        if (send && row.is_sample && !confirm(`${row.name} is marked "This is an invented sample", so the site shows it with a Sample label. Send it for approval anyway?`)) {
          m.textContent = 'Not sent. Untick "This is an invented sample" on Essentials for a real listing, then send it for approval.'; return;
        }
        btns.forEach(x => { x.disabled = true; });
        m.textContent = send ? 'Saving and sending for approval…' : 'Saving…';
        let res;
        if (isNew) {
          row.id = row.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'listing';
          if (row.id.length < 2 || rows.some(x => x.id === row.id)) row.id += '-' + Math.random().toString(36).slice(2, 6);
          row.listing_state = 'draft';
          res = await sb.from('projects').insert(row).select('id, updated_at').single();
        } else res = await sb.from('projects').update(row).eq('id', r.id).eq('updated_at', r.updated_at).select('id, updated_at').maybeSingle();
        btns.forEach(x => { x.disabled = false; });
        if (res.error) { m.textContent = res.error.code === '23505' ? 'Listing ID already exists. Refresh and try again.' : nice(res.error); return; }
        if (!res.data) { m.textContent = 'Listing changed or unavailable. Copy your edits and refresh.'; return; }
        // The internal notes live apart from the listing, so they never reach the public site.
        let noteMsg = '';
        if (notesOk && $('#lf-notes', f)) {
          const t = $('#lf-notes', f).value.trim();
          if (t !== note0.trim()) {
            const nr = t ? await sb.from('project_notes').upsert({ project_id: res.data.id, notes: t }, { onConflict: 'project_id' })
              : await sb.from('project_notes').delete().eq('project_id', res.data.id);
            if (nr.error) noteMsg = ` The internal notes were not saved: ${nice(nr.error)}`;
          }
        }
        EDIT.dirty = false;
        // At launch, everyone who registered interest (or an EOI) before launch is waiting for a call.
        if (launching) {
          const [bi, ei] = await Promise.all([
            sb.from('briefs').select('id', { count: 'exact', head: true }).eq('project_id', res.data.id).in('payload->>open_items', [INTEREST_TAG, EOI_NOTIFY_TAG]).not('status', 'in', '(closed,withdrawn)'),
            sb.from('eois').select('id', { count: 'exact', head: true }).eq('project_id', res.data.id).not('status', 'in', '(closed,withdrawn,not_interested)')]);
          const n = (bi.count || 0) + (ei.count || 0);
          noteMsg += n ? ` ${n} ${n === 1 ? 'person' : 'people'} registered interest before launch. Call them to see if they still want it: Enquiries, Type: Interest before launch.`
            : ' Nobody registered interest before launch.';
        }
        if (!send) return cList(box, res.data.id, (isNew ? `Draft saved. You can now add photos, floor plans and the brochure on Media and documents.` : 'Changes saved.') + noteMsg, cur);
        // The draft is saved either way; if sending fails, the list says why and the listing stays a draft to fix with Edit.
        const sent = await rpc('transition_listing', { project: res.data.id, new_state: 'in_review', expected_at: res.data.updated_at, reason: null }, m);
        if (!sent) return cList(box, null, `${row.name} is saved as a draft but was not sent for approval: ${m.textContent} Fix it with Edit, then use Send for approval.${noteMsg}`);
        cList(box, null, `${row.name} · Saved and sent for approval.${has('approver') ? ' Approve and publish it from the list.' : ' A Super Admin publishes it.'}${noteMsg}`);
      });
      d.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    // Everything that happened to one listing: edits, review steps, featuring, change requests, media and internal notes (BL-019).
    const showHistory = async r => {
      const d = $('#cdetail'), id = r.id;
      d.innerHTML = `<div class="cpanel"><h2 class="h-m">History of ${esc(r.name)}</h2><p class="mute">Loading…</p></div>`;
      const [lg, list] = await Promise.all([
        sb.from('audit_log').select('id, at, actor, action, table_name, row_id, before, after')
          .in('table_name', ['projects', 'project_changes', 'listing_media', 'project_notes'])
          .or(`row_id.eq.${id},after->>project_id.eq.${id},before->>project_id.eq.${id}`)
          .order('at', { ascending: false }).limit(500),
        people(),
      ]);
      const items = (lg.data || []).filter(a => a.table_name !== 'projects' || a.row_id === id);
      d.innerHTML = `<div class="cpanel"><h2 class="h-m">History of ${esc(r.name)}</h2>
        <p class="mute">Newest first. Nothing in a listing's history is ever deleted. Enquiries for this home stay in Enquiries.</p>
        ${lg.error ? `<p>${esc(nice(lg.error))}</p>` : `<div class="ctable-wrap" tabindex="0" role="region" aria-label="Table, scrolls sideways on small screens"><table class="ct"><thead><tr><th>When</th><th>Who</th><th>What changed</th></tr></thead><tbody>
        ${items.map(a => `<tr>${cell(whenT(a.at))}${cell(esc(a.actor ? whoName(a.actor, list) : 'System or website'))}${cell(esc((a.table_name === 'projects' ? '' : (AREA[a.table_name] || a.table_name) + ': ') + (a.table_name === 'project_notes' ? (a.action === 'delete' ? 'cleared' : 'updated') : auditSays(a))))}</tr>`).join('') || '<tr><td colspan="3" class="mute">No changes recorded yet.</td></tr>'}
        </tbody></table></div>`}
        <button class="lk" type="button" data-close>Close</button></div>`;
      $('[data-close]', d).addEventListener('click', () => { d.innerHTML = ''; });
      d.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    // Every move in the lifecycle, from the list or the editor. A real listing goes for approval or to the site only when it is
    // complete and verified (30 Dec 2026); the database also refuses one without a source and a checked-on date.
    async function step(b) {
      const r = rows.find(x => x.id === b.dataset.id);
      if (!r || b.disabled) return;
      if (['in_review', 'published'].includes(b.dataset.st)) {
        const gaps = gapsOf(r, !r.is_sample);
        if (gaps.length) return report(`${r.name} is not ready ${b.dataset.st === 'published' ? 'to publish' : 'for approval'}. Open Edit, then Review and publish: ${gaps.map(g => g[1].replace(/^Fill in /, '')).join('; ')}.`);
      }
      let reason = null;
      if (b.dataset.ask === 'return') {
        reason = prompt('What needs correcting? The team sees this beside the listing.');
        if (reason === null) return;
        if (!reason.trim()) return report('Say what needs correcting before returning the listing.');
      }
      if (b.dataset.ask === 'unpublish') {
        reason = prompt('Why is ' + r.name + ' coming off the site? It goes back to draft with its details kept, and off the featured list. Use Delist instead if it is sold out or withdrawn.');
        if (reason === null) return;
        if (!reason.trim()) return report('A reason is needed to unpublish.');
      }
      if (b.dataset.st === 'in_review' && r.is_sample && !confirm(`${r.name} is marked "This is an invented sample", so the site shows it with a Sample label. Send it for approval anyway? For a real listing, use Edit and untick that box first.`)) return;
      if (b.dataset.st === 'published' && !confirm('Publish ' + r.name + ' (' + (r.is_sample ? 'sample' : 'real listing') + ')? Enquiries ' + (r.accepts_enquiries ? 'on' : 'off') + '. EOIs ' + (r.eoi_open ? 'on' : 'off') + '.')) return;
      if (b.dataset.st === 'delisted') {
        reason = prompt('Why is this listing coming down? The reason is kept with the listing.');
        if (reason === null) return;
        if (!reason.trim()) return report('A reason is needed to delist.');
      }
      b.disabled = true;
      const ok = await rpc('transition_listing', { project: r.id, new_state: b.dataset.st, expected_at: r.updated_at, reason }, msg);
      b.disabled = false;
      if (!ok) return report(msg.textContent);
      const notes = { draft: r.listing_state === 'delisted' ? 'Restored as draft. Review enquiry and EOI settings before resubmitting.' : r.listing_state === 'published' ? 'Unpublished. It is a draft again and off the site.' : b.dataset.ask === 'return' ? 'Returned for corrections.' : 'Back to draft.', in_review: 'Sent for approval.', published: 'Published.', delisted: 'Delisted. Enquiries and EOIs are off.' };
      cList(box, null, r.name + ' · ' + notes[b.dataset.st]);
    }
    const proposer = r => {
      const d = $('#cdetail'), keys = [['price_label', 'Price label'], ['construction_status', 'Stage wording on the page'], ['possession', 'Possession'], ['availability', 'Availability'], ['checked_on', 'Checked on']];
      d.innerHTML = `<form class="cpanel" novalidate><h2 class="h-m">Propose a change to ${esc(r.name)}</h2><p class="mute">A Super Admin applies it.</p>
        <div class="lgrid">${sel('pc-sales_stage', 'Stage', [['', 'No change (' + stageName(r.sales_stage) + ')'], ...STAGES.filter(x => x[0] !== r.sales_stage)], '')}${keys.map(([k, t]) => `<label class="inp"><span>${t}</span><input id="pc-${k}" type="${k === 'checked_on' ? 'date' : 'text'}" placeholder="${esc(r[k] || '')}"></label>`).join('')}</div>
        ${r.eoi_open ? '<p class="fine dk">Moving the stage past launch switches EOIs off for this listing once approved.</p>' : ''}
        <label class="inp"><span>Why</span><input id="pc-reason"></label>
        <button class="btn" type="submit">Send for approval</button> <p class="done" role="status" hidden></p></form>`;
      $('form', d).addEventListener('submit', async e => {
        e.preventDefault();
        const proposed = {}; [['sales_stage'], ...keys].forEach(([k]) => { const x = $('#pc-' + k, d).value.trim(); if (x) proposed[k] = x; });
        const m = $('.done', d); m.hidden = false;
        if (!Object.keys(proposed).length) { m.textContent = 'Change at least one field.'; return; }
        const { error } = await sb.from('project_changes').insert({ project_id: r.id, proposed, reason: $('#pc-reason', d).value.trim() || null });
        m.textContent = error ? nice(error) : 'Sent for approval.';
      });
    };
    $('[data-new]', box)?.addEventListener('click', () => editor(null));
    // Close any open row menu and draw an editor or panel below the table
    // The Overview's Add listing button opens the new-listing form here.
    if (hashQuery().get('new') && $('[data-new]', box) && !editId) { history.replaceState(null, '', '#/console/listings'); editor(null); }
    $$('[data-edit]', box).forEach(b => b.addEventListener('click', () => editor(rows.find(r => r.id === b.dataset.edit))));
    // 30 Dec 2026: media lives on the editor's Media and documents tab; a listing the person cannot edit opens the manager alone.
    $$('[data-media]', box).forEach(b => b.addEventListener('click', () => { const r = rows.find(x => x.id === b.dataset.media); if (!r) return; if (editable(r)) editor(r, 'media'); else if (leaveOk()) cMedia($('#cdetail'), r, () => cList(box)); }));
    $$('[data-prop]', box).forEach(b => b.addEventListener('click', () => { if (leaveOk()) proposer(rows.find(r => r.id === b.dataset.prop)); }));
    $$('[data-hist]', box).forEach(b => b.addEventListener('click', () => { const r = rows.find(x => x.id === b.dataset.hist); if (r && leaveOk()) showHistory(r); }));
    $$('[data-st]', box).forEach(b => b.addEventListener('click', () => { if (leaveOk()) step(b); }));
    $$('[data-rv]', box).forEach(b => b.addEventListener('click', async () => {
      const approve = b.dataset.rv === '1';
      let note = null;
      if (!approve) {
        note = prompt('Why is this change not approved? The team member who proposed it sees this.');
        if (note === null) return;
        if (!note.trim()) return report('Say why the change is not approved.');
      }
      if (await rpc('review_project_change', approve ? { change: b.dataset.id, approve } : { change: b.dataset.id, approve, note: note.trim() }, msg)) cList(box, null, approve ? 'Change approved.' : 'Change not approved.');
      else report(msg.textContent);
    }));
    $$('[data-preview]', box).forEach(b => b.addEventListener('click', () => preview(rows.find(r => r.id === b.dataset.preview))));
    if (editId) {
      const item = rows.find(r => r.id === editId);
      if (item && editable(item)) editor(item, editTab);
      else report('Listing unavailable for editing.');
      if (notice) report(notice);
    }
  }

  /* ---------- Photos, renders, floor plans and one brochure for a listing (BL-018) ----------
     Images are made smaller in the browser before they upload, so pages stay quick on a phone:
     a 1600 px copy (2400 px for floor plans, so the room labels stay readable) and a 640 px copy for cards.
     One order covers every image; the first approved photo or render is the cover. A Content Manager's uploads and
     edits wait for a Super Admin to approve them; only approved files show on a published listing. */
  const IMG = 'listing-images', PDF = 'listing-brochures', MAX_IMAGES = 60;
  // 2 Jan 2027 (Suraj): "Lets remove the render message on listing, and the option on Admin Panel." The Brickloop render
  // choice is gone and the site no longer labels renders, so one Render choice covers any CGI or artist's impression.
  // Older files marked Brickloop render (the value stays in the database) read as Render here and show like any image.
  const MEDIA_KINDS = [['photo', 'Actual photo'], ['render', 'Render'], ['floor_plan', 'Floor plan']];
  const MEDIA_KIND = Object.fromEntries([...MEDIA_KINDS, ['brickloop_render', 'Render'], ['brochure', 'Brochure']]);
  const REVIEW = { pending: 'Waiting for approval', approved: 'Approved', rejected: 'Not approved' };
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
  // Show the change on this page's public listing straight away, as a reload would (approved files only)
  const syncSite = (pid, items) => {
    const U = window.BLUI, l = U && U.byId(pid);
    if (l) { l.media = items; U.withMedia(l); U.redraw(); }
  };
  const isCoverKind = k => k === 'photo' || k === 'render' || k === 'brickloop_render';

  /* QA 23 Dec (BL-QA-006): the builder master. Everyone on listings sees it and adds builders; a Super Admin renames one,
     and every listing that uses it shows the new name. The same name typed with other capitals or spaces is refused. */
  function cBuilders(d, rows, builders, onChange, page = false) {
    const used = id => rows.filter(r => r.builder_id === id).length;
    const admin = has('admin');
    d.innerHTML = `<div class="cpanel">${page ? '' : '<h2 class="h-m">Builders</h2>'}
      <p class="mute">${builders.length} builders. Listings pick their developer from this list, so the name is the same everywhere on the site.${admin ? ' Renaming a builder renames it on every listing that uses it.' : ' A Super Admin can rename a builder.'}</p>
      <form class="crow" data-add novalidate><label class="inp"><span>New builder</span><input name="name" maxlength="120" autocomplete="off"></label><button class="btn" type="submit">Add builder</button></form>
      ${fbar('fb', 'Builder name', [])}
      <div class="ctable-wrap" tabindex="0" role="region" aria-label="Table, scrolls sideways on small screens"><table class="ct"><thead><tr><th>Builder</th><th>Listings</th>${admin ? '<th></th>' : ''}</tr></thead><tbody>
      ${builders.map(b => `<tr data-s="${srch(b.name)}"><td>${esc(b.name)}</td>${cell(used(b.id))}${admin ? `<td><button class="lk" data-ren="${esc(b.id)}">Rename</button> ${used(b.id) ? '' : delBtn('builder', b.id)}</td>` : ''}</tr>`).join('') || `<tr><td colspan="3" class="mute">No builders yet.</td></tr>`}
      </tbody></table></div>
      ${page ? '' : '<button class="lk" type="button" data-close>Close</button>'} <p class="done" role="status" hidden></p></div>`;
    const msg = $('.done', d), say = t => { msg.hidden = false; msg.textContent = t; };
    wireFilter(d, 'fb', 'builders');
    wireDelete(d, onChange);
    $('[data-close]', d)?.addEventListener('click', () => { d.innerHTML = ''; });
    const clash = (name, except) => builders.find(b => b.id !== except && b.name_key === name.toLowerCase());
    $('[data-add]', d).addEventListener('submit', async e => {
      e.preventDefault();
      const name = e.target.elements.name.value.trim().replace(/\s+/g, ' ');
      if (name.length < 2) return say('Use 2 to 120 characters for the builder name.');
      if (clash(name)) return say(`"${clash(name).name}" is already in the list.`);
      const { error } = await sb.from('builders').insert({ name });
      if (error) return say(error.code === '23505' ? 'That builder is already in the list. Refresh to see it.' : nice(error));
      onChange();
    });
    $$('[data-ren]', d).forEach(btn => btn.addEventListener('click', async () => {
      const b = builders.find(x => x.id === btn.dataset.ren);
      const n = used(b.id);
      const name = (prompt(`New name for ${b.name}. ${n} ${n === 1 ? 'listing uses' : 'listings use'} it and will show the new name.`, b.name) || '').trim().replace(/\s+/g, ' ');
      if (!name || name === b.name) return;
      if (name.length < 2 || name.length > 120) return say('Use 2 to 120 characters for the builder name.');
      if (clash(name, b.id)) return say(`"${clash(name, b.id).name}" is already in the list.`);
      const { error } = await sb.from('builders').update({ name }).eq('id', b.id);
      if (error) return say(error.code === '23505' ? 'Another builder already has that name.' : nice(error));
      onChange();
    }));
    if (!page) d.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* 30 Dec 2026: Listings → Developers, the builder list as its own page (it was a button on the listings list). */
  async function cDev(box) {
    const [pj, bq] = await Promise.all([sb.from('projects').select('id, name, builder_id'), sb.from('builders').select('id, name, name_key').order('name')]);
    if (pj.error || bq.error) { box.innerHTML = `<p>${esc(nice(pj.error || bq.error))}</p>`; return; }
    cBuilders(box, pj.data || [], bq.data || [], () => cDev(box), true);
  }
  /* 30 Dec 2026: Listings → Media. Every listing's photos, renders, floor plans and brochure in one place, with what waits
     for a Super Admin's approval first. The same manager opens from a listing's Media and documents tab. */
  async function cMediaTab(box) {
    const [pj, mq] = await Promise.all([sb.from('projects').select('id, name, listing_state, is_sample, updated_at').order('name'), sb.from('listing_media').select('project_id, kind, review_state')]);
    if (pj.error) { box.innerHTML = `<p>${esc(nice(pj.error))}</p>`; return; }
    const m = mq.error ? [] : mq.data || [], of = id => m.filter(x => x.project_id === id);
    const rows = (pj.data || []).filter(r => r.listing_state !== 'delisted')
      .sort((a, b) => of(b.id).filter(x => x.review_state === 'pending').length - of(a.id).filter(x => x.review_state === 'pending').length);
    const waiting = m.filter(x => x.review_state === 'pending').length;
    box.innerHTML = `<div class="crow"><p class="mute">${waiting ? `${nOf(waiting, 'file')} waiting for ${has('admin') ? 'your' : 'a Super Admin’s'} approval.` : 'Nothing waiting for approval.'} Only approved files show on a listing. Brochures are never linked on the site; advisors email them to buyers who ask.</p></div>
      <div class="ctable-wrap" tabindex="0" role="region" aria-label="Table, scrolls sideways on small screens"><table class="ct"><thead><tr><th>Listing</th><th>Images</th><th>Floor plans</th><th>Brochure</th><th>Waiting</th><th><span class="sr">Open</span></th></tr></thead><tbody>
      ${rows.map(r => { const x = of(r.id), p = x.filter(y => y.review_state === 'pending').length;
        return `<tr><td><b>${esc(r.name)}</b>${r.is_sample ? ' <span class="label">Sample</span>' : ''}<br><span class="mute">${esc(LSTATE[r.listing_state] || r.listing_state)}</span></td>${cell(x.filter(y => isCoverKind(y.kind)).length)}${cell(x.filter(y => y.kind === 'floor_plan').length)}${cell(x.some(y => y.kind === 'brochure') ? 'Yes' : '')}${cell(p ? `<span class="mrev pending">${p} to approve</span>` : '')}<td><button class="lk" data-media="${esc(r.id)}">Open media</button></td></tr>`; }).join('') || '<tr><td colspan="6" class="mute">No listings yet.</td></tr>'}
      </tbody></table></div><div id="cdetail"></div>`;
    $$('[data-media]', box).forEach(b => b.addEventListener('click', async () => {
      const r = rows.find(x => x.id === b.dataset.media); if (!r) return;
      const d = $('#cdetail', box); await cMedia(d, r, () => cMediaTab(box)); d.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
  }

  async function cMedia(d, r, onChange) {
    const pid = r.id, url = (b, p) => window.BLUI.fileUrl(b, p), boss = has('admin');
    const { data, error } = await sb.from('listing_media').select('*').eq('project_id', pid).order('position');
    if (error) { d.innerHTML = `<div class="cpanel"><p>${esc(nice(error))}</p></div>`; return; }
    const items = data || [];
    const imgs = items.filter(x => x.kind !== 'brochure').sort((a, b) => a.position - b.position), bro = items.find(x => x.kind === 'brochure');
    const pending = items.filter(x => x.review_state === 'pending'), coverId = (imgs.find(x => isCoverKind(x.kind) && x.review_state === 'approved') || {}).id;
    syncSite(pid, items);
    const badge = x => `<span class="mrev ${esc(x.review_state || 'pending')}">${esc(REVIEW[x.review_state] || REVIEW.pending)}</span>${x.review_state === 'rejected' && x.review_note ? `<p class="mnote">Reason: ${esc(x.review_note)}</p>` : ''}`;
    const reviewBtns = x => boss && x.review_state !== 'approved' ? `<button class="lk" type="button" data-ok>Approve</button>${x.review_state === 'pending' ? '<button class="lk danger" type="button" data-no>Reject</button>' : ''}` : '';
    const inTab = !!(onChange && onChange.embedded);
    d.innerHTML = `<section class="cpanel media" aria-labelledby="mh"><div class="crow"><h2 class="h-m" id="mh">${inTab ? 'Photos, floor plans and brochure' : 'Photos and media: ' + esc(r.name)}</h2>${inTab ? '' : '<button class="lk" type="button" data-close>Close</button>'}</div>
      <p class="mute">${boss ? 'Your own uploads and edits are approved straight away. Files from a Content Manager wait here for your approval.' : 'New files and edits wait for a Super Admin to approve them. Only approved files show on the listing.'} The first approved photo or render is the cover on cards and at the top of the page. Up to ${MAX_IMAGES} images.${r.listing_state === 'published' ? ' This listing is published, so approved changes show on the site straight away.' : ''}</p>
      ${boss && pending.length ? `<div class="mqueue"><b>${pending.length} ${pending.length === 1 ? 'file is' : 'files are'} waiting for your approval.</b><button class="btn" type="button" data-okall>Approve all ${pending.length}</button></div>` : ''}
      <div class="mup mrow2">${sel('mkind', 'What are you adding?', MEDIA_KINDS, 'photo')}
        <div><label class="btn mfile"><input type="file" id="mphotos" accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,image/*" multiple><span>Add images</span></label></div></div>
      <p class="mute">Actual photo: taken at the property. Render: any CGI or artist's impression. Floor plan: the developer's plan drawing. JPEG, PNG, WebP or HEIC from a phone.</p>
      ${imgs.length ? `<ol class="mlist">${imgs.map((p, i) => `<li data-id="${p.id}">
        <div class="mth"><img src="${esc(url(IMG, p.thumb_path || p.path))}" alt="" loading="lazy">${p.id === coverId ? '<span class="mcov">Cover</span>' : ''}<span class="mkind">${esc(MEDIA_KIND[p.kind] || p.kind)}</span></div>
        <div class="mbody"><div>${badge(p)}</div>
        <div class="mrow2">${sel('mk-' + p.id, 'Type', MEDIA_KINDS, p.kind === 'brickloop_render' ? 'render' : p.kind)}<label class="inp"><span>Caption, also read out to people who cannot see the image</span><input data-cap value="${esc(p.caption || '')}" maxlength="160" placeholder="For example: Living room facing the park"></label></div>
        ${'source_note' in p ? `<label class="inp"><span>Source <i class="opt">Optional</i></span><input data-src value="${esc(p.source_note || '')}" maxlength="200" placeholder="For example: developer's brochure, Dec 2026"></label>` : ''}
        <div class="macts">${i ? `<button class="lk" type="button" data-mv="-1">Move earlier</button>` : ''}${i < imgs.length - 1 ? `<button class="lk" type="button" data-mv="1">Move later</button>` : ''}${i && isCoverKind(p.kind) ? `<button class="lk" type="button" data-cover>Make cover</button>` : ''}${reviewBtns(p)}<button class="lk danger" type="button" data-rm>Remove</button></div></div></li>`).join('')}</ol>`
        : '<p class="mempty">No images yet. A new listing cannot be published without an approved cover image; a published one shows "Images to follow" and is flagged under Projects until one is approved.</p>'}
      <div class="mbro"><h3 class="h-s">Brochure</h3>
        ${bro ? `<p><a class="lk" href="${esc(url(PDF, bro.path))}" target="_blank" rel="noopener">${esc(bro.file_name || 'Brochure.pdf')}</a> <span class="mute">${bro.bytes ? window.BLUI.mb(bro.bytes) : ''}</span></p><div>${badge(bro)}</div>` : '<p class="mute">No brochure yet.</p>'}
        <p class="mute">One PDF, up to 20 MB. The site never links it: advisors email it to buyers who ask for it from the listing page.</p>
        <div class="macts" data-bro><label class="btn ghost mfile"><input type="file" id="mpdf" accept="application/pdf,.pdf"><span>${bro ? 'Replace brochure' : 'Add brochure'}</span></label>${bro ? reviewBtns(bro) + '<button class="lk danger" type="button" data-rmb>Remove brochure</button>' : ''}</div></div>
      <p class="done" role="status" aria-live="polite" hidden></p></section>`;
    const m = $('.done', d), say = t => { m.hidden = false; m.textContent = t; };
    // The panel is drawn again, so the message goes in the new panel's status line
    const again = t => cMedia(d, r, onChange).then(() => {
      const n = $('.media .done', d);
      if (t && n) { n.hidden = false; n.textContent = t; }
      if (onChange) onChange.changed = true;
    });
    $('[data-close]', d)?.addEventListener('click', () => { d.innerHTML = ''; if (onChange && onChange.changed) onChange(); });
    const review = async (ids, ok) => {
      let note = null;
      if (!ok) {
        note = prompt('Why is this not approved? The Content Manager sees the reason.');
        if (note === null) return false;
        if (!note.trim()) { say('A reason is needed to reject a file.'); return false; }
      }
      const { error: er } = await sb.rpc('review_listing_media', { ids, approve: ok, note });
      if (er) { say(nice(er)); return false; }
      return true;
    };
    const okall = $('[data-okall]', d);
    if (okall) okall.addEventListener('click', async () => {
      if (!confirm(`Approve ${pending.length} ${pending.length === 1 ? 'file' : 'files'} for ${r.name}? Check that each file has the right type.`)) return;
      okall.disabled = true;
      if (await review(pending.map(x => x.id), true)) again(`${pending.length} approved.`); else okall.disabled = false;
    });

    $('#mphotos', d).addEventListener('change', async e => {
      const kind = $('#mkind', d).value, room = MAX_IMAGES - imgs.length;
      const files = [...e.target.files].slice(0, Math.max(0, room));
      if (!files.length) { say(`This listing already has ${MAX_IMAGES} images.`); return; }
      let pos = imgs.length ? imgs[imgs.length - 1].position + 1 : 0, done = 0, bad = 0;
      for (const f of files) {
        say(`Preparing and uploading ${(MEDIA_KIND[kind] || 'image').toLowerCase()} ${done + bad + 1} of ${files.length}…`);
        try {
          const img = await decode(f), big = await encode(img, kind === 'floor_plan' ? 2400 : 1600), small = await encode(img, 640);
          if (img.close) img.close();
          const ext = big.blob.type === 'image/webp' ? 'webp' : 'jpg', base = `${pid}/${newId()}`;
          const up = (path, x) => sb.storage.from(IMG).upload(path, x.blob, { contentType: x.blob.type, cacheControl: '31536000', upsert: false });
          const a = await up(`${base}.${ext}`, big); if (a.error) throw a.error;
          const b = await up(`${base}-s.${ext}`, small); if (b.error) { await sb.storage.from(IMG).remove([`${base}.${ext}`]); throw b.error; }
          const ins = await sb.from('listing_media').insert({ project_id: pid, kind, path: `${base}.${ext}`, thumb_path: `${base}-s.${ext}`, file_name: cleanName(f.name), bytes: big.blob.size, width: big.w, height: big.h, position: pos++ });
          if (ins.error) { await sb.storage.from(IMG).remove([`${base}.${ext}`, `${base}-s.${ext}`]); throw ins.error; }
          done++;
        } catch (err) { bad++; say(err && err.message === 'unreadable' ? `${f.name} could not be read as an image.` : nice(err)); }
      }
      const skipped = e.target.files.length - files.length;
      again(`${done} added${done && !boss ? ', waiting for approval' : ''}.${bad ? ` ${bad} could not be added.` : ''}${skipped ? ` ${skipped} left out: the limit is ${MAX_IMAGES} images.` : ''}`);
    });

    $$('.mlist li', d).forEach((li, i) => {
      const p = imgs[i];
      $('[data-cap]', li).addEventListener('change', async e => {
        const cap = e.target.value.trim() || null;
        const { error: er } = await sb.from('listing_media').update({ caption: cap }).eq('id', p.id);
        if (er) { say(nice(er)); return; }
        again(boss ? 'Caption saved.' : 'Caption saved. It waits for approval before it shows.');
      });
      const srcIn = $('[data-src]', li);
      if (srcIn) srcIn.addEventListener('change', async e => {
        const { error: er } = await sb.from('listing_media').update({ source_note: e.target.value.trim() || null }).eq('id', p.id);
        if (er) { say(nice(er)); return; }
        again('Source saved.');
      });
      $('#mk-' + p.id, li).addEventListener('change', async e => {
        const kind = e.target.value;
        const { error: er } = await sb.from('listing_media').update({ kind }).eq('id', p.id);
        if (er) { say(nice(er)); e.target.value = p.kind; return; }
        again(`Marked as ${MEDIA_KIND[kind].toLowerCase()}.${boss ? '' : ' It waits for approval before it shows.'}`);
      });
      const order = ids => rpc('reorder_listing_photos', { project: pid, ids }, m);
      li.addEventListener('click', async e => {
        const b = e.target.closest('button'); if (!b) return;
        const ids = imgs.map(x => x.id);
        if (b.dataset.mv) { const j = i + +b.dataset.mv; [ids[i], ids[j]] = [ids[j], ids[i]]; if (await order(ids)) again('Order saved.'); }
        else if ('cover' in b.dataset) { ids.splice(i, 1); ids.unshift(p.id); if (await order(ids)) again(p.review_state === 'approved' ? 'Cover changed.' : 'Moved to the top. It becomes the cover once approved.'); }
        else if ('ok' in b.dataset) { if (await review([p.id], true)) again('Approved.'); }
        else if ('no' in b.dataset) { if (await review([p.id], false)) again('Not approved. The reason is shown with the file.'); }
        else if ('rm' in b.dataset) {
          if (!confirm(`Remove this ${(MEDIA_KIND[p.kind] || 'image').toLowerCase()} from the listing?`)) return;
          const { data: gone, error: er } = await sb.from('listing_media').delete().eq('id', p.id).select('id');
          if (er || !(gone || []).length) { say(er ? nice(er) : 'This file could not be removed.'); return; }
          await sb.storage.from(IMG).remove([p.path, p.thumb_path].filter(Boolean));
          again('Removed.');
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
      again((bro ? 'Brochure replaced.' : 'Brochure added.') + (boss ? '' : ' It waits for approval before it shows.'));
    });
    const bb = $('[data-bro]', d);
    bb.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b || !bro) return;
      if ('ok' in b.dataset) { if (await review([bro.id], true)) again('Brochure approved.'); }
      else if ('no' in b.dataset) { if (await review([bro.id], false)) again('Brochure not approved.'); }
      else if ('rmb' in b.dataset) {
        if (!confirm('Remove the brochure from this listing?')) return;
        const { data: gone, error: er } = await sb.from('listing_media').delete().eq('id', bro.id).select('id');
        if (er || !(gone || []).length) { say(er ? nice(er) : 'The brochure could not be removed.'); return; }
        await sb.storage.from(PDF).remove([bro.path]);
        again('Brochure removed.');
      }
    });
    if (!inTab) d.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* BL-025: the CRM queue. Every website enquiry gets one entry; the Edge Function "crm-sync" sends it and records the CRM lead id.
     Customer assignment and follow-up stay in the CRM. Only Super Admin sees this tab or can send again. */
  const SYNC = { held: 'Held (sending off)', pending: 'Pending', sending: 'Processing', delivered: 'Synced', failed: 'Failed',
    uncertain: 'Reconciliation required', duplicate: 'Duplicate (older rule)' };
  const SYNC_TYPE = { site_visit: 'Site visit', callback: 'Call back', price: 'Price sheet', shortlist: 'Requirement', second_opinion: 'Second opinion', eoi: 'EOI' };
  const syncKick = () => { if (window.BLLead && window.BLLead.crmKick) window.BLLead.crmKick(); };
  async function cCrm(box) {
    const [st, ob, lr] = await Promise.all([
      sb.from('settings').select('value').eq('key', 'crm_delivery').maybeSingle(),
      sb.from('outbox').select('id, state, payload, enquiry_ref, crm_lead_id, attempts, last_error, last_attempt_at, created_at, delivered_at, reconciled_at')
        .order('id', { ascending: false }).limit(300),
      // QA 23 Dec (BL-QA-003): the note each sync run leaves (when, whether the CRM login is set, what it did)
      sb.from('settings').select('value').eq('key', 'crm_sync_last_run').maybeSingle(),
    ]);
    const mode = st.data ? st.data.value : 'held', rows = ob.data || [];
    const run = lr && !lr.error && lr.data ? lr.data.value : undefined;
    const runLine = run === undefined ? '' : !run || !run.at
      ? '<p class="mute"><b>The sync has not run yet.</b> It runs every 5 minutes once the schedule is set up, and right after each enquiry.</p>'
      : `<p class="mute">Last sync run ${whenT(run.at)}${run.configured ? '' : '.'}${run.configured ? `: ${['delivered', 'retry', 'failed', 'uncertain'].map(k => [k, (run.counts || {})[k] || 0]).filter(x => x[1]).map(([k, x]) => x + ' ' + ({ delivered: 'synced', retry: 'to try again', failed: 'failed', uncertain: 'to reconcile' })[k]).join(', ') || 'nothing to send'}.` : ''}
         ${run.configured ? '' : ' <b>The CRM login is not set, so nothing can be sent.</b> Add the two CRM login secrets in Supabase, under Edge Functions, Secrets.'}
         ${run.configured && (run.counts || {}).auth_failed ? ' <b>The CRM refused the login in that run, so it stopped.</b> Check the two CRM login secrets in Supabase, then use Send now on the failed enquiry.' : ''}
         ${Date.now() - Date.parse(run.at) > 20 * 60000 ? ' The last run was over 20 minutes ago: the 5-minute schedule may not be running.' : ''}</p>`;
    const n = k => rows.filter(o => o.state === k).length;
    const kind = o => { const c = o.payload.context || {}; const k = c.intent || c.kind || o.payload.property_interest || ''; return SYNC_TYPE[k] || String(k).replace(/_/g, ' '); };
    const act = o => {
      if (o.state === 'uncertain') return `<button class="lk" data-found="${o.id}">Found in CRM</button>${mode === 'on' ? ` <button class="lk" data-retry="${o.id}" data-risky="1">Send again</button>` : ''}`;
      // BL-027: nothing is sent while sending is held, so Send now shows only when it is on.
      if (['failed', 'duplicate', 'held'].includes(o.state)) return `${mode === 'on' ? `<button class="lk" data-retry="${o.id}">Send now</button>` : ''}${o.state === 'failed' ? ` <button class="lk" data-found="${o.id}">Found in CRM</button>` : ''}`;
      return '';
    };
    const actDel = o => `${act(o)} ${o.state === 'sending' ? '' : delBtn('crm', o.id)}`;
    const tile = (k, t) => `<div class="ttile st"><b>${n(k)}</b><span>${t}</span></div>`;
    box.innerHTML = `<div class="cpanel"><h2 class="h-s">Sending to the CRM is ${mode === 'on' ? '<b>on</b>' : '<b>held</b>'}.</h2>
      <p class="mute">${mode === 'on' ? 'New enquiries go to the CRM automatically.' : 'Enquiries wait here. Nothing is sent to the CRM until you turn sending on.'}</p>
      ${runLine}
      <p class="mute">Each website enquiry is sent once. The CRM handles duplicates, assignment and follow-up. “Reconciliation required” means the CRM did not reply clearly, so the lead may already be there: look for the website reference in the CRM before sending again.</p>
      <button class="btn" data-mode="${mode === 'on' ? 'held' : 'on'}">${mode === 'on' ? 'Hold sending' : 'Turn sending on'}</button>
      <p class="done" role="status" hidden></p></div>
      <div class="ttiles">${tile('pending', 'Pending')}${tile('sending', 'Processing')}${tile('delivered', 'Synced')}${tile('failed', 'Failed')}${tile('uncertain', 'Reconciliation required')}${n('held') ? tile('held', 'Held') : ''}</div>
      ${rows.length ? fbar('fc', 'Reference, name or CRM id', [['state', 'Status', [['attention', 'Needs a look (failed or reconciliation)'], ...Object.keys(SYNC).filter(k => n(k)).map(k => [k, SYNC[k]])]]]) : ''}
      <div class="ctable-wrap" tabindex="0" role="region" aria-label="Table, scrolls sideways on small screens"><table class="ct"><thead><tr><th>Enquiry</th><th>Type</th><th>Lead</th><th>Status</th><th>CRM lead id</th><th>Tries</th><th>Last attempt</th><th>Reason</th><th></th></tr></thead><tbody>
      ${rows.map(o => `<tr data-s="${srch(o.enquiry_ref, o.payload.lead_name, o.crm_lead_id, o.id)}" data-f-state="${esc(o.state)}${['failed', 'uncertain'].includes(o.state) ? ' attention' : ''}">${cell(esc(o.enquiry_ref || '#' + o.id))}${cell(esc(kind(o)))}${cell(esc(o.payload.lead_name || ''))}${cell('<span class="tag ' + esc(o.state) + '">' + esc(SYNC[o.state] || o.state) + '</span>')}${cell(o.crm_lead_id ? '<code>' + esc(o.crm_lead_id) + '</code>' : '')}${cell(o.attempts)}${cell(whenT(o.last_attempt_at))}${cell(esc(o.last_error || ''))}<td>${actDel(o)}</td></tr>`).join('') || '<tr><td colspan="9" class="mute">No website enquiries yet.</td></tr>'}
      </tbody></table></div><p class="done" data-delmsg role="status" hidden></p>`;
    if (rows.length) wireFilter(box, 'fc', 'enquiries');
    wireDelete(box, () => cCrm(box));
    const msg = $('.done', box), again = () => { syncKick(); setTimeout(() => { if (box.isConnected) cCrm(box); }, 2500); };
    $('[data-mode]', box).addEventListener('click', async e => {
      const m = e.currentTarget.dataset.mode;
      if (m === 'on' && !confirm('Turn sending on? Held and new enquiries will go to the Brickloop CRM.')) return;
      if (await rpc('set_crm_delivery', { mode: m }, msg)) { if (m === 'on') again(); else cCrm(box); }
    });
    $$('[data-retry]', box).forEach(b => b.addEventListener('click', async () => {
      const risky = b.dataset.risky === '1';
      if (!confirm(risky ? 'The CRM may already have this lead. Send it again only if you have checked the CRM and it is not there. Send again?' : 'Send this enquiry to the CRM now?')) return;
      if (await rpc('retry_delivery', { item: +b.dataset.retry }, msg)) { cCrm(box); again(); }
    }));
    $$('[data-found]', box).forEach(b => b.addEventListener('click', async () => {
      const id = prompt('This marks the enquiry as Synced without sending it. Paste the lead id from the CRM if you have it (optional):', '');
      if (id === null) return;
      if (await rpc('reconcile_delivery', { item: +b.dataset.found, crm_id: id.trim() || null, note: null }, msg)) cCrm(box);
    }));
  }

  async function cPeople(box) {
    PEOPLE = null;
    const [list, pend] = await Promise.all([people(), sb.from('pending_roles').select('email, role, added_at').order('added_at', { ascending: false })]);
    const me = session.user.id, ROLES = ['advisor', 'listings_editor', 'admin', 'partner'];
    const team = list.filter(p => p.roles.some(r => r !== 'member')), isOff = p => !!p.deactivated_at;
    const until = t => new Date(new Date(t).getTime() + INVITE_DAYS * 864e5), expired = t => until(t).getTime() < Date.now();
    box.innerHTML = `<div class="ttiles">
        <div class="ttile st"><b>${list.length}</b><span>People with an account</span></div>
        <div class="ttile st"><b>${team.length}</b><span>On the Brickloop team</span></div>
        <div class="ttile st"><b>${list.filter(p => p.roles.includes('admin') && !isOff(p)).length}</b><span>Super Admins</span></div>
        <div class="ttile st"><b>${(pend.data || []).filter(x => !expired(x.added_at)).length}</b><span>Waiting for first sign-in</span></div>
        ${list.some(isOff) ? `<div class="ttile st"><b>${list.filter(isOff).length}</b><span>Deactivated</span></div>` : ''}</div>
      <form class="cpanel cform2 padd" novalidate aria-labelledby="padh"><h2 class="h-s" id="padh">Add someone to the team</h2>
        <p class="mute">Enter the email they will sign in with. If they already have an account the role applies now. If not, it applies the first time they sign in from a link sent to that email, within ${INVITE_DAYS} days. Nobody gets a password.</p>
        <label class="inp"><span>Email</span><input type="email" id="pa-email" autocomplete="off" required></label>
        ${sel('pa-role', 'Role', ROLES.map(r => [r, ROLE_NAME[r]]), 'advisor')}
        <button class="btn" type="submit">Add</button><p class="done" role="status" hidden></p></form>
      ${(pend.data || []).length ? `<h2 class="h-s">Waiting for their first sign-in</h2><ul class="pend">${pend.data.map(x => `<li><b>${esc(x.email)}</b> <span class="mute">${esc(ROLE_NAME[x.role] || x.role)} · added ${when(x.added_at)} · ${expired(x.added_at) ? 'expired, add them again to renew' : 'expires ' + when(until(x.added_at))}</span>
        ${expired(x.added_at) ? '' : `<button class="lk" data-invite="${esc(x.email)}">Email a sign-in link</button>`} <button class="lk" data-cancel="${esc(x.email)}" data-r="${esc(x.role)}">Cancel</button></li>`).join('')}</ul>` : ''}
      <h2 class="h-s">Everyone</h2>
      <details class="rkey"><summary>What each role can do</summary><dl class="kv">${ROLES.map(r => `<div><dt>${ROLE_NAME[r]}</dt><dd>${esc(ROLE_SAYS[r])}</dd></div>`).join('')}<div><dt>Member</dt><dd>Every signed-in person: saved homes, requests and EOIs</dd></div></dl></details>
      ${fbar('fp', 'Name, email or mobile', [['role', 'Role', [['team', 'Brickloop team'], ['member', 'Members only'], ...ROLES.map(r => [r, ROLE_NAME[r]]), ...(list.some(isOff) ? [['off', 'Deactivated']] : [])]]])}
      <div class="ctable-wrap" tabindex="0" role="region" aria-label="Table, scrolls sideways on small screens"><table class="ct"><thead><tr><th>Person</th><th>Signed in</th><th>Roles</th><th>Add a role</th></tr></thead><tbody>
      ${list.map(p => { const extra = p.roles.filter(r => r !== 'member'); return `<tr data-s="${srch(p.full_name, p.email, p.phone)}" data-f-role="${esc([...p.roles, extra.length ? 'team' : '', isOff(p) ? 'off' : ''].join(' '))}">
        <td><b>${esc(p.full_name || 'No name yet')}</b>${p.id === me ? ' <span class="label">You</span>' : ''}${isOff(p) ? ' <span class="label">Deactivated</span>' : ''}<br><span class="mute">${esc(p.email || '')}${p.phone ? ' · ' + esc(p.phone) : ''}</span>
          ${isOff(p) ? `<br><span class="mute">Deactivated ${when(p.deactivated_at)}: ${esc(p.deactivation_reason || '')}</span> <button class="lk" data-react="${p.id}">Reactivate</button>` : p.id !== me && 'deactivated_at' in p ? `<br><button class="lk" data-deact="${p.id}">Deactivate</button>` : ''}${p.id !== me && !p.roles.includes('admin') ? ` ${delBtn('person', p.id, 'Delete account')}` : ''}</td>
        ${cell(p.last_sign_in_at ? whenT(p.last_sign_in_at) : '<span class="mute">Never</span>')}
        <td class="roles">${p.roles.map(r => r === 'member' || (r === 'admin' && p.id === me) ? `<span class="label">${ROLE_NAME[r] || esc(r)}</span>` : `<button class="chip" data-rev="${esc(r)}" data-u="${p.id}" aria-label="Remove ${ROLE_NAME[r] || esc(r)} from ${esc(p.full_name || p.email || 'this person')}">${ROLE_NAME[r] || esc(r)} <i aria-hidden="true">×</i></button>`).join(' ')}</td>
        <td><label class="sr" for="g-${p.id}">Role to add for ${esc(p.full_name || p.email || 'this person')}</label><select id="g-${p.id}" class="mini"><option value="">Choose</option>${ROLES.filter(r => !p.roles.includes(r)).map(r => `<option value="${r}">${ROLE_NAME[r]}</option>`).join('')}</select> <button class="lk" data-grant="${p.id}">Add</button></td></tr>`; }).join('')}
      </tbody></table></div><p class="done" id="pmsg" data-delmsg role="status" hidden></p>`;
    const msg = $('#pmsg'), nameOf = id => whoName(id, list);
    wireFilter(box, 'fp', 'people');
    wireDelete(box, () => cPeople(box));
    const f = $('.padd', box), fm = $('.done', f);
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const em = $('#pa-email', f).value.trim().toLowerCase(), r = $('#pa-role', f).value;
      fm.hidden = false;
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { fm.textContent = 'Please enter a full email address.'; return; }
      if (r === 'admin' && !confirm(`Make ${em} a Super Admin? Super Admins control everything, including people and roles.`)) return;
      const { data, error } = await sb.rpc('admin_add_person', { person_email: em, r });
      if (error) { fm.textContent = nice(error); return; }
      await cPeople(box);
      const m2 = $('#pmsg'); m2.hidden = false;
      m2.textContent = data === 'granted' ? `${ROLE_NAME[r]} role added for ${em}.` : `${em} gets the ${ROLE_NAME[r]} role the first time they sign in.`;
    });
    $$('[data-cancel]', box).forEach(b => b.addEventListener('click', async () => { if (await rpc('admin_cancel_pending', { person_email: b.dataset.cancel, r: b.dataset.r }, msg)) cPeople(box); }));
    // The standard Supabase sign-in email, sent to the invited address. Its role applies once they open the link.
    $$('[data-invite]', box).forEach(b => b.addEventListener('click', async () => {
      const em = b.dataset.invite;
      if (!confirm(`Email a Brickloop sign-in link to ${em}? Their role applies once they open it.`)) return;
      b.disabled = true;
      const { error } = await sb.auth.signInWithOtp({ email: em, options: { shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname } });
      b.disabled = false; msg.hidden = false;
      msg.textContent = error ? nice(error) : `Sign-in link sent to ${em}. It can take a minute, and may land in spam.`;
    }));
    $$('[data-deact]', box).forEach(b => b.addEventListener('click', async () => {
      const who = nameOf(b.dataset.deact);
      const why = prompt(`Deactivate ${who}? They are signed out everywhere, cannot sign in, and lose every team permission until a Super Admin reactivates them. Their roles and records are kept.\n\nReason (kept in the audit log):`);
      if (why == null) return;
      if (!why.trim()) { msg.hidden = false; msg.textContent = 'Please give a reason.'; return; }
      if (await rpc('admin_deactivate_user', { target: b.dataset.deact, reason: why.trim().slice(0, 500) }, msg)) { await cPeople(box); const m2 = $('#pmsg'); m2.hidden = false; m2.textContent = `${who} is deactivated and signed out everywhere.`; }
    }));
    $$('[data-react]', box).forEach(b => b.addEventListener('click', async () => {
      const who = nameOf(b.dataset.react);
      if (!confirm(`Reactivate ${who}? They can sign in again with the roles shown.`)) return;
      if (await rpc('admin_reactivate_user', { target: b.dataset.react }, msg)) { await cPeople(box); const m2 = $('#pmsg'); m2.hidden = false; m2.textContent = `${who} can sign in again.`; }
    }));
    $$('[data-grant]', box).forEach(b => b.addEventListener('click', async () => {
      const r = $('#g-' + b.dataset.grant).value; if (!r) return;
      if (r === 'admin' && !confirm(`Make ${nameOf(b.dataset.grant)} a Super Admin? Super Admins control everything, including people and roles.`)) return;
      if (await rpc('grant_role', { target: b.dataset.grant, r }, msg)) { await cPeople(box); const m2 = $('#pmsg'); m2.hidden = false; m2.textContent = `${ROLE_NAME[r]} role added for ${nameOf(b.dataset.grant)}.`; }
    }));
    $$('[data-rev]', box).forEach(b => b.addEventListener('click', async () => {
      const r = b.dataset.rev;
      if (!confirm(`Remove the ${ROLE_NAME[r] || r} role from ${nameOf(b.dataset.u)}?`)) return;
      if (await rpc('revoke_role', { target: b.dataset.u, r }, msg)) { await cPeople(box); const m2 = $('#pmsg'); m2.hidden = false; m2.textContent = `${ROLE_NAME[r] || r} role removed from ${nameOf(b.dataset.u)}.`; }
    }));
  }

  const FIELD_NAME = { ...Object.fromEntries(LF.map(([k, t]) => [k, t.split(',')[0].toLowerCase()])), price_from_inr: 'price from', all_in_from_inr: 'all-in cost',
    all_in_note: 'all-in note', availability: 'availability', accepts_enquiries: 'taking enquiries', eoi_open: 'taking EOIs', is_sample: 'sample or real', life_profile: 'Life Profile', selection_reason: 'why we selected it', selection_compromise: 'the compromise',
    amenities: 'amenities', specifications: 'specifications', map_lat: 'map pin', map_lng: 'map pin',
    development: 'development and neighbourhood', strengths: 'key strengths', carpet_sqft_min: 'smallest size', carpet_sqft_max: 'largest size', featured: 'featured', featured_order: 'featured position' };
  const AREA = { project_notes: 'Internal notes', projects: 'Listing', listing_media: 'Listing media', project_changes: 'Listing change', briefs: 'Enquiry', eois: 'EOI', user_roles: 'Role', pending_roles: 'Team invite', user_deactivations: 'Account access', settings: 'Setting', client_stories: 'Testimonial',
    outbox: 'CRM queue', assessments: 'Assessment', assessment_versions: 'Assessment', second_opinions: 'Second opinion', market_snapshots: 'Market figures', infra_projects: 'Corridor data' };
  const auditSays = a => {
    const t = a.table_name, x = a.after || {}, b = a.before || {};
    if (t === 'user_roles') return a.action === 'insert' ? `${ROLE_NAME[x.role] || x.role} role given` : `${ROLE_NAME[b.role] || b.role} role removed`;
    if (t === 'user_deactivations') return a.action === 'insert' ? `Account deactivated: ${x.reason || ''}` : 'Account reactivated';
    if (t === 'pending_roles') return a.action === 'insert' ? `${ROLE_NAME[x.role] || x.role} role kept for ${x.email}` : `Waiting ${ROLE_NAME[b.role] || b.role} role cleared for ${b.email}`;
    if (t === 'settings' && typeof a.after === 'string') return `CRM sending ${a.after === 'on' ? 'turned on' : 'held'}`;
    // 29 Dec 2026: a CRM sync run is recorded only when it had a problem, so say what the problem was
    if (t === 'settings' && x.key === 'crm_sync_last_run') {
      const v = x.value || {}, c = v.counts || {};
      if (!v.configured) return 'CRM sync ran without the CRM login, so nothing was sent';
      const bits = [['failed', 'failed'], ['retry', 'to try again'], ['uncertain', 'to reconcile']].filter(([k]) => +c[k] > 0).map(([k, w]) => `${c[k]} ${w}`);
      return `CRM sync problem${c.auth_failed ? ': the CRM refused the login' : ''}${bits.length ? (c.auth_failed ? '; ' : ': ') + bits.join(', ') : ''}`;
    }
    if (t === 'settings' && x.key === 'quiet_logs_since') return 'Routine successes stopped being logged; only errors and warnings are kept';
    if (t === 'settings') return `${String(x.key || '').replace(/_/g, ' ')} set to ${JSON.stringify(x.value)}`;
    if (t === 'projects' && a.action === 'update' && b.listing_state !== x.listing_state) {
      const why = x.listing_state === 'delisted' ? x.delist_reason : x.listing_state === 'draft' && b.listing_state !== 'delisted' ? x.review_note : '';
      const verb = b.listing_state === 'published' && x.listing_state === 'draft' ? 'unpublished' : b.listing_state === 'in_review' && x.listing_state === 'draft' ? (why ? 'returned for corrections' : 'taken back to draft') : '';
      return `${x.name || a.row_id}: ${verb || (LSTATE[b.listing_state] || b.listing_state) + ' to ' + (LSTATE[x.listing_state] || x.listing_state)}${why ? ' (' + why + ')' : ''}`;
    }
    if (t === 'outbox') return a.action === 'crm_retry' ? `Enquiry sent to the CRM again (was ${SYNC[b.state] || b.state || 'unknown'})` : a.action === 'crm_reconcile' ? `Marked as found in the CRM${x.crm_lead_id ? ' (lead ' + x.crm_lead_id + ')' : ''}` : `${a.action} CRM queue`;
    if (t === 'projects' && a.action === 'update' && 'featured' in x && (b.featured !== x.featured || b.featured_order !== x.featured_order)) {
      return `${x.name || a.row_id}: ${x.featured ? 'featured' + (x.featured_order ? ' at position ' + x.featured_order : '') : 'no longer featured'}`;
    }
    if (t === 'projects' && a.action === 'update') {
      const changed = Object.keys(FIELD_NAME).filter(k => JSON.stringify(b[k] ?? null) !== JSON.stringify(x[k] ?? null)).map(k => FIELD_NAME[k]).filter((n, i, all) => all.indexOf(n) === i);
      return `${x.name || b.name || a.row_id}: edited${changed.length ? ' (' + changed.join(', ') + ')' : ''}`;
    }
    if (t === 'projects') return `${x.name || b.name || a.row_id}: ${a.action === 'insert' ? 'created' : a.action === 'delete' ? 'deleted' : 'edited'}`;
    if ((t === 'briefs' || t === 'eois') && a.action === 'update') {
      if (b.status !== x.status) return `Status ${STATUS[b.status] || b.status} to ${STATUS[x.status] || x.status}`;
      if (b.assigned_advisor !== x.assigned_advisor) return 'Advisor assigned';
    }
    if (t === 'briefs' && a.action === 'insert') return `New enquiry${x.source ? ' from ' + x.source : ''}`;
    if (t === 'listing_media') {
      const nm = MEDIA_KIND[x.kind || b.kind] || 'File';
      if (a.action === 'update' && b.review_state !== x.review_state && x.review_state !== 'pending') return `${nm} ${x.review_state === 'approved' ? 'approved' : 'not approved'}${x.review_note ? ': ' + x.review_note : ''}`;
      if (a.action === 'update' && b.kind && b.kind !== x.kind) return `${MEDIA_KIND[b.kind] || b.kind} marked as ${nm.toLowerCase()}`;
      if (a.action === 'update' && b.position !== x.position && b.caption === x.caption && b.path === x.path) return `${nm} moved`;
      return `${nm} ${a.action === 'insert' ? 'added' : a.action === 'delete' ? 'removed' : 'changed'}`;
    }
    if (t === 'client_stories') {
      const who = x.byline || b.byline || 'Testimonial', TS = { draft: 'draft', review: 'waiting for approval', published: 'published', archived: 'archived', withdrawn: 'archived' };
      if (a.action === 'insert') return `${who}: created as a draft`;
      if (b.permission && x.permission === false && b.state !== 'draft') return `${who}: client withdrew consent, archived`;
      if (b.state !== x.state) return `${who}: ${TS[b.state] || b.state} to ${TS[x.state] || x.state}${x.review_note && x.state !== 'review' ? ' (' + x.review_note + ')' : ''}`;
      if (b.featured !== x.featured) return `${who}: ${x.featured ? 'featured' : 'no longer featured'}`;
      if (b.position !== x.position && b.quote === x.quote) return `${who}: moved to position ${x.position}`;
      return `${who}: edited`;
    }
    if (t === 'project_changes') return a.action === 'insert' ? 'Change proposed' : x.state === 'rejected' ? `Change not approved${x.review_note ? ': ' + x.review_note : ''}` : `Change ${x.state || 'updated'}`;
    return `${a.action} ${t}`;
  };
  async function cAudit(box) {
    const [lg, list] = await Promise.all([sb.from('audit_log').select('id, at, actor, action, table_name, row_id, before, after').order('at', { ascending: false }).limit(1000), people()]);
    if (lg.error) { box.innerHTML = `<p>${esc(nice(lg.error))}</p>`; return; }
    const data = lg.data, actors = [...new Set(data.map(a => a.actor || 'system'))];
    const subject = a => ['user_roles', 'user_deactivations'].includes(a.table_name) ? whoName((a.after || a.before || {}).user_id, list) : (a.row_id || '');
    box.innerHTML = `<div class="crow"><p class="mute">Every change to listings, enquiries, roles and settings, newest first. What clients wrote in their requests is never copied here.</p>${data.length ? '<button class="btn ghost" data-csv>Download shown as CSV</button>' : ''}</div>
      ${fbar('fa', 'Listing, person or change', [['area', 'Area', Object.entries(AREA).filter(([k]) => data.some(a => a.table_name === k))], ['who', 'Who', actors.map(x => [x, esc(x === 'system' ? 'System or website' : whoName(x, list))])]])}
      <div class="ctable-wrap" tabindex="0" role="region" aria-label="Table, scrolls sideways on small screens"><table class="ct"><thead><tr><th>When</th><th>Who</th><th>Area</th><th>What changed</th><th>Record</th></tr></thead><tbody>
      ${data.map(a => `<tr data-s="${srch(auditSays(a), subject(a), whoName(a.actor, list))}" data-f-area="${esc(a.table_name)}" data-f-who="${esc(a.actor || 'system')}" data-id="${a.id}">${cell(whenT(a.at))}${cell(esc(a.actor ? whoName(a.actor, list) : 'System or website'))}${cell(esc(AREA[a.table_name] || a.table_name))}${cell(esc(auditSays(a)))}${cell('<span class="mute">' + esc(subject(a)) + '</span>')}</tr>`).join('') || '<tr><td colspan="5" class="mute">No changes yet.</td></tr>'}
      </tbody></table></div>`;
    if (!data.length) return;
    const shown = wireFilter(box, 'fa', 'changes'), byId = Object.fromEntries(data.map(a => [String(a.id), a]));
    $('[data-csv]', box).addEventListener('click', () => csv(`brickloop-audit-${today()}.csv`, ['When', 'Who', 'Area', 'What changed', 'Record'],
      shown().map(tr => byId[tr.dataset.id]).map(a => [a.at, a.actor ? whoName(a.actor, list) : 'System or website', AREA[a.table_name] || a.table_name, auditSays(a), subject(a)])));
  }

  /* ================= Life Profile: anonymous funnel (BL-003 revision) ================= */
  // Counts visits, not people. The events hold no answers, budgets, places or contact details.
  async function cDiscovery(box, days) {
    const d = [7, 30, 90].includes(+days) ? +days : 30;
    const { data: s, error } = await sb.rpc('discovery_summary', { p_days: d });
    if (error) { box.innerHTML = `<p>${esc(/discovery_summary|does not exist|schema cache/i.test(error.message || '') ? 'Life Profile measurement is not switched on in the database yet.' : nice(error))}</p>`; return; }
    const n = k => Number(s[k] || 0), pc = (a, b) => b ? `${Math.round(100 * a / b)}%` : '·';
    const tile = (v, t) => `<div class="ttile"><b>${esc(String(v))}</b><span>${esc(t)}</span></div>`;
    box.innerHTML = `<div class="crow"><p class="mute">Anonymous visits to the homepage Life Profile. A visit is one browser tab. Answers, budgets, places and contact details are never recorded. The 15-second target is a hypothesis to check against these numbers.</p>
      <p>${[7, 30, 90].map(x => x === d ? `<b>Last ${x} days</b>` : `<a class="lk" href="#/console/discovery/${x}">Last ${x} days</a>`).join(' · ')}</p></div>
      <h2 class="h-s">Completion</h2><div class="ttiles">
        ${tile(n('viewed'), 'Saw the Life Profile')}${tile(n('started'), 'Started')}${tile(n('completed'), 'Completed')}
        ${tile(pc(n('completed'), n('started')), 'Completed, of those who started')}
        ${tile(s.median_seconds == null ? '·' : s.median_seconds + ' s', 'Median time to complete')}
        ${tile(s.p75_seconds == null ? '·' : s.p75_seconds + ' s', 'Three in four finish within')}
        ${tile(pc(n('completed_within_15s'), n('completed')), 'Finished within 15 seconds')}</div>
      <h2 class="h-s">Where people stop</h2><div class="ttiles">
        ${tile(n('skipped_at_start'), 'Skipped to all homes')}${tile(n('stopped_at_step_1'), 'Stopped at step 1')}
        ${tile(n('stopped_at_step_2'), 'Stopped at step 2')}${tile(n('stopped_at_step_3'), 'Stopped at step 3')}</div>
      <h2 class="h-s">After the results</h2><div class="ttiles">
        ${tile(n('saw_results'), 'Saw results')}${tile(pc(n('opened_a_home'), n('saw_results')), 'Opened a home')}
        ${tile(pc(n('refined'), n('saw_results')), 'Refined their choices')}
        ${tile(pc(n('enquired_after_completing'), n('completed')), 'Started an enquiry after completing')}</div>
      <div id="lsSum"><p class="mute">Loading the lifestyle stories…</p></div>`;
    lifestyle($('#lsSum', box), d);
  }
  // Different lives. Different homes. (BL-005 + BL-006): the same anonymous events, by story
  async function lifestyle(box, d) {
    if (!box) return;
    const { data: s, error } = await sb.rpc('lifestyle_summary', { p_days: d });
    if (error) { box.innerHTML = `<h2 class="h-s">Lifestyle stories</h2><p>${esc(/lifestyle_summary|does not exist|schema cache/i.test(error.message || '') ? 'Lifestyle story measurement is not switched on in the database yet.' : nice(error))}</p>`; return; }
    const n = k => Number(s[k] || 0), pc = (a, b) => b ? `${Math.round(100 * a / b)}%` : '·';
    const tile = (v, t) => `<div class="ttile"><b>${esc(String(v))}</b><span>${esc(t)}</span></div>`;
    const NAME = { time: 'Time', space: 'Space', family: 'Family', quiet: 'Quiet', freedom: 'Freedom' };
    box.innerHTML = `<h2 class="h-s">Lifestyle stories</h2>
      <p class="mute">Visits that saw Different lives. Different homes. Calculator numbers are never recorded. A home opened or an enquiry counts for a story when it follows that story's button in the same visit.</p>
      <div class="ttiles">${tile(n('saw_section'), 'Saw the stories')}${tile(pc(n('interacted'), n('saw_section')), 'Interacted')}
        ${tile(n('calculator_opened'), 'Opened the time calculator')}${tile(n('calculator_adjusted'), 'Changed a number')}${tile(n('calculator_completed'), 'Finished with a result')}</div>
      <div class="ctable-wrap" tabindex="0" role="region" aria-label="Table, scrolls sideways on small screens"><table class="ct"><thead><tr><th>Story</th><th>Viewed</th><th>Chose its button</th><th>Saw homes</th><th>Opened a home</th><th>Enquired</th><th>Asked us to search</th></tr></thead><tbody>
        ${(s.stories || []).map(r => `<tr><td>${esc(NAME[r.story] || r.story)}</td><td>${r.viewed}</td><td>${r.chose} (${pc(r.chose, r.viewed)})</td><td>${r.matches}</td><td>${r.opened_home} (${pc(r.opened_home, r.chose)})</td><td>${r.enquired} (${pc(r.enquired, r.chose)})</td><td>${r.sourcing}</td></tr>`).join('')}
      </tbody></table></div>`;
  }

  /* ================= Today: what needs the team next, by role ================= */
  // BL-028: every number is an exact count from the database (not a capped list), and each tile opens the matching filtered list.
  // Tiles the person cannot act on are left out; the people counts live on People and roles.
  /* 30 Dec 2026 (listing simplification): the Overview shows only what someone can act on. Listings by status and those that
     need their details verified, new enquiries, failed CRM deliveries, what waits for approval, and recent changes that matter
     to the business. No raw figures that need no action, no CRM heartbeat lines and no visitor analytics. */
  const MEANINGFUL = ['projects', 'project_changes', 'listing_media', 'client_stories', 'user_roles', 'pending_roles', 'user_deactivations', 'second_opinions', 'builders'];
  async function cToday(box) {
    // 29 Dec 2026: files a Super Admin's earlier delete could not remove from storage are tried again here.
    if (has('admin')) purgeFiles().catch(() => {});
    const canEnq = has('advisor'), canList = has('listings_editor') || has('approver'), admin = has('admin'), media = canMedia();
    const none = Promise.resolve({ count: 0, data: [] });
    // QA 23 Dec (BL-QA-005): count with one column the person may read.
    const KEY = { pending_roles: 'email' };
    const cnt = (t, f) => { let q = sb.from(t).select(KEY[t] || 'id', { count: 'exact', head: true }); return f ? f(q) : q; };
    const ask = {
      // A curated portfolio is small, so the listing figures come from one read of every listing.
      listings: canList ? sb.from('projects').select('id, name, listing_state, is_sample, checked_on, sources, review_note, updated_at') : none,
      changes: admin ? cnt('project_changes', q => q.eq('state', 'submitted')) : none,
      mediaWait: admin ? cnt('listing_media', q => q.eq('review_state', 'pending')) : none,
      stories: media ? cnt('client_stories', q => q.eq('state', 'review')) : none,
      opinions: admin ? cnt('second_opinions', q => q.eq('state', 'submitted')) : none,
      fresh: canEnq ? cnt('advisor_inbox', q => q.eq('status', 'received')) : none,
      failed: admin ? cnt('outbox', q => q.in('state', ['failed', 'uncertain'])) : none,
      next: canEnq ? sb.from('advisor_inbox').select('id, ref, item, kind, payload, project_name, full_name, status, created_at').eq('status', 'received').order('created_at').limit(6) : none,
    };
    const keys = Object.keys(ask), got = await Promise.all(keys.map(k => ask[k]));
    const R = Object.fromEntries(keys.map((k, i) => [k, got[i]]));
    const broken = keys.filter(k => R[k].error);
    const n = k => R[k].error ? null : R[k].count || 0;
    const L0 = R.listings.error ? null : R.listings.data || [];
    const lc = f => L0 ? L0.filter(f).length : null;
    const LN = { published: lc(r => r.listing_state === 'published'), draft: lc(r => r.listing_state === 'draft'), review: lc(r => r.listing_state === 'in_review'), verify: lc(needsCheck),
      returned: lc(r => r.listing_state === 'draft' && r.review_note) };
    let h = broken.length ? `<p class="done" role="status">Some figures could not be loaded (${broken.length}). <button class="lk" data-today-retry>Try again</button></p>` : '';
    const show = x => x == null ? '·' : x;
    const kpi = (x, label, sub, href, tone) => `<a class="ckpi${tone && x ? ' ' + tone : ''}" href="${href}"><span>${esc(label)}</span><b>${show(x)}</b><small>${esc(sub)}</small></a>`;
    const kp = [];
    if (canList) kp.push(kpi(LN.published, 'Published listings', 'Live on the site', '#/console/listings?state=published'),
      kpi(LN.draft, 'Draft listings', LN.returned ? `${LN.returned} sent back with a note` : 'Not yet sent for approval', '#/console/listings?state=draft'),
      kpi(LN.review, 'Awaiting approval', admin ? 'Yours to approve' : 'With a Super Admin', '#/console/listings?state=in_review', admin ? 'hot' : ''),
      kpi(LN.verify, 'Need verification', `No source, or last checked over ${VERIFY_DAYS} days ago`, '#/console/listings?check=need', 'warn'));
    if (canEnq) kp.push(kpi(n('fresh'), 'New enquiries', 'Not yet reviewed', '#/console/enquiries?status=received', 'hot'));
    if (admin) kp.push(kpi(n('failed'), 'Failed CRM deliveries', n('failed') ? 'Open the CRM queue to resend' : 'Every enquiry reached the CRM', '#/console/crm?state=attention', 'warn'));
    if (kp.length) h += `<div class="ckpis">${kp.join('')}</div>`;
    const row = (x, t, href, tone) => `<a class="crw" href="${href}"><span>${esc(t)}</span><b class="${x ? tone || '' : 'zero'}">${show(x)}</b></a>`;
    const card = (title, extra, body) => `<section class="ccard"><div class="cch"><h2 class="h-s">${title}</h2>${extra || ''}</div>${body}</section>`;
    const next = (R.next.data || []);
    const left = canEnq ? card('New enquiries', '<a class="lk" href="#/console/enquiries">All enquiries</a>', next.length
      ? `<div class="ctable-wrap" tabindex="0" role="region" aria-label="New enquiries, scrolls sideways on small screens"><table class="ct"><thead><tr><th>Ref</th><th>Kind</th><th>Client</th><th>Received</th></tr></thead><tbody>${next.map(r => `<tr><td><a class="lk" href="#/console/enquiries/${esc(r.id)}">${esc(r.ref)}</a></td>${cell(esc(r.item === 'eoi' ? 'EOI: ' + (r.project_name || '') : KIND_NAME(r.kind, r.payload)))}${cell(esc(r.full_name || ''))}${cell(when(r.created_at))}</tr>`).join('')}</tbody></table></div>`
      : '<p class="mute cpad">Nothing new.</p>') : '';
    // Pending actions: only the lines with something waiting.
    const pend = [];
    if (admin) [[LN.review, 'Listings to approve', '#/console/listings?state=in_review'], [n('changes'), 'Listing changes to approve', '#/console/listings'],
      [n('mediaWait'), 'Photos and files to approve', '#/console/media'], [n('stories'), 'Testimonials to approve', '#/console/clients'],
      [n('opinions'), 'Second opinions to approve', '#/console/opinions']].forEach(([x, t, href]) => { if (x) pend.push(row(x, t, href, 'hot')); });
    else if (canList) { if (LN.returned) pend.push(row(LN.returned, 'Listings sent back with a note', '#/console/listings?state=draft', 'hot')); if (media && n('stories')) pend.push(row(n('stories'), 'Testimonials waiting for approval', '#/console/clients')); }
    if (canList && LN.verify) pend.push(row(LN.verify, 'Listings to verify again', '#/console/listings?check=need', 'warn'));
    const right = (canList || admin) ? card('Pending actions', `<span class="mute">${pend.length ? '' : 'All clear'}</span>`, pend.join('') || '<p class="mute cpad">Nothing waiting.</p>') : '';
    if (left || right) h += `<div class="cgrid">${left ? `<div class="cgl">${left}</div>` : ''}${right ? `<div class="cgr">${right}</div>` : ''}</div>`;
    if (admin) {
      // Recent business activity: listings, approvals, media, testimonials and team access. CRM runs, settings and logins stay out.
      const [list, lg] = await Promise.all([people(), sb.from('audit_log').select('id, at, actor, action, table_name, row_id, before, after').in('table_name', MEANINGFUL).order('at', { ascending: false }).limit(8)]);
      h += card('Recent activity', '<a class="lk" href="#/console/audit">Full audit log</a>', (lg.data || []).length
        ? `<ul class="clog">${lg.data.map(a => `<li><span>${esc(auditSays(a))}<small class="mute">${esc(AREA[a.table_name] || a.table_name)} · ${esc(a.actor ? whoName(a.actor, list) : 'System or website')}</small></span><span class="mute">${whenT(a.at)}</span></li>`).join('')}</ul>`
        : '<p class="mute cpad">No changes yet.</p>');
    }
    box.innerHTML = h || '<p class="mute">Nothing to show for your role yet.</p>';
    const again = $('[data-today-retry]', box);
    if (again) again.addEventListener('click', () => { box.innerHTML = '<p class="mute" role="status">Loading…</p>'; cToday(box); });
  }

  window.BLAcct = { setView, getView, sb, has, isStaff, uid, nice, when, whenT, sel, hero, superDelete, delBtn, wireDelete, purgeFiles, isReady: () => ready, signedIn: () => !!session, roles: () => roles.slice(), reload: async () => { session = (await sb.auth.getSession()).data.session; await loadRoles(); saved = null; navLink(); ready = true; } };

  /* ================= Wiring ================= */
  P.add('account', account);
  P.add('work-with-us', work);
  P.add('brief', brief);
  P.add('console', consoleP);
  if (onOurPage()) window.BLRoute(); // replaces the not-found page drawn before these pages existed

  document.addEventListener('click', async e => {
    const s = e.target.closest('[data-save]'); if (s) { e.preventDefault(); await toggleSave(s); if (location.hash === '#/account') window.BLRoute(); return; }
    if (e.target.closest('[data-signout]')) { await signOut(); recall(); $('#page-view').replaceChildren(); location.hash = '#top'; return; }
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
  if (nav && !$('#acctLink')) nav.insertAdjacentHTML('beforeend', '<a id="acctLink" class="acct" href="#/account">Sign in</a>');
  const fcol = $$('footer .cols ul')[2];
  if (fcol) fcol.insertAdjacentHTML('beforeend', '<li><a href="#/work-with-us">Work with us</a></li>');

  // A property page drawn before this file loaded gets its Save button and interest form now.
  const pm = /^#home\/([a-z0-9-]+)$/.exec(location.hash), pv = $('#prop-view'), pl = pm && byId(pm[1]);
  if (pl && pv && !pv.hidden && !$('[data-save]', pv) && !$('#p-eoi', pv)) window.BLHooks.prop(pl, pv);

  sb.auth.onAuthStateChange((ev, s) => {
    const changed = (s && s.user.id) !== uid();
    session = s;
    if (!changed || !ready) return;
    // Do not carry staff-only lookups or an old account's UI into another session.
    roles=[]; PEOPLE=null; saved=null;
    if (!s && onOurPage()) $('#page-view').replaceChildren();
    setTimeout(async () => {
      await loadRoles(); saved = null; navLink();
      document.dispatchEvent(new CustomEvent('bl-session')); // lead.js: fill enquiry forms from the account (BL-QA-002)
      // A request form keeps its own state through sign-in, so it is not redrawn.
      if (onOurPage() && !location.hash.startsWith('#/brief') && !(s && $('.authgate [data-g-email]'))) window.BLRoute();
      const sv = $('#prop-view [data-save]'); if (sv) drawSave(sv.dataset.save);
      paintHearts();
    }, 0);
  });
  (async () => {
    // Back from the emailed link: sign in with the session it carried.
    if (tokens && (!tokens.access_token || !tokens.refresh_token)) linkErr='invalid';
    if (tokens && tokens.access_token && tokens.refresh_token) {
      const { error } = await sb.auth.setSession(tokens);
      if (error) linkErr = 'invalid';
    }
    if (linkErr) history.replaceState(null, '', location.pathname+'#/account');
    const { data } = await sb.auth.getSession();
    session = data.session; await loadRoles(); navLink(); ready = true; paintHearts();
    document.dispatchEvent(new CustomEvent('bl-session'));
    // The page before this file loaded was drawn from the link's address, so draw the right one now.
    if (linkIn || linkErr || onOurPage()) window.BLRoute();
  })();
})();
