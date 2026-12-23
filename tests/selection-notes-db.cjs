// The Brickloop Selection notes (homepage, 23 Dec 2026) on a local copy of the live definitions. Runs in PGlite only.
// Nothing here touches Supabase. Usage: node tests/selection-notes-db.cjs (needs @electric-sql/pglite).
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
    await db.exec(read('supabase/migrations/20261223090000_selection_notes.sql'));
    ok('the migration applies on top of the live definitions');

    const as = async who => {
      await db.exec('reset role');
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who ? ID[who] : '']);
      await db.exec(`set role ${who ? 'authenticated' : 'anon'}`);
    };
    const q = async (sql, args) => (await db.query(sql, args)).rows;
    const refused = async (sql, re) => { let err; try { await db.query(sql); } catch (e) { err = e; } assert.ok(err && re.test(err.message), 'expected refusal, got ' + (err && err.message)); };

    await as('admin');
    await q(`update public.projects set featured=true, featured_order=1, selection_reason='Test reason.', selection_compromise='Test compromise.' where id='pub'`);
    await db.exec('reset role');
    const [p] = await q(`select selection_reason, selection_compromise from public.projects where id='pub'`);
    assert.equal(p.selection_reason, 'Test reason.'); assert.equal(p.selection_compromise, 'Test compromise.');
    const audit = await q(`select after->>'selection_reason' as a from public.audit_log where table_name='projects' and row_id='pub' order by at desc limit 1`);
    assert.equal(audit[0].a, 'Test reason.');
    ok('a Super Admin writes both notes on a published home; the change is in the audit log');

    await as('cm');
    await refused(`update public.projects set selection_reason='Editor words.' where id='dft'`, /Only a Super Admin/);
    await refused(`insert into public.projects (id, name, is_sample, selection_compromise) values ('new','New',true,'x')`, /Only a Super Admin/);
    await q(`update public.projects set name='Draft sample renamed' where id='dft'`);
    ok('a Content Manager cannot write the notes, and can still edit the rest of a draft');

    await as('admin');
    await refused(`update public.projects set selection_reason='   ' where id='pub'`, /projects_selection_reason_text/);
    await refused(`update public.projects set selection_compromise=repeat('a', 401) where id='pub'`, /projects_selection_compromise_text/);
    await q(`update public.projects set selection_compromise=null where id='pub'`);
    ok('blank or over-400-character notes are refused; a note can be cleared');

    await as(null);
    const pub = await q(`select id, selection_reason from public.projects`);
    assert.deepEqual(pub.map(r => r.id), ['pub']); assert.equal(pub[0].selection_reason, 'Test reason.');
    ok('visitors read the notes of published homes only');

    await db.exec('reset role');
    await db.exec(read('supabase/rollback/20261223090000_selection_notes.sql'));
    const cols = await q(`select column_name from information_schema.columns where table_name='projects' and column_name like 'selection%'`);
    assert.equal(cols.length, 0);
    ok('the rollback removes the columns and the check');
    console.log(`selection notes: ${n} passed`);
  } catch (e) { console.error('FAIL', e.message); process.exitCode = 1; }
})();
