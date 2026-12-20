// BL-020: the property detail columns on a local copy of the live definitions. Runs in PGlite only.
// Nothing here touches Supabase.
const {PGlite} = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const ID = { admin: '00000000-0000-4000-8000-000000000001', cm: '00000000-0000-4000-8000-000000000002' };
const read = p => fs.readFileSync(p, 'utf8');

(async () => {
  const db = new PGlite();
  let n = 0;
  const ok = msg => { n++; console.log('  ok ' + msg); };
  try {
    await db.exec(read('supabase/tests/listings_baseline.sql'));
    await db.exec(read('supabase/migrations/20261219065355_inventory_lifecycle.sql'));
    await db.exec(read('supabase/migrations/20261220034300_listing_featured.sql'));
    await db.exec(`
      insert into auth.users (id) values ('${ID.admin}'),('${ID.cm}');
      insert into public.user_roles values ('${ID.admin}','admin'),('${ID.cm}','listings_editor');
      insert into public.projects (id, name, is_sample, listing_state) values ('pub','Published sample',true,'draft'),('dft','Draft sample',true,'draft');
      update public.projects set listing_state='in_review' where id='pub';
      update public.projects set listing_state='published' where id='pub';`);
    await db.exec(read('supabase/migrations/20261220050000_property_detail.sql'));
    ok('the migration applies on top of the live definitions');

    // The SQL test file, inside a transaction that is rolled back
    const lines = read('supabase/tests/property_detail_test.sql');
    await db.exec('begin');
    await db.exec(lines.replace(/select case when bool_and[\s\S]*$/, ''));
    const res = (await db.query(`select case when bool_and(ok) then 'ALL PASSED' else 'FAILED: ' || string_agg(t, '; ') filter (where not ok) end as result, count(*)::int as checks from bl020_results`)).rows[0];
    await db.exec('rollback');
    assert.equal(res.result, 'ALL PASSED'); assert.equal(res.checks, 12);
    ok('supabase/tests/property_detail_test.sql: ALL PASSED (12 checks)');

    const as = async who => {
      await db.exec('reset role');
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who ? ID[who] : '']);
      await db.exec(`set role ${who ? 'authenticated' : 'anon'}`);
    };
    const q = async (sql, args) => (await db.query(sql, args)).rows;

    // A Content Manager fills in a draft; a Super Admin changes a published home
    await as('cm');
    await q(`update public.projects set amenities='["Clubhouse"]', specifications='["Flooring: tiles"]', map_lat=12.9716, map_lng=77.5946 where id='dft'`);
    await as('admin');
    await q(`update public.projects set amenities='["Pool"]', map_lat=13.0355, map_lng=77.597 where id='pub'`);
    await db.exec('reset role');
    const [d] = await q(`select amenities, specifications, map_lat::float as la from public.projects where id='dft'`);
    assert.deepEqual(d.amenities, ['Clubhouse']); assert.equal(d.la, 12.9716);
    const audit = await q(`select after->'amenities' as a from public.audit_log where table_name='projects' and row_id='pub' order by at desc limit 1`);
    assert.deepEqual(audit[0].a, ['Pool']);
    ok('a Content Manager edits a draft and a Super Admin a published home; the change is in the audit log');

    // Visitors read the fields of published homes only
    await as(null);
    const pub = await q(`select id, amenities, map_lat::float as la from public.projects`);
    assert.deepEqual(pub.map(r => r.id), ['pub']);
    assert.deepEqual(pub[0].amenities, ['Pool']); assert.equal(pub[0].la, 13.0355);
    ok('visitors read amenities and the map pin of published homes only');

    // A Content Manager still cannot change a published home directly
    await as('cm');
    await q(`update public.projects set amenities='["Gym"]' where id='pub'`);
    await db.exec('reset role');
    assert.deepEqual((await q(`select amenities from public.projects where id='pub'`))[0].amenities, ['Pool']);
    ok('a Content Manager cannot change a published home directly (existing rule holds)');

    // Rollback removes the columns and leaves the rest
    await db.exec(read('supabase/rollback/20261220050000_property_detail.sql'));
    const cols = await q(`select column_name from information_schema.columns where table_name='projects' and column_name in ('amenities','specifications','map_lat','map_lng')`);
    assert.equal(cols.length, 0);
    assert.equal((await q(`select count(*)::int as c from public.projects`))[0].c, 2);
    ok('the rollback removes the four columns and keeps the listings');
    console.log(`Property detail database tests passed (${n})`);
  } catch (e) { console.error(e); process.exitCode = 1; } finally { await db.close(); }
})();
