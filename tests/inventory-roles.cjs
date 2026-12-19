// Isolated staff roles. No accounts or permissions are changed in Supabase.
const {PGlite} = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async()=>{
  const db = new PGlite();
  try {
    await db.exec(`
      create schema private;
      create role authenticated;
      create role anon;
      grant usage on schema private to authenticated;
      create function private.has_role(text) returns boolean language sql as $$
        select current_setting('fixture.staff') in ($1,'admin')
      $$;
      create type listing_state as enum ('draft','in_review','published','delisted');
      create table projects(id text primary key, listing_state listing_state, updated_at timestamptz,
        delist_reason text, accepts_enquiries boolean, eoi_open boolean, is_sample boolean,
        sources jsonb, checked_on date);
      alter table projects enable row level security;
      grant select,insert,update on projects to authenticated;
      create policy staff_select on projects for select to authenticated using
        (listing_state='published' or private.has_role('listings_editor') or private.has_role('approver'));
      create policy staff_insert on projects for insert to authenticated with check(private.has_role('listings_editor'));
      create policy staff_update on projects for update to authenticated using
        ((private.has_role('listings_editor') and listing_state in ('draft','in_review')) or private.has_role('approver'))
        with check(private.has_role('listings_editor') or private.has_role('approver'));
    `);
    await db.exec(fs.readFileSync('supabase/migrations/20261219065355_inventory_lifecycle.sql','utf8'));
    const staff = role => db.exec("set fixture.staff='"+role+"'");
    const step = (state,reason=null) => db.query("select set_listing_state('qa',$1,$2)",[state,reason]);
    await db.exec('set role authenticated');
    await staff('listings_editor');
    await db.exec("insert into projects values('qa','draft',now(),null,true,true,false,'[\"source\"]',current_date)");
    await assert.rejects(step('published'),/Only an approver/);
    await step('in_review');
    await assert.rejects(step('published'),/Only an approver/);
    await staff('approver');
    await step('published');
    await staff('member');
    await assert.rejects(step('delisted','QA'),/Staff access/);
    await staff('listings_editor');
    await assert.rejects(step('delisted','QA'),/Only an approver/);
    await staff('approver');
    await assert.rejects(step('delisted',' '),/reason/);
    await step('delisted','QA');
    assert.deepEqual((await db.query("select listing_state,accepts_enquiries,eoi_open from projects")).rows,
      [{listing_state:'delisted',accepts_enquiries:false,eoi_open:false}]);
    await assert.rejects(step('published'),/Invalid listing/);
    await step('draft');
    await assert.rejects(step('published'),/Invalid listing/);
    console.log('Inventory role tests passed');
  } finally { await db.close() }
})().catch(e=>{console.error(e);process.exitCode=1});
