// 30 Dec 2026 listing simplification: the two public columns and the private internal notes, on a local copy of the live
// definitions. Runs in PGlite only. Nothing here touches Supabase.
const {PGlite} = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const ID = { admin: '00000000-0000-4000-8000-000000000001', cm: '00000000-0000-4000-8000-000000000002', member: '00000000-0000-4000-8000-000000000004' };
const read = p => fs.readFileSync(p, 'utf8');
const MIGRATION = 'supabase/migrations/20261230190000_listing_simplify.sql';
const ROLLBACK = 'supabase/rollback/20261230190000_listing_simplify.sql';

(async () => {
  const db = new PGlite();
  let n = 0;
  const ok = msg => { n++; console.log('  ok ' + msg); };
  try {
    await db.exec(read('supabase/tests/listings_baseline.sql'));
    await db.exec(read('supabase/migrations/20261219065355_inventory_lifecycle.sql'));
    await db.exec(read('supabase/migrations/20261220034300_listing_featured.sql'));
    await db.exec(read('supabase/migrations/20261220070503_property_detail.sql'));
    await db.exec(`
      insert into auth.users (id) values ('${ID.admin}'),('${ID.cm}'),('${ID.member}');
      insert into public.user_roles values ('${ID.admin}','admin'),('${ID.cm}','listings_editor'),('${ID.member}','member');
      insert into public.projects (id, name, is_sample, listing_state) values ('pub','Published sample',true,'draft'),('dft','Draft sample',true,'draft');
      update public.projects set listing_state='in_review' where id='pub';
      update public.projects set listing_state='published' where id='pub';`);
    const before = (await db.query(`select id, name, listing_state, amenities from public.projects order by id`)).rows;
    await db.exec(read(MIGRATION));
    const after = (await db.query(`select id, name, listing_state, amenities, development, strengths from public.projects order by id`)).rows;
    assert.deepEqual(after.map(({ development, strengths, ...r }) => r), before, 'existing listings unchanged');
    assert.ok(after.every(r => JSON.stringify(r.development) === '{}' && JSON.stringify(r.strengths) === '[]'));
    ok('the migration applies on top of the live definitions and changes no existing listing');

    const as = async who => {
      await db.exec('reset role');
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who ? ID[who] : '']);
      await db.exec(`set role ${who ? 'authenticated' : 'anon'}`);
    };
    const q = async (sql, args) => (await db.query(sql, args)).rows;
    const fails = (sql, re) => assert.rejects(db.query(sql), re);

    // Valid values from a Content Manager on a draft
    await as('cm');
    await q(`update public.projects set development='{"extent":"7.5 acres","towers":"4","connectivity":["Hebbal metro, 2 km"],"work_hubs":["Manyata Tech Park, 6 km"]}',
      strengths='["Low density","Close to metro"]' where id='dft'`);
    await db.exec('reset role');
    const [d] = await q(`select development, strengths from public.projects where id='dft'`);
    assert.equal(d.development.extent, '7.5 acres'); assert.deepEqual(d.strengths, ['Low density', 'Close to metro']);
    ok('a Content Manager saves development facts, neighbourhood lists and key strengths on a draft');

    // Shapes the site cannot show are refused
    await as('cm');
    await fails(`update public.projects set development='{"price":"1 Cr"}' where id='dft'`, /projects_development_shape/);
    await fails(`update public.projects set development='{"extent":3}' where id='dft'`, /projects_development_shape/);
    await fails(`update public.projects set development='{"extent":"   "}' where id='dft'`, /projects_development_shape/);
    await fails(`update public.projects set development='{"connectivity":"metro"}' where id='dft'`, /projects_development_shape/);
    await fails(`update public.projects set development='{"social":["${'x'.repeat(121)}"]}' where id='dft'`, /projects_development_shape/);
    await fails(`update public.projects set development='[]' where id='dft'`, /projects_development_shape/);
    await fails(`update public.projects set strengths='${JSON.stringify(Array(9).fill('Good'))}' where id='dft'`, /projects_strengths_list/);
    await fails(`update public.projects set strengths='["${'y'.repeat(201)}"]' where id='dft'`, /projects_strengths_list/);
    ok('unknown keys, numbers, blanks, long lines, too many strengths and a non-object are refused');

    // The publication guard still holds for the new columns: a Content Manager cannot change a published home
    await q(`update public.projects set strengths='["Changed"]' where id='pub'`);
    await db.exec('reset role');
    assert.deepEqual((await q(`select strengths from public.projects where id='pub'`))[0].strengths, [], 'the Content Manager change did not apply');
    await as('admin');
    await q(`update public.projects set strengths='["Reviewed by Brickloop"]' where id='pub'`);
    await db.exec('reset role');
    const audit = await q(`select after->'strengths' as s from public.audit_log where table_name='projects' and row_id='pub' order by id desc limit 1`);
    assert.deepEqual(audit[0].s, ['Reviewed by Brickloop']);
    ok('a published home is changed only by a Super Admin, and the change is in the audit log');

    // Visitors read the public columns of published homes only
    await as(null);
    const pub = await q(`select id, development, strengths from public.projects`);
    assert.deepEqual(pub.map(r => r.id), ['pub']);
    assert.deepEqual(pub[0].strengths, ['Reviewed by Brickloop']);
    ok('visitors read development and strengths of published homes only');

    // Internal notes: the team only, never visitors or members
    await as('cm');
    await q(`insert into public.project_notes (project_id, notes) values ('dft', 'Developer may revise the price in March.')`);
    await q(`update public.project_notes set notes = 'Developer revises the price in March.' where project_id = 'dft'`);
    const mine = await q(`select notes, updated_by from public.project_notes`);
    assert.equal(mine[0].notes, 'Developer revises the price in March.'); assert.equal(mine[0].updated_by, ID.cm);
    await fails(`insert into public.project_notes (project_id, notes) values ('pub', '   ')`, /check/);
    await as('admin');
    assert.equal((await q(`select count(*)::int as c from public.project_notes`))[0].c, 1);
    await as('member');
    assert.equal((await q(`select count(*)::int as c from public.project_notes`))[0].c, 0, 'a signed-in member sees no notes');
    await fails(`insert into public.project_notes (project_id, notes) values ('pub', 'x')`, /row-level security|permission/);
    await as(null);
    await fails(`select notes from public.project_notes`, /permission denied/);
    await db.exec('reset role');
    const noteAudit = await q(`select action from public.audit_log where table_name='project_notes' order by id`);
    assert.deepEqual(noteAudit.map(r => r.action), ['insert', 'update']);
    ok('internal notes are read and written by the listings team only, never by members or visitors, and are audited');

    // Deleting a listing removes its notes
    await q(`delete from public.projects where id='dft'`);
    assert.equal((await q(`select count(*)::int as c from public.project_notes`))[0].c, 0);
    ok('a listing deleted for good takes its internal notes with it');

    // Rollback, then apply again
    await db.exec(read(ROLLBACK));
    const cols = (await q(`select column_name from information_schema.columns where table_name='projects' and column_name in ('development','strengths')`)).length;
    const tab = (await q(`select to_regclass('public.project_notes') as t`))[0].t;
    assert.equal(cols, 0); assert.equal(tab, null);
    assert.deepEqual((await q(`select id from public.projects order by id`)).map(r => r.id), ['pub']);
    await db.exec(read(MIGRATION));
    ok('the rollback removes the columns and the notes table and keeps the listings; the migration applies again');
    console.log(`Listing simplification database tests passed (${n})`);
  } catch (e) { console.error(e); process.exitCode = 1; } finally { await db.close(); }
})();
