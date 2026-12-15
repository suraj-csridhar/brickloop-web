/* A stand-in for the Brickloop database, for the walkthrough only. It answers the same calls the app makes,
   from invented sample data kept in this page. Nothing is sent anywhere, and a reload starts it fresh. */
(() => {
  const now = Date.now(), ago = h => new Date(now - h * 3600e3).toISOString(), stamp = () => new Date().toISOString();
  const rid = p => p + Math.random().toString(36).slice(2, 10).toUpperCase();
  const ME = 'u-asha', ADV = 'u-vikram', RAHUL = 'u-rahul', MEERA = 'u-meera', KARAN = 'u-karan', SUNIL = 'u-sunil', DEEPA = 'u-deepa', ANIL = 'u-anil';
  const SRC = window.BL.listings;

  const T = {
    profiles: [
      { id: ME, full_name: 'Asha Rao', phone: '98450 12345', created_at: ago(240) },
      { id: ADV, full_name: 'Vikram Shetty', phone: '98860 22334', created_at: ago(300) },
      { id: RAHUL, full_name: 'Rahul Menon', phone: '99000 45678', created_at: ago(30) },
      { id: MEERA, full_name: 'Meera Iyer', phone: '97410 98765', created_at: ago(70) },
      { id: KARAN, full_name: 'Karan Mehta', phone: '98801 55667', created_at: ago(150) },
      { id: SUNIL, full_name: 'Sunil Kumar', phone: '99456 11223', created_at: ago(110) },
      { id: DEEPA, full_name: 'Deepa Nair', phone: '98450 77889', created_at: ago(320) },
      { id: ANIL, full_name: 'Anil Kapoor', phone: '98860 44556', created_at: ago(500) },
    ],
    user_roles: [
      { user_id: ME, role: 'member' }, { user_id: KARAN, role: 'member' }, { user_id: SUNIL, role: 'member' }, { user_id: SUNIL, role: 'partner' },
      { user_id: DEEPA, role: 'member' }, { user_id: DEEPA, role: 'listings_editor' }, { user_id: ANIL, role: 'member' }, { user_id: ANIL, role: 'admin' },
      { user_id: ADV, role: 'member' }, { user_id: ADV, role: 'advisor' },
      { user_id: RAHUL, role: 'member' }, { user_id: MEERA, role: 'member' },
    ],
    consents: [
      { user_id: ME, purpose: 'contact_phone', granted: true, at: ago(200) },
      { user_id: ME, purpose: 'contact_whatsapp', granted: true, at: ago(200) },
      { user_id: ME, purpose: 'share_with_developer', granted: true, at: ago(48) },
    ],
    shortlist_items: [
      { user_id: ME, project_id: 'p05', created_at: ago(20) },
      { user_id: ME, project_id: 'p01', created_at: ago(90) },
      { user_id: KARAN, project_id: 'p08', created_at: ago(30) },
      { user_id: KARAN, project_id: 'p03', created_at: ago(50) },
    ],
    briefs: [
      { id: 'b1', ref: 'BL-7F3A21C9', user_id: ME, kind: 'requirements', project_id: null, status: 'matched', contact_channel: 'whatsapp', contact_time: 'Weekday evenings', assigned_advisor: ADV,
        payload: { budget: '₹1 to 2 Cr', localities: 'Hebbal, Yelahanka', configuration: '3 BHK', possession_by: 'Within a year', notes: 'Near a good school' }, created_at: ago(190) },
      { id: 'b2', ref: 'BL-2C9D4E10', user_id: ME, kind: 'second_opinion', project_id: 'p02', status: 'in_review', contact_channel: 'phone', contact_time: '', assigned_advisor: ADV,
        payload: { projects: 'Cubbon Row', stage: 'Visited', concerns: 'Is the price fair for the road?' }, created_at: ago(26) },
      { id: 'b3', ref: 'BL-91AB7720', user_id: RAHUL, kind: 'landowner', project_id: null, status: 'received', contact_channel: 'phone', contact_time: 'Mornings', assigned_advisor: null,
        payload: { relationship: 'The owner', locality: 'Devanahalli', extent: '2 acres', objective: 'Joint development' }, created_at: ago(5) },
      { id: 'b4', ref: 'BL-5E0C3B44', user_id: MEERA, kind: 'tenant_requirement', project_id: null, status: 'needs_info', contact_channel: 'email', contact_time: '', assigned_advisor: ADV,
        payload: { catchment: 'Indiranagar 100 Feet Road', area: '1,800 sq ft', frontage: '25 ft', parking: '4 cars', budget: '₹3 L a month', handover_by: '2027-03' }, created_at: ago(60) },
      { id: 'b5', ref: 'BL-8A61F0D2', user_id: KARAN, kind: 'hni_bulk', project_id: null, status: 'in_review', contact_channel: 'phone', contact_time: 'After 6 pm', assigned_advisor: ADV,
        payload: { capital_range: '₹10 to 25 Cr', locations: 'North Bengaluru', unit_mix: 'Four 3 BHKs in one tower', horizon: '3 to 7 years' }, created_at: ago(140) },
      { id: 'b6', ref: 'BL-3D7E9C05', user_id: SUNIL, kind: 'broker_referral', project_id: null, status: 'in_review', contact_channel: 'whatsapp', contact_time: '', assigned_advisor: null,
        payload: { referral_type: 'A home buyer', summary: 'Family of four relocating from Pune, wants a ready 3 BHK near Whitefield' }, created_at: ago(100) },
    ],
    eois: [
      { id: 'e1', ref: 'EOI-4D2F8A61', user_id: ME, project_id: 'p07', eoi_type: 'Sample EOI (refundable)', status: 'sent_to_developer', developer_receipt: 'sent', contact_channel: 'phone', assigned_advisor: ADV, created_at: ago(46) },
    ],
    enquiry_events: [
      { brief_id: 'b1', kind: 'status', detail: 'received', at: ago(190), visible_to_client: true },
      { brief_id: 'b1', kind: 'assignment', detail: 'Vikram Shetty', at: ago(188), visible_to_client: false },
      { brief_id: 'b1', kind: 'status', detail: 'in_review', at: ago(170), visible_to_client: true },
      { brief_id: 'b1', kind: 'visit', detail: 'Site visit to Tabebuia Heights booked for Saturday', at: ago(120), visible_to_client: true },
      { brief_id: 'b1', kind: 'status', detail: 'matched: three homes shared on WhatsApp', at: ago(96), visible_to_client: true },
      { brief_id: 'b2', kind: 'status', detail: 'received', at: ago(26), visible_to_client: true },
      { brief_id: 'b2', kind: 'status', detail: 'in_review', at: ago(22), visible_to_client: true },
      { brief_id: 'b3', kind: 'status', detail: 'received', at: ago(5), visible_to_client: true },
      { brief_id: 'b4', kind: 'status', detail: 'received', at: ago(60), visible_to_client: true },
      { brief_id: 'b4', kind: 'status', detail: 'needs_info: which months can you move in?', at: ago(40), visible_to_client: true },
      { brief_id: 'b5', kind: 'status', detail: 'received', at: ago(140), visible_to_client: true },
      { brief_id: 'b5', kind: 'status', detail: 'in_review', at: ago(120), visible_to_client: true },
      { brief_id: 'b5', kind: 'follow_up', detail: 'Call booked to go through two towers in Hebbal', at: ago(70), visible_to_client: true },
      { brief_id: 'b6', kind: 'status', detail: 'received', at: ago(100), visible_to_client: true },
      { brief_id: 'b6', kind: 'status', detail: 'in_review', at: ago(80), visible_to_client: true },
      { eoi_id: 'e1', kind: 'status', detail: 'registered', at: ago(46), visible_to_client: true },
      { eoi_id: 'e1', kind: 'status', detail: 'sent_to_developer', at: ago(30), visible_to_client: true },
    ],
    projects: SRC.map((l, i) => ({
      id: l.id, name: l.name, developer: l.dev, locality: l.loc, micro_market: l.mm, home_type: l.type, configuration: l.cfg,
      price_label: l.price, construction_status: l.status, possession: l.poss, is_sample: true, eoi_open: !!l.eoi, eoi_route: l.eoiRoute,
      accepts_enquiries: true, rera_number: null, checked_on: null, sources: [], listing_state: 'published', delist_reason: null,
      created_at: ago(400 - i), updated_at: ago(300 - i),
    })),
    listing_media: [],
    project_changes: [
      { id: 'c1', project_id: 'p03', proposed: { price_label: '₹2.3 Cr' }, reason: 'Developer raised the base price', state: 'submitted', submitted_at: ago(8), by: DEEPA },
    ],
    outbox: [
      { id: 2, state: 'held', payload: { lead_name: 'Rahul Menon', property_interest: 'landowner' }, attempts: 0, last_error: null, created_at: ago(5), delivered_at: null },
      { id: 1, state: 'held', payload: { lead_name: 'Meera Iyer', property_interest: 'tenant_requirement' }, attempts: 0, last_error: null, created_at: ago(60), delivered_at: null },
    ],
    settings: [{ key: 'crm_delivery', value: 'held' }],
    audit_log: [
      { at: ago(5), actor: RAHUL, action: 'insert', table_name: 'briefs', row_id: 'BL-91AB7720', after: { kind: 'landowner', status: 'received' } },
      { at: ago(8), actor: DEEPA, action: 'insert', table_name: 'project_changes', row_id: 'p03', after: { price_label: '₹2.3 Cr' } },
      { at: ago(30), actor: ADV, action: 'update', table_name: 'eois', row_id: 'EOI-4D2F8A61', after: { status: 'sent_to_developer' } },
      { at: ago(96), actor: ADV, action: 'update', table_name: 'briefs', row_id: 'BL-7F3A21C9', after: { status: 'matched' } },
    ],
  };

  let session = { user: { id: 'u-asha', email: 'asha@example.com' } };
  const listeners = new Set();
  const tell = ev => listeners.forEach(f => setTimeout(() => f(ev, session), 0));
  const me = () => session && session.user.id;
  const isAdmin = () => T.user_roles.some(r => r.user_id === me() && r.role === 'admin');
  const audit = (action, table_name, row_id, after) => T.audit_log.unshift({ at: stamp(), actor: me(), action, table_name, row_id, after });
  const prof = id => T.profiles.find(p => p.id === id) || {};
  const pname = id => (T.projects.find(p => p.id === id) || {}).name || null;
  const findItem = id => T.briefs.find(b => b.id === id) || T.eois.find(e => e.id === id);
  const event = (item, kind, detail, visible) => T.enquiry_events.push({ [T.eois.includes(item) ? 'eoi_id' : 'brief_id']: item.id, kind, detail, at: stamp(), visible_to_client: !!visible });
  const queue = (item, interest) => T.outbox.unshift({ id: Math.max(0, ...T.outbox.map(o => o.id)) + 1, state: 'held', payload: { lead_name: prof(item.user_id).full_name || 'New lead', property_interest: interest }, attempts: 0, last_error: null, created_at: stamp(), delivered_at: null });

  // Views, worked out the way the database does
  const views = {
    current_consents: () => {
      const last = {};
      T.consents.forEach(c => { last[c.user_id + c.purpose] = c; });
      return Object.values(last);
    },
    advisor_inbox: () => [
      ...T.briefs.map(b => ({ ...b, item: 'brief', project_name: pname(b.project_id), full_name: prof(b.user_id).full_name, phone: prof(b.user_id).phone, eoi_type: null, developer_receipt: null })),
      ...T.eois.map(e => ({ ...e, item: 'eoi', kind: 'eoi', project_name: pname(e.project_id), full_name: prof(e.user_id).full_name, phone: prof(e.user_id).phone, contact_time: null, payload: {} })),
    ].filter(r => isAdmin() || r.assigned_advisor === me()), // an advisor sees only what is assigned to them
  };
  // What a signed-in person may see in their own tables, as the security rules allow
  const own = { shortlist_items: 1, briefs: 1, eois: 1 };

  class Q {
    constructor(t) { this.t = t; this.f = []; this.op = 'select'; this.ord = null; this.lim = null; this.one = null; this.cols = '*'; }
    select(c) { if (this.op === 'select') this.cols = c || '*'; else this.ret = true; return this; }
    eq(k, v) { this.f.push(r => r[k] === v); return this; }
    in(k, a) { this.f.push(r => a.includes(r[k])); return this; }
    order(k, o) { this.ord = [k, !(o && o.ascending === false)]; return this; }
    limit(n) { this.lim = n; return this; }
    maybeSingle() { this.one = 'maybe'; return this; }
    single() { this.one = 'single'; return this; }
    insert(rows) { this.op = 'insert'; this.rows = [].concat(rows); return this; }
    update(v) { this.op = 'update'; this.val = v; return this; }
    delete() { this.op = 'delete'; return this; }
    then(res, rej) { return new Promise(r => setTimeout(r, 120)).then(() => this.run()).then(res, rej); }
    run() {
      if (!session && this.t !== 'projects') return { data: this.one ? null : [], error: null };
      const tab = views[this.t] ? views[this.t]() : (T[this.t] = T[this.t] || []);
      const match = r => this.f.every(f => f(r)) && (!own[this.t] || this.op !== 'select' || this.cols === '*' || r.user_id === me());
      if (this.op === 'insert') {
        const made = this.rows.map(r => this.make({ ...r }));
        return { data: this.one ? made[0] : made, error: null };
      }
      if (this.op === 'update') { tab.filter(match).forEach(r => { Object.assign(r, this.val); if (this.t === 'projects') { r.updated_at = stamp(); audit('update', 'projects', r.id, this.val); } }); return { data: null, error: null }; }
      if (this.op === 'delete') { T[this.t] = tab.filter(r => !match(r)); return { data: null, error: null }; }
      let rows = tab.filter(match);
      if (this.t === 'enquiry_events' && this.cols !== '*') rows = rows.filter(r => r.visible_to_client);
      if (this.ord) { const [k, up] = this.ord; rows = rows.slice().sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * (up ? 1 : -1)); }
      if (this.lim) rows = rows.slice(0, this.lim);
      rows = rows.map(r => ({ ...r }));
      if (this.one) return rows[0] || this.one === 'maybe' ? { data: rows[0] || null, error: null } : { data: null, error: { message: 'No rows' } };
      return { data: rows, error: null };
    }
    make(r) {
      const t = this.t, at = stamp();
      if (t === 'consents') r = { user_id: me(), at, ...r };
      if (t === 'shortlist_items') r = { user_id: me(), created_at: at, ...r };
      if (t === 'briefs') {
        r = { id: rid('b'), ref: rid('BL-'), user_id: me(), status: 'received', assigned_advisor: null, created_at: at, contact_time: '', ...r };
        T.briefs.push(r); event(r, 'status', 'received', true); queue(r, r.kind); audit('insert', 'briefs', r.ref, { kind: r.kind, status: 'received' });
        return r;
      }
      if (t === 'eois') {
        if (T.eois.some(e => e.project_id === r.project_id && e.user_id === me() && !['withdrawn', 'closed'].includes(e.status))) throw { message: 'duplicate key eois_one_active' };
        const p = T.projects.find(x => x.id === r.project_id) || {};
        r = { id: rid('e'), ref: rid('EOI-'), user_id: me(), status: 'registered', developer_receipt: null, eoi_type: p.eoi_route, assigned_advisor: null, created_at: at, ...r };
        T.eois.push(r); event(r, 'status', 'registered', true); queue(r, 'EOI ' + (p.name || '')); audit('insert', 'eois', r.ref, { status: 'registered' });
        return r;
      }
      if (t === 'projects') { r = { created_at: at, updated_at: at, delist_reason: null, ...r }; audit('insert', 'projects', r.id, { listing_state: r.listing_state }); }
      if (t === 'listing_media') { r = { id: rid('m'), caption: null, created_at: at, ...r }; audit('insert', 'listing_media', r.project_id, { kind: r.kind }); }
      if (t === 'project_changes') { r = { id: rid('c'), state: 'submitted', submitted_at: at, by: me(), ...r }; audit('insert', 'project_changes', r.project_id, r.proposed); }
      T[t].push(r);
      return r;
    }
  }

  // The public site follows the listing state, as it would after a reload
  const stash = {};
  const syncSite = p => {
    const L = window.BLUI.L, i = L.findIndex(l => l.id === p.id);
    if (p.listing_state === 'published') {
      const l = i >= 0 ? L[i] : stash[p.id];
      if (l) { Object.assign(l, { price: p.price_label, status: p.construction_status, poss: p.possession, cfg: p.configuration || l.cfg, eoi: p.eoi_open }); if (i < 0) L.push(l); }
    } else if (i >= 0) { stash[p.id] = L[i]; L.splice(i, 1); }
  };

  const RPC = {
    set_listing_state: ({ project, new_state, reason }) => { const p = T.projects.find(x => x.id === project); Object.assign(p, { listing_state: new_state, delist_reason: new_state === 'delisted' ? reason : null, updated_at: stamp() }); syncSite(p); audit('update', 'projects', p.id, { listing_state: new_state, reason }); },
    review_project_change: ({ change, approve }) => { const c = T.project_changes.find(x => x.id === change); c.state = approve ? 'approved' : 'rejected'; if (approve) { const p = T.projects.find(x => x.id === c.project_id); Object.assign(p, c.proposed, { updated_at: stamp() }); syncSite(p); } audit('update', 'project_changes', c.project_id, { state: c.state }); },
    set_brief_status: ({ brief, new_status, note, tell_client }) => { const b = findItem(brief); b.status = new_status; event(b, 'status', new_status + (note ? ': ' + note : ''), tell_client); audit('update', 'briefs', b.ref, { status: new_status }); },
    set_eoi_status: ({ eoi, new_status, receipt, note }) => { const e = findItem(eoi); e.status = new_status; if (receipt) e.developer_receipt = receipt; event(e, 'status', new_status + (note ? ': ' + note : ''), true); audit('update', 'eois', e.ref, { status: new_status }); },
    log_enquiry_event: ({ item, event_kind, note, tell_client }) => { const x = findItem(item); event(x, event_kind, note, tell_client); audit('insert', 'enquiry_events', x.ref, { kind: event_kind }); },
    assign_enquiry: ({ item, advisor }) => { const x = findItem(item); x.assigned_advisor = advisor; event(x, 'assignment', prof(advisor).full_name, false); audit('update', 'assignment', x.ref, { advisor: prof(advisor).full_name }); },
    set_crm_delivery: ({ mode }) => {
      T.settings[0].value = mode;
      if (mode === 'on') T.outbox.forEach(o => { if (o.state === 'held') Object.assign(o, { state: 'delivered', attempts: 1, delivered_at: stamp() }); });
      audit('update', 'settings', 'crm_delivery', { value: mode });
    },
    retry_delivery: ({ item }) => { const o = T.outbox.find(x => x.id === item); Object.assign(o, { state: 'delivered', attempts: o.attempts + 1, delivered_at: stamp(), last_error: null }); audit('update', 'outbox', String(item), { state: 'delivered' }); },
    grant_role: ({ target, r }) => { T.user_roles.push({ user_id: target, role: r }); audit('insert', 'user_roles', prof(target).full_name, { role: r }); },
    revoke_role: ({ target, r }) => {
      if (target === me() && r === 'admin') throw { message: 'The last admin cannot remove their own admin role in this demo.' };
      T.user_roles = T.user_roles.filter(x => !(x.user_id === target && x.role === r)); audit('delete', 'user_roles', prof(target).full_name, { role: r });
    },
    withdraw_brief: ({ brief }) => { const b = findItem(brief); b.status = 'withdrawn'; event(b, 'status', 'withdrawn', true); audit('update', 'briefs', b.ref, { status: 'withdrawn' }); },
    reorder_listing_photos: ({ project, ids }) => { T.listing_media.forEach(m => { if (m.project_id === project && ids.includes(m.id)) m.position = ids.indexOf(m.id); }); audit('update', 'listing_media', project, { order: 'changed' }); },
    withdraw_eoi: ({ eoi }) => { const e = findItem(eoi); e.status = 'withdrawn'; event(e, 'status', 'withdrawn', true); audit('update', 'eois', e.ref, { status: 'withdrawn' }); },
  };

  // Uploaded photos and brochures stay in this page as local files, and vanish on reload.
  const files = window.BLDemoFiles = {};
  const storage = { from: b => ({
    upload: async (path, blob) => { await new Promise(r => setTimeout(r, 200)); files[b + '/' + path] = URL.createObjectURL(blob); return { data: { path }, error: null }; },
    remove: async paths => { paths.forEach(p => { delete files[b + '/' + p]; }); return { data: null, error: null }; },
  }) };
  const client = {
    storage,
    from: t => new Q(t),
    rpc: async (name, args) => {
      await new Promise(r => setTimeout(r, 150));
      try { RPC[name](args || {}); return { data: null, error: null }; } catch (e) { return { data: null, error: { message: e.message || String(e) } }; }
    },
    auth: {
      getSession: async () => ({ data: { session } }),
      onAuthStateChange: f => { listeners.add(f); return { data: { subscription: { unsubscribe: () => listeners.delete(f) } } }; },
      // As if the person opened the emailed link a moment later
      signInWithOtp: async ({ email }) => {
        await new Promise(r => setTimeout(r, 400));
        setTimeout(() => { session = { user: { id: lastUser, email } }; tell('SIGNED_IN'); }, 2500);
        return { error: null };
      },
      verifyOtp: async ({ email, token }) => {
        await new Promise(r => setTimeout(r, 300));
        if (!/^\d{6}$/.test(token)) return { data: {}, error: { message: 'invalid otp' } };
        session = { user: { id: lastUser, email } }; tell('SIGNED_IN');
        return { data: { session }, error: null };
      },
      signOut: async () => { session = null; tell('SIGNED_OUT'); return { error: null }; },
    },
  };
  // The walkthrough's "Viewing as" switch: become another sample person, or sign out
  let lastUser = ME;
  window.BLDemo = { as: id => { if (id) lastUser = id; session = id ? { user: { id, email: id.slice(2) + '@example.com' } } : null; } };
  // The demo's stand-in client. Inserts that fail throw, so wrap them like the real client would.
  const realFrom = client.from;
  client.from = t => { const q = realFrom(t), run = q.run.bind(q); q.run = () => { try { return run(); } catch (e) { return { data: null, error: { message: e.message || String(e) } }; } }; return q; };
  window.supabase = { createClient: () => client };

  // The viewer's frame blocks the browser's own pop-up questions, so the demo answers them.
  window.confirm = () => true;
  window.prompt = () => 'Sold out (demo reason)';
})();
