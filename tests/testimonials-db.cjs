// BL-021: testimonial rules on a local copy of the live definitions (media baseline, BL-018 media migration,
// the client stories migrations, then BL-021). Runs in PGlite only. Nothing here touches Supabase.
// Usage: NODE_PATH=<folder with @electric-sql/pglite> node tests/testimonials-db.cjs
const {PGlite} = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const ID = {
  admin: '00000000-0000-4000-8000-000000000001', cm: '00000000-0000-4000-8000-000000000002',
  sales: '00000000-0000-4000-8000-000000000003', member: '00000000-0000-4000-8000-000000000004',
  gone: '00000000-0000-4000-8000-000000000005', admin2: '00000000-0000-4000-8000-000000000006',
};
const read = f => fs.readFileSync(f, 'utf8');
const MIG = 'supabase/migrations/20261220092707_testimonials.sql';
const PHOTO = 'testimonials/11111111-2222-4333-8444-555555555555.webp';

async function setup() {
  const db = new PGlite();
  await db.exec(read('supabase/tests/media_baseline.sql'));
  await db.exec(`
    insert into auth.users (id) values ${Object.values(ID).map(i => `('${i}')`).join(',')};
    insert into public.user_roles values ('${ID.admin}','admin'),('${ID.admin2}','admin'),('${ID.cm}','listings_editor'),
      ('${ID.sales}','advisor'),('${ID.member}','member'),('${ID.gone}','listings_editor');
    insert into public.user_deactivations values ('${ID.gone}');
    insert into public.projects values ('pub','Published home','published'),('dft','Draft home','draft');`);
  for (const f of ['supabase/migrations/20261219183806_property_media.sql', 'supabase/migrations/20261219051147_client_stories.sql',
    'supabase/migrations/20261219051255_client_story_policies.sql']) await db.exec(read(f));
  return db;
}

