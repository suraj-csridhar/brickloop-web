// BL-022: what visitors can read from client_stories, on a local copy of the live definitions plus BL-021 (PGlite only).
// Runs the same filters the site sends: the homepage (published, featured first, then order) and a property page
// (the same, for one home). Checks publication, unpublication, archiving, ordering, the property link, the empty
// state and that no consent or staff field is readable with the public key. Nothing here touches Supabase.
// Usage: NODE_PATH=<folder with @electric-sql/pglite> node tests/public-testimonials-db.cjs
const {PGlite} = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const ID = {admin: '00000000-0000-4000-8000-000000000001', cm: '00000000-0000-4000-8000-000000000002',
  admin2: '00000000-0000-4000-8000-000000000006', member: '00000000-0000-4000-8000-000000000004'};
const read = f => fs.readFileSync(f, 'utf8');
const PUBLIC = 'id, byline, quote, dilemma, advice, outcome, position, state, photo_path, service, given_on, featured, project_id';
let n = 0;

(async () => {
  const db = new PGlite();
  try {
    await db.exec(read('supabase/tests/media_baseline.sql'));
    await db.exec(`
      insert into auth.users (id) values ${Object.values(ID).map(i => `('${i}')`).join(',')};
      insert into public.user_roles values ('${ID.admin}','admin'),('${ID.admin2}','admin'),('${ID.cm}','listings_editor'),('${ID.member}','member');
      insert into public.projects values ('pub','Published home','published'),('other','Other home','published');`);
    for (const f of ['20261219183806_property_media', '20261219051147_client_stories', '20261219051255_client_story_policies', '20261220092707_testimonials'])
      await db.exec(read(`supabase/migrations/${f}.sql`));

    const as = async who => {
      await db.exec('reset role');
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who ? ID[who] : '']);
      await db.exec(`set role ${who ? 'authenticated' : 'anon'}`);
    };
    const q = async (sql, args) => (await db.query(sql, args)).rows;
    const ok = (name, f) => f().then(() => { n++; console.log('  ok', name); });
    const set = (id, sets) => q(`update public.client_stories set ${sets} where id=$1`, [id]);

    // Staff write testimonials the BL-021 way: draft, consent with a note, submit, a second Super Admin publishes.
    const make = async (byline, extra = {}, upTo = 'published') => {
      await as('cm');
      const v = {byline, quote: `Words from ${byline}.`, service: 'home_search', given_on: '2026-11-01', ...extra};
      const cols = Object.keys(v);
      const [r] = await q(`insert into public.client_stories (${cols}) values (${cols.map((_, i) => '$' + (i + 1))}) returning id`, Object.values(v));
      if (upTo === 'draft') return r.id;
      await set(r.id, "permission=true, consent_note='Signed form'");
      await set(r.id, "state='review'");
      if (upTo === 'review') return r.id;
      await as('admin');
      await set(r.id, "state='published'");
      return r.id;
    };
    const homepage = () => q(`select ${PUBLIC} from public.client_stories where state='published' order by featured desc, position, id limit 3`);
    const property = id => q(`select ${PUBLIC} from public.client_stories where state='published' and project_id=$1 order by featured desc, position, id limit 3`, [id]);
    const names = rows => rows.map(r => r.byline);

    let a, b, c;
    await ok('with nothing published, both queries return nothing, so the site hides the section', async () => {
      await make('Draft only', {project_id: 'pub'}, 'draft');
      await make('Waiting', {project_id: 'pub'}, 'review');
      await as(null);
      assert.deepEqual(await homepage(), []);
      assert.deepEqual(await property('pub'), []);
    });

    await ok('published testimonials show; featured first, then by display order', async () => {
      a = await make('Second', {project_id: 'pub', position: 2});
      b = await make('First', {project_id: 'pub', position: 1, photo_path: 'testimonials/11111111-2222-4333-8444-555555555555.webp'});
      c = await make('Unlinked', {position: 3});
      await as(null);
      assert.deepEqual(names(await homepage()), ['First', 'Second', 'Unlinked']);
      await as('admin');
      await set(c, 'featured=true');
      await as(null);
      assert.deepEqual(names(await homepage()), ['Unlinked', 'First', 'Second']);
    });

    await ok('a property page gets only the published testimonials linked to that home', async () => {
      await as(null);
      assert.deepEqual(names(await property('pub')), ['First', 'Second']);
      assert.deepEqual(await property('other'), []);
      const [first] = await property('pub');
      assert.equal(first.photo_path, 'testimonials/11111111-2222-4333-8444-555555555555.webp');
      assert.equal((await property('pub'))[1].photo_path, null, 'a testimonial without a photograph is still shown');
    });

    await ok('unpublishing and archiving take a testimonial off both at once', async () => {
      await as('cm');
      await set(a, "state='draft'");
      await as(null);
      assert.deepEqual(names(await property('pub')), ['First']);
      assert.ok(!names(await homepage()).includes('Second'));
      await as('cm');
      await set(b, "state='archived'");
      await as(null);
      assert.deepEqual(await property('pub'), [], 'last one gone: the property section hides');
      assert.deepEqual(names(await homepage()), ['Unlinked']);
      await as('cm');
      await set(c, 'permission=false');
      await as(null);
      assert.deepEqual(await homepage(), [], 'withdrawn consent: nothing left, the homepage section hides');
    });

    await ok('the public key and a signed-in member cannot read consent or staff fields, or drafts', async () => {
      for (const who of [null, 'member']) {
        await as(who);
        for (const col of ['consent_note', 'consent_by', 'consent_at', 'edited_by', 'approved_by'])
          await assert.rejects(db.query(`select ${col} from public.client_stories`), /permission denied/, `${who || 'visitor'}: ${col}`);
        assert.equal((await q("select id from public.client_stories where state <> 'published'")).length, 0);
      }
      await as(null);
      await assert.rejects(db.query('select permission from public.client_stories'), /permission denied/);
      await assert.rejects(db.query('select * from public.testimonial_staff_details()'), /permission denied/);
    });

    console.log(`Public testimonial database tests passed (${n})`);
  } finally {
    await db.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
