// BL-024: requirement capture on a local copy of the live definitions. Runs in PGlite only; nothing here touches Supabase.
// Usage: node tests/requirement-capture-db.cjs   (needs @electric-sql/pglite; NODE_PATH may point at it)
const { PGlite } = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const ID = {
  admin: '00000000-0000-4000-8000-000000000001', sales: '00000000-0000-4000-8000-000000000002',
  cm: '00000000-0000-4000-8000-000000000003', member: '00000000-0000-4000-8000-000000000004',
};
const read = p => fs.readFileSync(p, 'utf8');
const WORDING = 'I agree that Brickloop may contact me about this request on WhatsApp or by phone.';

(async () => {
  const db = new PGlite();
  let n = 0;
  const ok = msg => { n++; console.log('  ok ' + msg); };
  const as = async who => {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who ? ID[who] : '']);
    await db.exec(`set role ${who ? 'authenticated' : 'anon'}`);
  };
  const q = async (sql, args) => (await db.query(sql, args)).rows;
  const lead = async (o = {}) => {
    const a = { full_name: 'Test Buyer', phone: '98450 12345', intent: 'shortlist', consent: true, consent_wording: WORDING,
      project: null, preferred_time: null, message: null, details: {}, page: '#top', ...o };
    const [r] = await q(`select public.submit_lead($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10) as ref`,
      [a.full_name, a.phone, a.intent, a.consent, a.consent_wording, a.project, a.preferred_time, a.message, JSON.stringify(a.details), a.page]);
    return r.ref;
  };
  const fails = async (o, re) => { await assert.rejects(lead(o), re); };
  const rows = async () => { await db.exec('reset role'); return q(`select * from public.briefs order by created_at, ref`); };
  const wipe = async () => { await db.exec('reset role'); await db.exec('delete from public.outbox; delete from public.briefs;'); };

  try {
    await db.exec(read('supabase/tests/leads_baseline.sql'));
    await db.exec(`
      insert into auth.users (id, email) values ('${ID.admin}','admin@test.invalid'),('${ID.sales}','sales@test.invalid'),
        ('${ID.cm}','cm@test.invalid'),('${ID.member}','member@test.invalid');
      insert into public.user_roles values ('${ID.admin}','admin'),('${ID.sales}','advisor'),('${ID.cm}','listings_editor'),('${ID.member}','member');
      insert into public.projects (id, name) values ('p1','Test Home One'),('p2','Test Home Two');`);

    // A page from before BL-024 still works on the old function, then on the new one
    await as(null);
    const before = await lead({ intent: 'callback', details: { contact_channel: 'phone' } });
    assert.match(before, /^BL-[0-9A-F]{8}$/);
    await db.exec('reset role');
    await db.exec(read('supabase/migrations/20261221025224_requirement_capture.sql'));
    ok('the migration applies on top of the live definitions');
    await as(null);
    const after = await lead({ intent: 'price', project: 'p1', details: { budget: '₹1 to 2 Cr', area: 'North Bengaluru', timeline: 'Within a year' } });
    assert.match(after, /^BL-/);
    let b = (await rows()).find(r => r.ref === after);
    assert.equal(b.payload.budget, '₹1 to 2 Cr'); assert.equal(b.payload.area, 'North Bengaluru'); assert.equal(b.project_id, 'p1');
    ok('requests sent the way existing pages send them are saved as before');
    await wipe();

    // The full requirement, as a visitor with no account
    await as(null);
    const ref = await lead({
      full_name: '  Test   Buyer ', message: 'Near a good school, east facing.',
      details: {
        email: ' Test.Buyer@Example.COM ', purpose: 'investment', locations: ['North Bengaluru', ' Hebbal ', 'hebbal', '', 'Thanisandra'],
        property_type: 'Apartment, Villa', configuration: '3 BHK', budget: '₹2 to 4 Cr', timeline: 'Within 6 months',
        contact_channel: 'whatsapp', call_opt_in: true, consent_version: '2026-12-17-v2', secret_flag: 'x', status: 'matched',
        attribution: { utm_source: 'instagram', utm_medium: 'paid_social', utm_campaign: 'dec-north', gclid: 'abc', evil: 'drop me',
          referrer: 'https://www.instagram.com/', landing_page: '/brickloop-web/#/homes' },
      },
    });
    b = (await rows()).find(r => r.ref === ref);
    assert.equal(b.user_id, null); assert.equal(b.contact_name, 'Test Buyer'); assert.equal(b.contact_phone, '+919845012345');
    assert.equal(b.status, 'received'); assert.equal(b.confidential, false); assert.equal(b.source, 'website: shortlist');
    assert.equal(b.contact_channel, 'whatsapp'); assert.equal(b.consent_version, '2026-12-17-v2'); assert.equal(b.consent_wording, WORDING);
    assert.equal(b.payload.email, 'test.buyer@example.com'); assert.equal(b.payload.purpose, 'investment');
    assert.deepEqual([...b.payload.locations].sort(), ['Hebbal', 'North Bengaluru', 'Thanisandra']);
    assert.equal(b.payload.property_type, 'Apartment, Villa'); assert.equal(b.payload.configuration, '3 BHK');
    assert.equal(b.payload.timeline, 'Within 6 months'); assert.equal(b.payload.message, 'Near a good school, east facing.');
    assert.deepEqual(b.payload.attribution, { utm_source: 'instagram', utm_medium: 'paid_social', utm_campaign: 'dec-north', gclid: 'abc',
      referrer: 'https://www.instagram.com/', landing_page: '/brickloop-web/#/homes' });
    assert.equal(b.payload.secret_flag, undefined); assert.equal(b.payload.status, undefined);
    ok('a visitor sends name, mobile, email, purpose, areas, type, size, budget, timeline and notes with no account; unknown keys are dropped');

    // The CRM outbox entry is ready for BL-025
    const [o] = await q(`select * from public.outbox where source_id = $1`, [b.id]);
    assert.equal(o.state, 'held'); assert.equal(o.payload.email, 'test.buyer@example.com'); assert.equal(o.payload.property_interest, 'shortlist');
    assert.equal(o.payload.requirement.purpose, 'investment'); assert.equal(o.payload.requirement.budget, '₹2 to 4 Cr');
    assert.equal(o.payload.requirement.configuration, '3 BHK'); assert.equal(o.payload.attribution.utm_campaign, 'dec-north');
    assert.match(o.payload.notes, /Buying as an investment · Budget: ₹2 to 4 Cr · Areas: .*Hebbal.* · Type: Apartment, Villa · Size: 3 BHK · Buying: Within 6 months · Calls allowed$/);
    ok('the CRM outbox gets the email, a structured requirement, the campaign and a one-line summary in its notes (held, as set)');

    // Sending the same thing again does not make a second request
    await as(null);
    const again = await lead({ full_name: 'Test Buyer', message: 'Near a good school, east facing.', page: '#/homes',
      details: { email: 'test.buyer@example.com', purpose: 'investment', locations: ['Thanisandra', 'North Bengaluru', 'Hebbal'],
        property_type: 'Apartment, Villa', configuration: '3 BHK', budget: '₹2 to 4 Cr', timeline: 'Within 6 months',
        contact_channel: 'whatsapp', call_opt_in: true, consent_version: '2026-12-17-v2', attribution: { utm_source: 'google' } } });
    assert.equal(again, ref);
    assert.equal((await rows()).length, 1);
    assert.equal((await q(`select count(*)::int as c from public.outbox`))[0].c, 1);
    ok('the same request again (other page, other campaign) returns the first reference and saves nothing new');

    // A changed answer is a new request; so is another home or another way to reach
    await as(null);
    const changed = await lead({ details: { purpose: 'self_use', budget: '₹1 to 2 Cr', contact_channel: 'whatsapp' } });
    assert.notEqual(changed, ref);
    const otherHome = await lead({ intent: 'site_visit', project: 'p2', details: { contact_channel: 'phone' } });
    assert.notEqual(otherHome, changed);
    assert.equal((await rows()).length, 3);
    ok('a changed answer or another home is saved as its own request');

    // The rate limit still holds, and a repeat after it still gets its reference
    await as(null);
    await fails({ details: { budget: 'Above ₹4 Cr' } }, /too many requests/);
    assert.equal(await lead({ details: { purpose: 'self_use', budget: '₹1 to 2 Cr', contact_channel: 'whatsapp' } }), changed);
    assert.equal((await rows()).length, 3);
    ok('a fourth new request from one mobile in 10 minutes is refused; repeating an earlier one still returns its reference');
    await wipe();

    // Checks on what is sent
    await as(null);
    await fails({ consent: false }, /consent is needed/);
    await fails({ full_name: 'A' }, /name is needed/);
    await fails({ phone: '12345' }, /phone check failed/);
    await fails({ phone: '5845012345' }, /phone check failed/);
    await fails({ intent: 'requirement' }, /unknown request/);
    await fails({ details: { email: 'not-an-email' } }, /email check failed/);
    await fails({ details: { email: 'a@b' } }, /email check failed/);
    await fails({ details: { email: 'x'.repeat(250) + '@example.com' } }, /email check failed/);
    assert.equal((await rows()).length, 0);
    const odd = await lead({ phone: '+44 7700 900123', details: { purpose: 'flip', email: '   ', locations: Array.from({ length: 12 }, (_, i) => 'Area ' + i),
      configuration: 'x'.repeat(300), attribution: 'utm_source=google', property_type: 42 } });
    b = (await rows()).find(r => r.ref === odd);
    assert.equal(b.contact_phone, '+447700900123'); assert.equal(b.payload.purpose, undefined); assert.equal(b.payload.email, undefined);
    assert.equal(b.payload.locations.length, 8); assert.equal(b.payload.configuration.length, 200);
    assert.equal(b.payload.attribution, undefined); assert.equal(b.payload.property_type, undefined);
    ok('consent, name, mobile and email are checked; an unknown purpose, a blank email, non-text answers and extra areas are dropped or cut');
    await wipe();

    // Who sees a requirement in the console
    await as(null);
    const r1 = await lead({ details: { email: 'seen@example.com', budget: 'Under ₹1 Cr' } });
    await as(null);
    await assert.rejects(q(`select * from public.briefs`), /permission denied/);
    await assert.rejects(q(`select public.enqueue_crm_lead('briefs', gen_random_uuid(), null, 'x', null, 'phone', 'n')`), /permission denied/);
    await as('admin');
    assert.deepEqual((await q(`select ref, payload->>'email' as e from public.advisor_inbox`)).map(r => [r.ref, r.e]), [[r1, 'seen@example.com']]);
    for (const who of ['sales', 'cm', 'member']) { await as(who); assert.equal((await q(`select * from public.advisor_inbox`)).length, 0, who); }
    await db.exec('reset role');
    await db.exec(`update public.briefs set assigned_advisor = '${ID.sales}'`);
    await as('sales');
    assert.equal((await q(`select payload->>'budget' as b from public.advisor_inbox`))[0].b, 'Under ₹1 Cr');
    await as('member');
    assert.equal((await q(`select * from public.advisor_inbox`)).length, 0);
    ok('visitors cannot read requests or call the CRM function; Super Admin sees every request, Sales only those assigned to them');
    await wipe();

    // A signed-in client's own brief from Work with us stays confidential in the CRM
    await as('member');
    await q(`insert into public.briefs (user_id, kind, payload, contact_channel) values ($1, 'requirements',
      '{"budget":"₹1 to 2 Cr","localities":"Hebbal","configuration":"3 BHK","possession_by":"Flexible","email":"x@example.com"}', 'phone')`, [ID.member]);
    await db.exec('reset role');
    const [c] = await q(`select payload from public.outbox`);
    assert.equal(c.payload.requirement, undefined); assert.equal(c.payload.email, 'member@test.invalid');
    assert.match(c.payload.notes, /confidential brief/); assert.doesNotMatch(c.payload.notes, /Budget/);
    ok('a confidential brief sends no requirement detail to the CRM, only the account email');
    await db.exec(`insert into public.eois (user_id, project_id, eoi_type) values ('${ID.member}', 'p1', 'online_paid')`);
    assert.equal((await q(`select count(*)::int as c from public.outbox where source_table = 'eois'`))[0].c, 1);
    ok('EOIs still reach the CRM outbox through the shorter call');
    await wipe();

    // Rollback
    await db.exec(read('supabase/rollback/20261221025224_requirement_capture.sql'));
    await as(null);
    const rb = await lead({ details: { budget: '₹1 to 2 Cr', email: 'kept@example.com' } });
    b = (await rows()).find(r => r.ref === rb);
    assert.equal(b.payload.email, undefined); assert.equal(b.payload.budget, '₹1 to 2 Cr');
    assert.equal((await q(`select count(*)::int as c from public.outbox`))[0].c, 1);
    ok('the rollback puts the 20 Dec functions back and requests still save');

    console.log(`ALL PASSED (${n} checks)`);
  } catch (e) {
    console.error('FAILED after ' + n + ' checks:', e);
    process.exitCode = 1;
  } finally { await db.close(); }
})();