(async () => {
  const db = await setup();
  let current = null;
  const as = async who => {
    current = who;
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who ? ID[who] : '']);
    await db.exec(`set role ${who ? 'authenticated' : 'anon'}`);
  };
  const q = async (sql, args) => (await db.query(sql, args)).rows;
  const fails = (sql, re, args) => assert.rejects(db.query(sql, args), re);
  const ok = (name, f) => f().then(() => console.log('  ok', name));
  try {
    // A withdrawn story from before BL-021 becomes Archived when the migration runs.
    await as('cm');
    const [old] = await q("insert into public.client_stories (byline, quote) values ('Old', 'Old words') returning id");
    await as('admin');
    await q("update public.client_stories set state='withdrawn' where id=$1", [old.id]);
    await db.exec('reset role');
    await db.exec(read(MIG));
    assert.equal((await q('select state from public.client_stories where id=$1', [old.id]))[0].state, 'archived');

    const mk = async (extra = {}) => {
      const v = {byline: 'A. Client, Hebbal', quote: 'They told us what to check.', service: 'home_search', given_on: '2026-12-01', ...extra};
      const cols = Object.keys(v);
      return (await q(`insert into public.client_stories (${cols}) values (${cols.map((_, i) => '$' + (i + 1))}) returning id, state`,
        Object.values(v)))[0];
    };
    // Reads the whole row as the database owner, then goes back to the account under test.
    const get = async id => { const who = current; await db.exec('reset role'); const r = (await db.query('select * from public.client_stories where id=$1', [id])).rows[0]; await as(who); return r; };
    const set = (id, sets, args = []) => q(`update public.client_stories set ${sets} where id=$1 returning id`, [id, ...args]);

    let t;
    await ok('Content Manager creates and edits a draft with photo, category, property and date', async () => {
      await as('cm');
      t = await mk({photo_path: PHOTO, project_id: 'pub'});
      assert.equal(t.state, 'draft');
      assert.equal((await get(t.id)).edited_by, ID.cm);
      await set(t.id, "quote='They told us what to check, and why.'");
      assert.match((await get(t.id)).quote, /and why/);
      await fails(`insert into public.client_stories (byline, quote, photo_path) values ('X','Y','elsewhere/a.webp')`, /photo_check/);
      await fails(`insert into public.client_stories (byline, quote, service) values ('X','Y','made_up')`, /service_check/);
      await fails(`insert into public.client_stories (byline, quote, given_on) values ('X','Y', current_date + 3)`, /future/);
      await fails(`insert into public.client_stories (byline, quote, state) values ('X','Y','published')`, /Save a draft first/);
    });

    await ok('consent is required, with a note, before review and publication', async () => {
      await fails(`update public.client_stories set state='review' where id='${t.id}'`, /Permission required/);
      await fails(`update public.client_stories set permission=true where id='${t.id}'`, /Note how and when/);
      await set(t.id, "permission=true, consent_note='Signed consent form, 2 Dec 2026'");
      const r = await get(t.id);
      assert.equal(r.consent_by, ID.cm);
      assert.ok(r.consent_at);
      const [noDate] = [await mk({given_on: null})];
      await set(noDate.id, "permission=true, consent_note='Email of 3 Dec'");
      await fails(`update public.client_stories set state='review' where id='${noDate.id}'`, /service and the testimonial date/);
      await fails(`update public.client_stories set state='review', quote='changed' where id='${t.id}'`, /state on its own/);
      await set(t.id, "state='review'");
    });

    await ok('only a Super Admin who did not edit it publishes', async () => {
      await fails(`update public.client_stories set state='published' where id='${t.id}'`, /different approver/);
      await as('admin');
      await set(t.id, "state='published'");
      const r = await get(t.id);
      assert.equal(r.state, 'published');
      assert.equal(r.approved_by, ID.admin);
      // A Super Admin cannot approve their own draft either.
      const own = await mk();
      await set(own.id, "permission=true, consent_note='Call on 4 Dec, recorded'");
      await set(own.id, "state='review'");
      await fails(`update public.client_stories set state='published' where id='${own.id}'`, /different approver/);
      await as('admin2');
      await set(own.id, "state='published'");
    });

    await ok('visitors and members see published testimonials only, with the public fields and no consent note', async () => {
      await as(null);
      const rows = await q('select id, photo_path, service, project_id, given_on, featured from public.client_stories order by byline');
      assert.equal(rows.length, 2);
      assert.equal(rows.find(r => r.id === t.id).photo_path, PHOTO);
      await fails('select consent_note from public.client_stories', /permission denied/);
      await fails('select * from public.testimonial_staff_details()', /permission denied/);
      await as('member');
      assert.equal((await q('select id from public.client_stories')).length, 2);
      await fails('select consent_note from public.client_stories', /permission denied/);
      assert.equal((await q('select * from public.testimonial_staff_details()')).length, 0);
      assert.equal((await q(`update public.client_stories set quote='hacked' returning id`)).length, 0);
      await fails(`insert into public.client_stories (byline, quote) values ('Fake','Fake')`, /row-level security/);
      await as('cm');
      const d = await q('select * from public.testimonial_staff_details() where id=$1', [t.id]);
      assert.equal(d[0].consent_note, 'Signed consent form, 2 Dec 2026');
    });

    await ok('a published testimonial cannot be edited; Unpublish keeps wording and consent', async () => {
      await as('cm');
      await fails(`update public.client_stories set quote='new' where id='${t.id}'`, /Unpublish or return to draft/);
      await fails(`update public.client_stories set position=2 where id='${t.id}'`, /Only a Super Admin can reorder/);
      await set(t.id, "state='draft'");
      const r = await get(t.id);
      assert.equal(r.state, 'draft');
      assert.equal(r.permission, true);
      assert.equal(r.approved_by, null);
      assert.match(r.quote, /and why/);
      // Editing the wording re-records consent under the editor.
      await set(t.id, "quote='They told us what to check, and why it mattered.'");
      assert.equal((await get(t.id)).consent_by, ID.cm);
      await set(t.id, "state='review'");
      await as('admin');
      await set(t.id, "state='published'");
    });

    await ok('featuring and reordering: Super Admin only; reorder works while published', async () => {
      await as('cm');
      await fails(`update public.client_stories set featured=true where id='${t.id}'`, /Only a Super Admin can feature/);
      await fails(`insert into public.client_stories (byline, quote, featured) values ('X','Y',true)`, /Only a Super Admin can feature/);
      await as('admin');
      await set(t.id, 'featured=true, position=3');
      const r = await get(t.id);
      assert.equal(r.state, 'published');
      assert.equal(r.featured, true);
      assert.equal(r.position, 3);
      assert.equal(r.approved_by, ID.admin);
      await as(null);
      const order = await q('select byline, featured from public.client_stories order by featured desc, position, id');
      assert.equal(order[0].featured, true);
    });

    await ok('archive and restore', async () => {
      await as('cm');
      await set(t.id, "state='archived'");
      let r = await get(t.id);
      assert.equal(r.state, 'archived');
      assert.equal(r.featured, false);
      assert.equal(r.permission, true);
      await fails(`update public.client_stories set quote='x' where id='${t.id}'`, /Restore to draft/);
      await fails(`update public.client_stories set state='published' where id='${t.id}'`, /different approver/);
      await as(null);
      assert.equal((await q('select id from public.client_stories where id=$1', [t.id])).length, 0);
      await as('cm');
      await set(t.id, "state='draft'");
      assert.equal((await get(t.id)).state, 'draft');
    });

    await ok('withdrawing consent archives, unfeatures and drops the photo', async () => {
      await set(t.id, "state='review'");
      await as('admin');
      await set(t.id, "state='published'");
      await set(t.id, 'featured=true');
      await as('cm');
      await set(t.id, 'permission=false');
      const r = await get(t.id);
      assert.equal(r.state, 'archived');
      assert.equal(r.featured, false);
      assert.equal(r.photo_path, null);
      assert.equal(r.consent_by, null);
    });

    await ok('Sales and deactivated accounts cannot see or change testimonials', async () => {
      for (const who of ['sales', 'gone']) {
        await as(who);
        assert.equal((await q("select id from public.client_stories where state <> 'published'")).length, 0, who);
        assert.equal((await q(`update public.client_stories set byline='x' returning id`)).length, 0, who);
        await fails(`insert into public.client_stories (byline, quote) values ('X','Y')`, /row-level security/);
        assert.equal((await q('select * from public.testimonial_staff_details()')).length, 0, who);
      }
      // Photo storage: same rule, from BL-018.
      await as('sales');
      await fails(`insert into storage.objects (bucket_id, name) values ('listing-images', '${PHOTO}')`, /row-level security/);
      await as('cm');
      await q(`insert into storage.objects (bucket_id, name) values ('listing-images', '${PHOTO}')`);
    });

    await ok('every change is in the audit log', async () => {
      await db.exec('reset role');
      const rows = await q("select action, actor, after->>'state' s, after ? 'consent_note' has_note from public.audit_log where table_name='client_stories' and row_id=$1 order by id", [t.id]);
      assert.ok(rows.length >= 15, 'audit rows: ' + rows.length);
      assert.equal(rows[0].action, 'insert');
      assert.ok(rows.some(r => r.s === 'published' && r.actor === ID.admin));
      assert.ok(rows.some(r => r.s === 'archived'));
    });

    await ok('rollback undoes it and the migration applies again', async () => {
      await db.exec('reset role');
      await db.exec(read('supabase/rollback/20261220092707_testimonials.sql'));
      const cols = (await q("select column_name from information_schema.columns where table_name='client_stories'")).map(r => r.column_name);
      assert.ok(!cols.includes('featured') && !cols.includes('photo_path'));
      assert.equal((await q("select count(*)::int n from public.client_stories where state='withdrawn'"))[0].n >= 2, true);
      await db.exec(read(MIG));
      assert.equal((await q("select count(*)::int n from public.client_stories where state='withdrawn'"))[0].n, 0);
    });
    console.log('Testimonial database tests passed');
  } finally {
    await db.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
