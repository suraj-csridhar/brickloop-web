// BL-018: listing media rights, approval and public visibility, on a local copy of the live definitions.
// Runs in PGlite only. Nothing here touches Supabase.
const {PGlite} = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const ID = {
  admin: '00000000-0000-4000-8000-000000000001', cm: '00000000-0000-4000-8000-000000000002',
  sales: '00000000-0000-4000-8000-000000000003', member: '00000000-0000-4000-8000-000000000004',
  gone: '00000000-0000-4000-8000-000000000005',
};

(async () => {
  const db = new PGlite();
  try {
    await db.exec(fs.readFileSync('supabase/tests/media_baseline.sql', 'utf8'));
    await db.exec(`
      insert into auth.users (id) values ${Object.values(ID).map(i => `('${i}')`).join(',')};
      insert into public.user_roles values ('${ID.admin}','admin'),('${ID.cm}','listings_editor'),('${ID.sales}','advisor'),
        ('${ID.member}','member'),('${ID.gone}','listings_editor');
      insert into public.user_deactivations values ('${ID.gone}');
      insert into public.projects values ('pub','Published home','published'),('dft','Draft home','draft');`);
    await db.exec(fs.readFileSync('supabase/migrations/20261219183806_property_media.sql', 'utf8'));

    const as = async who => {
      await db.exec('reset role');
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who ? ID[who] : '']);
      await db.exec(`set role ${who ? 'authenticated' : 'anon'}`);
    };
    const q = async (sql, args) => (await db.query(sql, args)).rows;
    const fails = (sql, re, args) => assert.rejects(db.query(sql, args), re);
    const add = (pid, kind, name, extra = '') => q(
      `insert into public.listing_media (project_id, kind, path, thumb_path, position${extra ? ', caption' : ''})
       values ($1, $2, $1 || '/' || $3, ${kind === 'brochure' ? 'null' : "$1 || '/' || $3 || '-s'"}, 0${extra ? ", '" + extra + "'" : ''})
       returning id, review_state, reviewed_by`, [pid, kind, name]);
    const visible = async who => { await as(who); return (await q('select path from public.listing_media order by path')).map(r => r.path); };

    // 1. Who may add media
    await as('cm');
    const [p1] = await add('pub', 'photo', 'a.webp');
    assert.equal(p1.review_state, 'pending', 'Content Manager upload waits for approval');
    const [r1] = await add('pub', 'render', 'b.webp');
    const [f1] = await add('pub', 'floor_plan', 'c.webp');
    const [b1] = await add('pub', 'brochure', 'd.pdf');
    await q(`insert into public.listing_media (project_id, kind, path, review_state) values ('pub','photo','pub/sneaky.webp','approved')`);
    assert.equal((await q("select review_state from public.listing_media where path='pub/sneaky.webp'"))[0].review_state, 'pending',
      'a Content Manager cannot insert a file as approved');
    await as('admin');
    const [a1] = await add('pub', 'photo', 'e.webp');
    assert.equal(a1.review_state, 'approved', "Super Admin's own upload is approved at once");
    assert.equal(a1.reviewed_by, ID.admin);
    for (const who of ['sales', 'member', 'gone']) {
      await as(who);
      await fails(`insert into public.listing_media (project_id, kind, path) values ('pub','photo','pub/x.webp')`, /row-level security/);
    }
    await as(null);
    await fails(`insert into public.listing_media (project_id, kind, path) values ('pub','photo','pub/x.webp')`, /row-level security/);

    // 2. Public and member see only approved media on published listings
    assert.deepEqual(await visible(null), ['pub/e.webp']);
    assert.deepEqual(await visible('member'), ['pub/e.webp']);
    assert.equal((await visible('sales')).length, 6, 'Sales sees every file in the console');
    assert.equal((await visible('cm')).length, 6);

    // 3. Approval: Super Admin only, rejection needs a reason
    await as('cm');
    await fails(`select public.review_listing_media(array['${p1.id}']::uuid[], true)`, /only a Super Admin/);
    await fails(`update public.listing_media set review_state='approved' where id='${p1.id}'`, /only a Super Admin/);
    await as('sales');
    await fails(`select public.review_listing_media(array['${p1.id}']::uuid[], true)`, /only a Super Admin/);
    await as('admin');
    await fails(`select public.review_listing_media(array['${r1.id}']::uuid[], false, '  ')`, /reason/);
    assert.equal((await q(`select public.review_listing_media(array['${p1.id}','${r1.id}','${f1.id}','${b1.id}']::uuid[], true) n`))[0].n, 4);
    assert.deepEqual(await visible(null), ['pub/a.webp', 'pub/b.webp', 'pub/c.webp', 'pub/d.pdf', 'pub/e.webp']);
    await as(null);
    await fails(`select public.review_listing_media(array['${r1.id}']::uuid[], true)`, /permission denied/);
    await as('admin');
    await q(`select public.review_listing_media(array['${r1.id}']::uuid[], false, 'Render shown without the developer''s credit')`);
    const [rej] = await q(`select review_state, review_note, reviewed_by from public.listing_media where id='${r1.id}'`);
    assert.deepEqual(rej, {review_state: 'rejected', review_note: "Render shown without the developer's credit", reviewed_by: ID.admin});
    assert.ok(!(await visible(null)).includes('pub/b.webp'), 'rejected render is hidden');

    // 4. A Content Manager's edit of approved public content needs approval again; order alone does not
    await as('cm');
    await q(`update public.listing_media set caption='Living room' where id='${p1.id}'`);
    assert.equal((await q(`select review_state from public.listing_media where id='${p1.id}'`))[0].review_state, 'pending');
    assert.ok(!(await visible(null)).includes('pub/a.webp'));
    await as('cm');
    await q(`update public.listing_media set kind='render' where id='${f1.id}'`);
    assert.equal((await q(`select review_state from public.listing_media where id='${f1.id}'`))[0].review_state, 'pending',
      'changing category needs approval again');
    await as('admin');
    await q(`select public.review_listing_media(array['${p1.id}','${f1.id}']::uuid[], true)`);
    await q(`update public.listing_media set caption='Balcony' where id='${a1.id}'`);
    assert.equal((await q(`select review_state from public.listing_media where id='${a1.id}'`))[0].review_state, 'approved',
      "Super Admin's edit stays approved");
    await as('cm');
    const ids = (await q(`select id from public.listing_media where project_id='pub' and kind::text <> 'brochure' order by path desc`)).map(r => r.id);
    await q('select public.reorder_listing_photos($1, $2)', ['pub', ids]);
    const order = await q(`select path, position, review_state from public.listing_media where project_id='pub' and kind::text <> 'brochure' order by position`);
    assert.equal(order[0].path, 'pub/sneaky.webp');
    assert.equal(order.find(o => o.path === 'pub/a.webp').review_state, 'approved', 'reordering keeps approval');
    assert.equal((await q(`select position from public.listing_media where id='${b1.id}'`))[0].position, 0, 'brochure is not in the image order');
    await as('sales');
    await fails('select public.reorder_listing_photos($1, $2)', /Content Manager or Super Admin/, ['pub', ids]);

    // 5. Changes that are never allowed
    await as('cm');
    await fails(`update public.listing_media set project_id='dft' where id='${p1.id}'`, /another listing/);
    await fails(`update public.listing_media set kind='brochure' where id='${p1.id}'`, /brochure cannot/);
    await q(`update public.listing_media set created_by='${ID.sales}' where id='${p1.id}'`);
    assert.equal((await q(`select created_by from public.listing_media where id='${p1.id}'`))[0].created_by, ID.cm, 'uploader cannot be rewritten');
    await fails(`insert into public.listing_media (project_id, kind, path) values ('pub','photo','dft/elsewhere.webp')`, /path_in_folder/);
    await fails(`insert into public.listing_media (project_id, kind, path) values ('pub','brochure','pub/second.pdf')`, /one_brochure/);
    await as('sales');
    assert.equal((await q(`update public.listing_media set caption='x' where id='${p1.id}' returning id`)).length, 0, 'Sales cannot edit');
    assert.equal((await q(`delete from public.listing_media where id='${p1.id}' returning id`)).length, 0, 'Sales cannot remove');

    // 6. Draft listings never show media to the public, even approved
    await as('admin');
    await add('dft', 'photo', 'z.webp');
    assert.ok(!(await visible(null)).some(p => p.startsWith('dft/')));
    assert.ok(!(await visible('member')).some(p => p.startsWith('dft/')));

    // 7. Image limit counts photos, renders and floor plans together
    await as('admin');
    await db.exec(`insert into public.listing_media (project_id, kind, path) select 'dft', 'photo', 'dft/n' || g || '.webp' from generate_series(1, 59) g`);
    await fails(`insert into public.listing_media (project_id, kind, path) values ('dft','floor_plan','dft/over.webp')`, /at most 60/);
    await q(`insert into public.listing_media (project_id, kind, path) values ('dft','brochure','dft/b.pdf')`);

    // 8. Storage: only Content Manager and Super Admin write listing files
    for (const [who, ok] of [['cm', true], ['admin', true], ['sales', false], ['member', false], ['gone', false]]) {
      await as(who);
      for (const bucket of ['listing-images', 'listing-brochures']) {
        const ins = db.query('insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, `pub/${who}-${bucket}`]);
        if (ok) await ins; else await assert.rejects(ins, /row-level security/, `${who} ${bucket}`);
      }
    }
    await as('sales');
    assert.equal((await q("delete from storage.objects where bucket_id='listing-images' returning id")).length, 0, 'Sales cannot delete files');
    await as('cm');
    assert.equal((await q("delete from storage.objects where name='pub/admin-listing-images' returning id")).length, 1);

    // 9. Every change is in the audit log, with who did it
    await as(null); await db.exec('reset role');
    const log = await q(`select actor, action, after->>'review_state' st from public.audit_log where table_name='listing_media' and row_id='${r1.id}'
      and (before is null or before->>'review_state' is distinct from after->>'review_state') order by id`);
    assert.deepEqual(log.map(l => [l.action, l.st]), [['insert', 'pending'], ['update', 'approved'], ['update', 'rejected']]);
    assert.deepEqual(log.map(l => l.actor), [ID.cm, ID.admin, ID.admin]);

    // 10. Rollback file restores the old rules cleanly
    await db.exec(fs.readFileSync('supabase/rollback/20261219183806_property_media.sql', 'utf8').replace(/delete from supabase_migrations[^;]*;/, ''));
    assert.equal((await q(`select count(*)::int n from information_schema.columns where table_name='listing_media' and column_name like 'review%'`))[0].n, 0);
    await as('sales');
    await q(`insert into public.listing_media (project_id, kind, path) values ('pub','photo','pub/after-rollback.webp')`);
    console.log('Media database tests passed');
  } finally { await db.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
