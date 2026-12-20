// BL-019: the whole listing lifecycle (create, edit, review, publish, feature, delist, restore) for each role,
// on a local copy of the live definitions. Runs in PGlite only. Nothing here touches Supabase.
const {PGlite} = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const ID = {
  admin: '00000000-0000-4000-8000-000000000001', cm: '00000000-0000-4000-8000-000000000002',
  sales: '00000000-0000-4000-8000-000000000003', member: '00000000-0000-4000-8000-000000000004',
  gone: '00000000-0000-4000-8000-000000000005',
};
const MIGRATION = 'supabase/migrations/20261220034300_listing_featured.sql';
const ROLLBACK = 'supabase/rollback/20261220034300_listing_featured.sql';

(async () => {
  const db = new PGlite();
  let n = 0;
  const ok = (msg) => { n++; console.log('  ok ' + msg); };
  try {
    await db.exec(fs.readFileSync('supabase/tests/listings_baseline.sql', 'utf8'));
    await db.exec(fs.readFileSync('supabase/migrations/20261219065355_inventory_lifecycle.sql', 'utf8'));
    await db.exec(`
      insert into auth.users (id) values ${Object.values(ID).map(i => `('${i}')`).join(',')};
      insert into public.user_roles values ('${ID.admin}','admin'),('${ID.cm}','listings_editor'),('${ID.sales}','advisor'),
        ('${ID.member}','member'),('${ID.gone}','listings_editor');
      insert into public.user_deactivations values ('${ID.gone}');
      insert into public.projects (id, name, is_sample, listing_state) values ('old','Older sample',true,'draft'),('mid','Middle sample',true,'draft');`);
    await db.exec(fs.readFileSync(MIGRATION, 'utf8'));

    const as = async who => {
      await db.exec('reset role');
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who ? ID[who] : '']);
      await db.exec(`set role ${who ? 'authenticated' : 'anon'}`);
    };
    const q = async (sql, args) => (await db.query(sql, args)).rows;
    const fails = (sql, re, args) => assert.rejects(db.query(sql, args), re);
    const step = (id, state, reason = null) => q('select public.set_listing_state($1, $2, $3)', [id, state, reason]);
    const row = async id => { await db.exec('reset role'); return (await q('select * from public.projects where id = $1', [id]))[0]; };
    const seen = async (who, id) => { await as(who); return (await q('select id from public.projects where id = $1', [id])).length === 1; };
    const publicOrder = async () => { await as(null); return (await q(`select id from public.projects where listing_state='published'
      order by featured desc, featured_order asc nulls last, created_at asc`)).map(r => r.id); };

    // Samples published by a Super Admin, to have something on the public site
    await as('admin');
    for (const id of ['old', 'mid']) { await step(id, 'in_review'); await step(id, 'published'); }

    // 1. Create
    await as('cm');
    await q(`insert into public.projects (id, name, developer, locality, micro_market, home_type, configuration, price_label,
      sales_stage, construction_status, possession, rera_number, sources, checked_on)
      values ('qa-real','QA Residences','QA Developers','Hebbal','North','apartment','2 and 3 BHK','From ₹1.2 Cr',
      'under_construction','Under construction','Dec 2028','PRM/KA/RERA/QA','["https://example.org/qa"]', current_date)`);
    assert.equal((await row('qa-real')).listing_state, 'draft');
    ok('a Content Manager creates a draft with project, location, configuration, price, possession and developer');
    await as('cm');
    await fails(`insert into public.projects (id, name, listing_state) values ('qa-pub','Straight to published','published')`, /Save a draft first|only an approver/);
    await fails(`insert into public.projects (id, name, featured) values ('qa-feat','Featured by a Content Manager',true)`, /Only a Super Admin can feature/);
    ok('a Content Manager cannot create a listing as published or featured');
    for (const who of ['member', 'gone', null]) {
      await as(who);
      await fails(`insert into public.projects (id, name) values ('qa-no','Not allowed')`, /row-level security|sign in required|permission denied|not allowed to create/);
    }
    ok('a client, a deactivated account and a visitor cannot create listings');
    await as('sales');
    await q(`insert into public.projects (id, name, is_sample) values ('qa-sales','Sales draft', true)`);
    ok('Sales can create a draft today (same team access as Content Manager since the role merge)');

    // 2. Edit, and who sees a draft
    await as('cm');
    assert.equal((await q(`update public.projects set price_label='From ₹1.25 Cr' where id='qa-real' returning id`)).length, 1);
    assert.equal(await seen(null, 'qa-real'), false);
    assert.equal(await seen('member', 'qa-real'), false);
    assert.equal(await seen('sales', 'qa-real'), true);
    ok('a draft can be edited by its team and is hidden from visitors and clients');

    // 3. Review
    await as('cm');
    await fails(`select public.set_listing_state('qa-real','published')`, /Only an approver/);
    await step('qa-real', 'in_review');
    await fails(`select public.set_listing_state('qa-real','published')`, /Only an approver/);
    await fails(`update public.projects set listing_state='published' where id='qa-real'`, /only an approver/);
    assert.equal(await seen(null, 'qa-real'), false);
    ok('a Content Manager sends for review but cannot publish, through the function or a direct write');
    await as('sales');
    await fails(`select public.set_listing_state('qa-real','published')`, /Only an approver/);
    ok('Sales cannot publish');

    // 4. Publish
    await as('admin');
    await step('qa-real', 'published');
    const pub = await row('qa-real');
    assert.equal(pub.listing_state, 'published'); assert.equal(pub.published_by, ID.admin); assert.ok(pub.published_at);
    assert.equal(await seen(null, 'qa-real'), true);
    assert.equal(await seen('member', 'qa-real'), true);
    ok('a Super Admin publishes; the listing shows to visitors and clients, with who and when kept');

    // 5. A published listing changes only through a Super Admin
    await as('cm');
    assert.equal((await q(`update public.projects set price_label='Changed' where id='qa-real' returning id`)).length, 0);
    const [chg] = await q(`insert into public.project_changes (project_id, proposed, reason)
      values ('qa-real','{"price_label":"From ₹1.3 Cr"}','Price sheet updated') returning id`);
    await fails('select public.review_project_change($1, true)', /only an approver/, [chg.id]);
    await as('admin');
    await q('select public.review_project_change($1, true)', [chg.id]);
    assert.equal((await row('qa-real')).price_label, 'From ₹1.3 Cr');
    ok('a Content Manager cannot edit a published listing directly; a proposed change applies once a Super Admin approves');

    // 6. Featured and the order on the site
    assert.deepEqual(await publicOrder(), ['old', 'mid', 'qa-real']);
    await as('cm');
    await fails(`update public.projects set featured=true where id='qa-sales'`, /Only a Super Admin can feature/);
    await as('sales');
    await fails(`update public.projects set featured=true, featured_order=1 where id='qa-sales'`, /Only a Super Admin can feature/);
    await as('admin');
    await q(`update public.projects set featured=true, featured_order=2 where id='mid'`);
    await q(`update public.projects set featured=true, featured_order=1 where id='qa-real'`);
    assert.deepEqual(await publicOrder(), ['qa-real', 'mid', 'old']);
    await as('admin');
    await q(`update public.projects set featured_order=3 where id='qa-real'`);
    assert.deepEqual(await publicOrder(), ['mid', 'qa-real', 'old']);
    await as('admin');
    await fails(`update public.projects set featured_order=0 where id='mid'`, /projects_featured_order_range/);
    await q(`update public.projects set featured=false where id='mid'`);
    assert.equal((await row('mid')).featured_order, null);
    assert.deepEqual(await publicOrder(), ['qa-real', 'old', 'mid']);
    ok('only a Super Admin features a listing and sets its position; featured ones come first, in position order');
    await as('cm');
    await step('qa-sales', 'in_review');
    await step('qa-sales', 'draft');
    assert.equal((await q(`update public.projects set name='Sales draft renamed' where id='qa-sales' returning id`)).length, 1);
    ok('editing or moving a listing that is not featured still works for the team');

    // 7. Enquiries before and after delisting
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', '', false)");
    await q(`insert into public.briefs (project_id, source) values ('qa-real','website: site_visit')`);
    await q(`update public.projects set eoi_open=false where id='qa-real'`);
    await as('cm');
    await fails(`select public.set_listing_state('qa-real','delisted','Sold out')`, /Only an approver/);
    await as('admin');
    await fails(`select public.set_listing_state('qa-real','delisted',' ')`, /reason/);
    await step('qa-real', 'delisted', 'Sold out');
    const gone = await row('qa-real');
    assert.equal(gone.listing_state, 'delisted'); assert.equal(gone.accepts_enquiries, false); assert.equal(gone.eoi_open, false);
    assert.equal(gone.featured, false); assert.equal(gone.featured_order, null); assert.equal(gone.delisted_by, ID.admin);
    assert.equal(gone.delist_reason, 'Sold out');
    assert.equal(await seen(null, 'qa-real'), false);
    assert.equal(await seen('member', 'qa-real'), false);
    assert.equal(await seen('cm', 'qa-real'), true);
    ok('a Super Admin delists with a reason; enquiries, EOIs and featured switch off and the public no longer sees it');
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', '', false)");
    await fails(`insert into public.briefs (project_id) values ('qa-real')`, /not taking enquiries/);
    await fails(`insert into public.eois (project_id) values ('qa-real')`, /not taking EOIs/);
    assert.equal((await q(`select count(*)::int c from public.briefs where project_id='qa-real'`))[0].c, 1);
    ok('a delisted listing takes no new enquiry or EOI, and the earlier enquiry is kept');
    await as('admin');
    await q(`update public.projects set accepts_enquiries=true, featured=true where id='qa-real'`);
    const still = await row('qa-real');
    assert.equal(still.accepts_enquiries, false); assert.equal(still.featured, false);
    await fails(`select public.set_listing_state('qa-real','published')`, /Invalid listing/);
    ok('a delisted listing cannot be switched back on or republished without going through draft and review');

    // 8. Restore
    await step('qa-real', 'draft');
    const back = await row('qa-real');
    assert.equal(back.listing_state, 'draft'); assert.equal(back.featured, false); assert.equal(back.accepts_enquiries, false);
    await as('cm');
    assert.equal((await q(`update public.projects set accepts_enquiries=true where id='qa-real' returning id`)).length, 1);
    await step('qa-real', 'in_review');
    await as('admin');
    await step('qa-real', 'published');
    assert.equal(await seen(null, 'qa-real'), true);
    ok('a delisted listing restores as a draft, not featured, and goes back through review to publish');

    // 9. History
    await as('admin');
    const hist = await q(`select action, table_name, before->>'listing_state' b, after->>'listing_state' a, after->>'featured' f
      from public.audit_log where row_id='qa-real' or after->>'project_id'='qa-real' order by id`);
    const moves = hist.filter(h => h.table_name === 'projects' && h.b !== h.a).map(h => (h.b || 'new') + '>' + h.a);
    assert.deepEqual(moves, ['new>draft', 'draft>in_review', 'in_review>published', 'published>delisted', 'delisted>draft', 'draft>in_review', 'in_review>published']);
    assert.ok(hist.some(h => h.table_name === 'project_changes'));
    assert.ok(hist.some(h => h.table_name === 'projects' && h.f === 'true'));
    for (const who of ['cm', 'sales', 'member']) { await as(who); assert.equal((await q('select count(*)::int c from public.audit_log'))[0].c, 0); }
    for (const who of ['admin', 'cm']) { await as(who); await fails(`delete from public.projects where id='qa-real'`, /permission denied/); }
    ok('every step, change request and featured change is in the audit log, readable by a Super Admin only; nobody can delete a listing');

    // 10. Undo and apply again
    await db.exec('reset role');
    await db.exec(fs.readFileSync(ROLLBACK, 'utf8'));
    assert.equal((await q(`select count(*)::int c from information_schema.columns where table_name='projects' and column_name like 'featured%'`))[0].c, 0);
    await db.exec(fs.readFileSync(MIGRATION, 'utf8'));
    ok('the change can be undone and applied again');

    console.log(`Listing lifecycle database tests passed (${n})`);
  } finally { await db.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
