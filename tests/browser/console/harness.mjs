// Real Chrome on the real console code; every Supabase request is answered by a stand-in store (nothing reaches Supabase).
// Writes are recorded so a test can check exactly what the console would send.
import puppeteer from 'puppeteer';

export const UID = '14221491-16f6-4822-9973-84071dd5af57';
const iso = (ms = 0) => new Date(Date.now() - ms).toISOString();

export function fixtures() {
  const base = { developer: 'Sample Developer', builder_id: 'b1', locality: 'Hebbal', micro_market: 'North Bengaluru', home_type: 'apartment', configuration: '3 BHK', price_label: '₹1.6 Cr',
    sales_stage: 'under_construction', construction_status: 'Under construction', possession: 'Possession Dec 2028', is_sample: true, accepts_enquiries: true, eoi_open: false, eoi_route: null,
    sources: [], images: [], checked_on: null, rera_number: null, featured: false, featured_order: null, life_profile: null, amenities: [], specifications: [], map_lat: null, map_lng: null,
    selection_reason: null, selection_compromise: null, submitted_by: null, submitted_at: null, review_note: null, reviewed_by: null, reviewed_at: null, delist_reason: null, created_at: iso(9e8) };
  return {
    projects: [
      { ...base, id: 'p08', name: 'Bulwark Highgrove', developer: 'Bulwark', builder_id: 'b2', home_type: 'plot', configuration: '1500 - 2400 Sq Pt', price_label: '1.2 Cr Onwards', listing_state: 'draft', checked_on: '2026-12-29', life_profile: {}, review_note: 'Delist', reviewed_by: UID, reviewed_at: iso(2e8), updated_at: iso(3e7) },
      { ...base, id: 'p07', name: 'Basavanagudi Lane', listing_state: 'delisted', accepts_enquiries: false, delist_reason: 'Delist', sales_stage: 'new_launch', updated_at: iso(2e8) },
      { ...base, id: 'qa-r1', name: 'QA In Review', listing_state: 'in_review', is_sample: false, sources: ['https://example.org/a'], checked_on: '2026-12-20', submitted_by: 'u2', submitted_at: iso(5e6), updated_at: iso(5e6) },
      { ...base, id: 'p06', name: 'Tabebuia Heights', listing_state: 'published', updated_at: iso(5e8) },
      { ...base, id: 'p05', name: 'Honge House', home_type: 'villa', listing_state: 'published', featured: true, featured_order: 1, updated_at: iso(5.1e8) },
      { ...base, id: 'p01', name: 'Raintree Court', listing_state: 'published', updated_at: iso(5.2e8) },
      { ...base, id: 'qa-assess-plot', name: 'QA test: plotted layout', developer: 'QA test developer', listing_state: 'draft', sources: ['QA test data'], checked_on: '2026-12-17', updated_at: iso(5.3e8) },
    ],
    builders: [{ id: 'b1', name: 'Sample Developer', name_key: 'sample developer' }, { id: 'b2', name: 'Bulwark', name_key: 'bulwark' }],
  };
}

export async function launch() { return puppeteer.launch({ args: ['--no-sandbox'] }); }

