// BL-029: renewed consent and withdrawal from a draft, on a local copy of the live definitions
// (media baseline, BL-018, the client stories migrations, BL-021, the testimonial parts of BL-028, then BL-029).
// Runs in PGlite only. Nothing here touches Supabase. Isolated fixtures; no real testimonial.
// Usage: NODE_PATH=<folder with @electric-sql/pglite> node tests/trust-db.cjs
const {PGlite} = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const ID = {
  admin: '00000000-0000-4000-8000-000000000001', cm: '00000000-0000-4000-8000-000000000002',
  sales: '00000000-0000-4000-8000-000000000003', member: '00000000-0000-4000-8000-000000000004',
  gone: '00000000-0000-4000-8000-000000000005', admin2: '00000000-0000-4000-8000-000000000006',
};
const read = f => fs.readFileSync(f, 'utf8');
const BL028 = read('supabase/migrations/20261221112517_admin_readiness.sql');
const MIG = 'supabase/migrations/20261221135336_testimonial_trust.sql';
const PHOTO = 'testimonials/11111111-2222-4333-8444-555555555555.webp';
const PHOTO2 = 'testimonials/66666666-2222-4333-8444-555555555555.webp';
// The testimonial parts of BL-028: Sales = Content Manager, review_note, the BL-028 guard and audit trigger.
const part = (from, to) => { const i = BL028.indexOf(from), j = BL028.indexOf(to, i); assert.ok(i >= 0 && j > i, from); return BL028.slice(i, j); };
const BL028_STORIES = part('create or replace function private.can_manage_media()', '-- 2. Listings')
  + part('alter table public.client_stories add column if not exists review_note', '-- 5. Enquiry inbox');