export async function openConsole(browser, { site, hash = '#/console/today', width = 1440, height = 900, roles = ['admin', 'member'], db = fixtures(), extra = () => null } = {}) {
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  await p.setViewport({ width, height, isMobile: width < 760, hasTouch: width < 760 });
  const log = [], errors = [], dialogs = [];
  p.on('pageerror', e => errors.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console error: ' + m.text()); });
  p.dialogAnswer = true;
  p.on('dialog', d => { dialogs.push(d.type() + ': ' + d.message()); d.type() === 'prompt' ? d.accept(p.promptAnswer ?? 'QA reason') : p.dialogAnswer ? d.accept() : d.dismiss(); });
  await p.evaluateOnNewDocument((uid) => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    localStorage.setItem('sb-ddgjrgcjdhcnwpkpmsrf-auth-token', JSON.stringify({ access_token: 'x.' + btoa(JSON.stringify({ sub: uid, exp, role: 'authenticated' })) + '.y', token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r',
      user: { id: uid, email: 'qa@example.org', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { full_name: 'QA Tester' } } }));
  }, UID);
  await p.setRequestInterception(true);
  p.on('request', r => {
    const u = new URL(r.url());
    if (!u.hostname.endsWith('supabase.co')) return ['localhost', '127.0.0.1'].includes(u.hostname) ? r.continue() : r.respond({ status: 404, body: '' });
    const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range', 'content-type': 'application/json' };
    if (r.method() === 'OPTIONS') return r.respond({ status: 200, headers: H, body: '' });
    const path = u.pathname, m = r.method(), body = r.postData() ? JSON.parse(r.postData()) : null;
    const one = (r.headers()['accept'] || '').includes('vnd.pgrst.object');
    const json = (b, s = 200) => r.respond({ status: s, headers: { ...H, 'content-range': `0-${Array.isArray(b) ? b.length : 0}/${Array.isArray(b) ? b.length : 0}` }, body: JSON.stringify(b) });
    const out = (rowsOut, s = 200) => one ? (rowsOut.length ? json(rowsOut[0], s) : json({ code: 'PGRST116', message: 'no rows' }, 406)) : json(rowsOut, s);
    if (m !== 'GET' && m !== 'HEAD') log.push({ m, path, q: u.search, body });
    const custom = extra({ m, path, u, body, json, out });
    if (custom !== null && custom !== undefined) return custom;
    if (path.startsWith('/auth/v1/user')) return json({ id: UID, email: 'qa@example.org', aud: 'authenticated', role: 'authenticated', user_metadata: { full_name: 'QA Tester' } });
    if (path.startsWith('/auth/')) return json({});
    if (path === '/rest/v1/rpc/my_access') return json({ active: true, roles });
    if (path === '/rest/v1/rpc/admin_users') return json([{ id: UID, email: 'qa@example.org', full_name: 'QA Tester', roles, active: true, last_sign_in_at: iso(1e6) }, { id: 'u2', email: 'cm@example.org', full_name: 'QA Content', roles: ['listings_editor'], active: true }]);
    if (path === '/rest/v1/projects') {
      const P = db.projects;
      if (m === 'GET' || m === 'HEAD') {
        let rs = P;
        for (const [k, v] of u.searchParams) if (v.startsWith('eq.') && k in (P[0] || {})) rs = rs.filter(x => String(x[k]) === v.slice(3));
        return out(rs);
      }
      if (m === 'POST') {
        if (P.some(x => x.id === body.id)) return json({ code: '23505', message: 'duplicate key' }, 409);
        const x = { ...fixtures().projects[0], ...body, life_profile: body.life_profile ?? null, review_note: null, reviewed_by: null, reviewed_at: null, created_at: iso(), updated_at: iso() }; P.unshift(x);
        return u.searchParams.get('select') ? out([{ id: x.id, updated_at: x.updated_at }], 201) : r.respond({ status: 201, headers: H, body: '' });
      }
      if (m === 'PATCH') {
        const id = u.searchParams.get('id').slice(3), at = u.searchParams.get('updated_at');
        const x = P.find(y => y.id === id && (!at || y.updated_at === at.slice(3)));
        if (!x) return out([]);
        Object.assign(x, body, { updated_at: iso() });
        return out([{ id: x.id, updated_at: x.updated_at }]);
      }
    }
    if (path === '/rest/v1/rpc/transition_listing') {
      const x = db.projects.find(y => y.id === body.project);
      if (!x || x.updated_at !== body.expected_at) return json({ message: 'Listing changed or unavailable. Refresh before continuing.' }, 400);
      const ok = { draft: ['in_review'], in_review: ['draft', 'published'], published: ['draft', 'delisted'], delisted: ['draft'] }[x.listing_state].includes(body.new_state);
      if (!ok) return json({ message: 'Invalid listing transition. Refresh and review the listing first.' }, 400);
      if (body.new_state === 'published' && !roles.includes('admin')) return json({ message: 'Only an approver or admin can publish or delist.' }, 400);
      if (['in_review', 'published'].includes(body.new_state) && !x.is_sample && (!x.checked_on || !x.sources.length)) return json({ message: 'Add a source and a checked-on date no later than today.' }, 400);
      x.listing_state = body.new_state; x.updated_at = iso();
      if (body.new_state === 'in_review') { x.submitted_by = UID; x.submitted_at = iso(); }
      if (body.new_state === 'delisted') x.delist_reason = body.reason;
      return r.respond({ status: 204, headers: H, body: '' });
    }
    if (path === '/rest/v1/builders' && m === 'GET') return out(db.builders);
    if (path === '/rest/v1/builders' && m === 'POST') { const b = { id: 'b' + (db.builders.length + 1), name: body.name, name_key: body.name.toLowerCase() }; db.builders.push(b); return out([b], 201); }
    if (path.startsWith('/rest/v1/rpc/')) return json(null);
    if (path.startsWith('/functions/')) return json({});
    if (path.startsWith('/storage/')) return json([]);
    if (m === 'POST' || m === 'PATCH') return out([body || {}], 201);
    return out([]);
  });
  await p.goto(site + hash, { waitUntil: 'networkidle0' });
  await wait(1200);
  return { p, log, errors, dialogs, db, ctx };
}

export const wait = ms => new Promise(r => setTimeout(r, ms));

// Is this element on top where a person would click it (after scrolling it into view)?
export async function clickable(el) {
  return el.evaluate(x => {
    x.scrollIntoView({ block: 'center' });
    const r = x.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return !!t && (t === x || x.contains(t));
  });
}