(async () => {
  const db = new PGlite();
  await db.exec(read('supabase/tests/media_baseline.sql'));
  await db.exec(`
    insert into auth.users (id) values ${Object.values(ID).map(i => `('${i}')`).join(',')};
    insert into public.user_roles values ('${ID.admin}','admin'),('${ID.admin2}','admin'),('${ID.cm}','listings_editor'),
      ('${ID.sales}','advisor'),('${ID.member}','member'),('${ID.gone}','listings_editor');
    insert into public.user_deactivations values ('${ID.gone}');
    insert into public.projects values ('pub','Published home','published'),('dft','Draft home','draft');`);
  for (const f of ['supabase/migrations/20261219183806_property_media.sql', 'supabase/migrations/20261219051147_client_stories.sql',
    'supabase/migrations/20261219051255_client_story_policies.sql', 'supabase/migrations/20261220092707_testimonials.sql']) await db.exec(read(f));
  await db.exec(BL028_STORIES);
  await db.exec(read(MIG));

  const as = async who => {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who ? ID[who] : '']);
    await db.exec(`set role ${who ? 'authenticated' : 'anon'}`);
  };
  const q = async (sql, args) => (await db.query(sql, args)).rows;
  const fails = (sql, re, args) => assert.rejects(db.query(sql, args), re);
  const ok = (name, f) => f().then(() => console.log('  ok', name));
  const owner = async (sql, args) => { await db.exec('reset role'); return q(sql, args); };
  const row = async id => (await owner('select * from public.client_stories where id=$1', [id]))[0];
  const set = (id, sets, args = []) => q(`update public.client_stories set ${sets} where id=$1 returning id`, [id, ...args]);
  const mk = async (extra = {}) => {
    const v = {byline: 'Test Client', quote: 'Test words only.', service: 'home_search', given_on: '2026-12-01',
      permission: true, consent_note: 'Test fixture consent', ...extra};
    const cols = Object.keys(v);
    return (await q(`insert into public.client_stories (${cols}) values (${cols.map((_, i) => '$' + (i + 1))}) returning id`,
      Object.values(v)))[0].id;
  };
  const publish = async id => { await as('cm'); await set(id, "state='review'"); await as('admin'); await set(id, "state='published'"); };
  const visible = async () => { await as(null); return (await q("select id from public.client_stories where state='published'")).map(r => r.id); };

  try {
    await ok('AC-01/02 a draft is invisible to visitors and members; nothing published means nothing to show', async () => {
      await as('cm');
      const d = await mk();
      assert.deepEqual(await visible(), []);
      await as('member');
      assert.equal((await q('select id from public.client_stories')).length, 0);
      assert.ok(d);
    });

    await ok('AC-03 without consent a testimonial cannot be submitted or published', async () => {
      await as('cm');
      const id = await mk({permission: false, consent_note: ''});
      await fails(`update public.client_stories set state='review' where id='${id}'`, /Permission required/);
      await fails(`update public.client_stories set state='published' where id='${id}'`, /different approver/);
    });

    let t;
    await ok('AC-04/05 published, featured and reordered entries follow the chosen order', async () => {
      await as('cm');
      const a = await mk({byline: 'Fixture A', position: 2});
      const b = await mk({byline: 'Fixture B', position: 1});
      const c = await mk({byline: 'Fixture C', position: 3, photo_path: PHOTO, project_id: 'pub'});
      for (const id of [a, b, c]) await publish(id);
      await as('admin');
      await set(c, 'featured=true');
      await set(a, 'position=5');
      await as(null);
      const order = (await q("select byline from public.client_stories where state='published' order by featured desc, position, id")).map(r => r.byline);
      assert.deepEqual(order, ['Fixture C', 'Fixture B', 'Fixture A']);
      const prop = (await q("select byline from public.client_stories where state='published' and project_id='pub'")).map(r => r.byline);
      assert.deepEqual(prop, ['Fixture C'], 'AC-06 only the linked testimonial on its property');
      t = c;
    });

    await ok('AC-10 a changed wording, name or photograph needs a new consent note; other edits do not', async () => {
      await as('cm');
      await set(t, "state='draft'");  // Unpublish keeps consent
      assert.equal((await row(t)).permission, true);
      await as('cm');
      await fails(`update public.client_stories set quote='Reworded words.' where id='${t}'`, /agreed to the new version/);
      await fails(`update public.client_stories set byline='T. C.' where id='${t}'`, /agreed to the new version/);
      await fails(`update public.client_stories set photo_path='${PHOTO2}' where id='${t}'`, /agreed to the new version/);
      // Service, date, property, order and removing the photograph are not the client's words.
      await set(t, "service='new_launch', given_on='2026-11-01', position=4");
      assert.equal((await row(t)).permission, true);
      // Clearing consent with the edit is always allowed; it must then be recorded again before submitting.
      await as('cm');
      await set(t, "quote='Reworded words.', permission=false");
      await as('cm');
      await fails(`update public.client_stories set state='review' where id='${t}'`, /Permission required/);
      await set(t, "permission=true, consent_note='Fixture: agreed to new wording'");
      // A new note with the change keeps consent and stamps it again.
      await set(t, "quote='Reworded again.', consent_note='Fixture: second agreement'");
      const r = await row(t);
      assert.equal(r.permission, true);
      assert.equal(r.consent_by, ID.cm);
      assert.match(r.consent_note, /second agreement/);
    });

    await ok('AC-09 consent withdrawn from a draft archives it, unfeatures it and drops the photograph', async () => {
      await as('admin');
      await set(t, 'featured=true');
      await as('cm');
      await fails(`update public.client_stories set permission=false, state='archived', quote='x' where id='${t}'`, /Withdraw consent on its own/);
      await set(t, "permission=false, state='archived'");
      const r = await row(t);
      assert.equal(r.state, 'archived');
      assert.equal(r.featured, false);
      assert.equal(r.photo_path, null);
      assert.equal(r.consent_by, null);
      assert.ok(!(await visible()).includes(t));
      // Archiving a draft without touching consent is unchanged: consent and photograph stay.
      await as('cm');
      const keep = await mk({photo_path: PHOTO2});
      await set(keep, "state='archived'");
      const k = await row(keep);
      assert.equal(k.permission, true);
      assert.equal(k.photo_path, PHOTO2);
    });

    await ok('AC-08 unpublished and withdrawn entries leave every public query', async () => {
      await as('cm');
      const id = await mk({byline: 'Fixture D'});
      await publish(id);
      assert.ok((await visible()).includes(id));
      await as('cm');
      await set(id, "state='draft'");
      assert.ok(!(await visible()).includes(id));
      await publish(id);
      await as('cm');
      await set(id, 'permission=false');
      assert.equal((await row(id)).state, 'archived');
      assert.ok(!(await visible()).includes(id));
    });

    await ok('AC-11 members and deactivated accounts cannot write; Content Manager and Sales cannot publish or feature', async () => {
      await as('cm');
      const id = await mk({byline: 'Fixture E'});
      await set(id, "state='review'");
      for (const who of ['member', 'gone', null]) {
        await as(who);
        assert.equal((await q(`update public.client_stories set state='published' returning id`).catch(() => [])).length, 0, String(who));
      }
      for (const who of ['cm', 'sales']) {
        await as(who);
        await fails(`update public.client_stories set state='published' where id='${id}'`, /different approver/);
        await fails(`update public.client_stories set featured=true where id='${id}'`, /Only a Super Admin/);
      }
      // A Super Admin who did not edit it publishes (the four-eyes rule, unchanged).
      await as('admin');
      await set(id, "state='published'");
      assert.equal((await row(id)).state, 'published');
    });

    await ok('AC-12 visitors and members cannot read consent records or staff fields', async () => {
      for (const who of [null, 'member']) {
        await as(who);
        for (const col of ['consent_note', 'consent_by', 'consent_at', 'edited_by', 'approved_by'].concat(who ? [] : ['permission', 'review_note'])) {
          await fails(`select ${col} from public.client_stories`, /permission denied/);
        }
        // Members may read two columns (granted since BL-007 and BL-028), and only on published rows, where they say
        // nothing private: permission is always true and review_note is always empty.
        if (who) {
          const r = await q('select permission, review_note from public.client_stories');
          assert.ok(r.length && r.every(x => x.permission === true && x.review_note === null));
        }
        if (who) assert.equal((await q('select * from public.testimonial_staff_details()')).length, 0);
        else await fails('select * from public.testimonial_staff_details()', /permission denied/);
      }
    });

    await ok('every BL-029 change is in the audit log', async () => {
      const rows = await owner("select after->>'state' s, after->>'permission' p from public.audit_log where table_name='client_stories' and row_id=$1 order by id", [t]);
      assert.ok(rows.some(r => r.s === 'archived' && r.p === 'false'));
    });

    await ok('rollback restores the BL-028 guard and the migration applies again', async () => {
      await db.exec('reset role');
      await db.exec(read('supabase/rollback/20261221135336_testimonial_trust.sql'));
      const src = (await q("select prosrc from pg_proc where proname='guard_client_story'"))[0].prosrc;
      assert.ok(!/wording_changed/.test(src));
      await db.exec(read(MIG));
      assert.ok(/wording_changed/.test((await q("select prosrc from pg_proc where proname='guard_client_story'"))[0].prosrc));
    });
    console.log('BL-029 trust database tests passed');
  } finally {
    await db.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
