// BL-017 database tests: sign-in roles, invitations, deactivation, escalation attempts and the audit log.
// Runs in an isolated in-memory Postgres (PGlite). Nothing here touches Supabase.
// Fixture: supabase/tests/rbac_baseline.sql (the live role objects as of 19 Dec 2026).
const { PGlite } = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = f => fs.readFileSync(f, 'utf8');
const MIGRATION = 'supabase/migrations/20261219112844_admin_rbac.sql';
const ROLLBACK = 'supabase/rollback/20261219112844_admin_rbac.sql';
const MERGE = 'supabase/migrations/20261219170000_role_merge.sql';
const MERGE_BACK = 'supabase/rollback/20261219170000_role_merge.sql';

const ID = {
  sa: '00000000-0000-0000-0000-0000000000a1', sa2: '00000000-0000-0000-0000-0000000000a2',
  cm: '00000000-0000-0000-0000-0000000000c1', sales: '00000000-0000-0000-0000-0000000000b1',
  sales2: '00000000-0000-0000-0000-0000000000b2', member: '00000000-0000-0000-0000-0000000000d1',
  client: '00000000-0000-0000-0000-0000000000e1', client2: '00000000-0000-0000-0000-0000000000e2',
};
const BRIEF = { mine: '10000000-0000-0000-0000-000000000001', other: '10000000-0000-0000-0000-000000000002',
  sales2: '10000000-0000-0000-0000-000000000003' };
let passed = 0;
const ok = (name) => { passed++; console.log('  ok', name); };

(async () => {
  const db = new PGlite();
  const as = async who => { await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who ? ID[who] : '']); await db.exec(`set role ${who ? 'authenticated' : 'anon'}`); };
  const sys = async () => { await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub', '', false)"); };
  const q = async (sql, args) => (await db.query(sql, args)).rows;
  const n = async (sql, args) => (await q(sql, args)).length;
  const fails = async (sql, re, args) => assert.rejects(db.query(sql, args), re);
  try {
    await db.exec(read('supabase/tests/rbac_baseline.sql'));
    // People: the email link confirms the address, which creates the profile and member role.
    for (const [k, id] of Object.entries(ID)) await db.query('insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())', [id, k + '@example.test']);
    await db.exec(`
      insert into public.user_roles (user_id, role) values
        ('${ID.sa}', 'admin'), ('${ID.sa2}', 'admin'), ('${ID.cm}', 'listings_editor'), ('${ID.sales}', 'advisor'), ('${ID.sales2}', 'advisor');
      insert into public.briefs (id, user_id, assigned_advisor) values
        ('${BRIEF.mine}', '${ID.client}', '${ID.sales}'), ('${BRIEF.other}', '${ID.client2}', null), ('${BRIEF.sales2}', '${ID.client2}', '${ID.sales2}');
      insert into public.eois (user_id, assigned_advisor) values ('${ID.client}', '${ID.sales}');
      insert into public.profiles (id, full_name) values ('${ID.client}', 'Client One') on conflict (id) do update set full_name = excluded.full_name;
      insert into auth.sessions (id, user_id) values ('20000000-0000-0000-0000-000000000001', '${ID.sales2}'), ('20000000-0000-0000-0000-000000000002', '${ID.sales2}');
      insert into auth.refresh_tokens (token, user_id, session_id) values ('t1', '${ID.sales2}', '20000000-0000-0000-0000-000000000001'),
        ('t2', '${ID.sales2}', '20000000-0000-0000-0000-000000000002'), ('t3', '${ID.sales2}', null);`);

    console.log('Before BL-017 (the live rules)');
    await sys(); await db.query("delete from public.user_roles where user_id = $1 and role = 'advisor'", [ID.sales]);
    await as('sales');
    assert.equal(await n('select 1 from public.briefs'), 1);
    ok('a person whose Sales role was removed could still read the enquiry assigned to them (the gap BL-017 closes)');
    await sys(); await db.query("insert into public.user_roles (user_id, role) values ($1, 'advisor')", [ID.sales]);

    await sys(); await db.exec(read(MIGRATION));
    console.log('After BL-017');

    // Visitors who are not signed in
    await as(null);
    await fails('select * from public.user_roles', /permission denied/);
    await fails('select * from public.user_deactivations', /permission denied/);
    await fails('select public.my_access()', /permission denied/);
    await fails("select public.grant_role($1, 'admin')", /permission denied/, [ID.member]);
    ok('visitors cannot read roles or call any role function');

    // A member (signed in, no team role) tries to give themselves power
    await as('member');
    await fails("select public.grant_role($1, 'admin')", /only an admin/, [ID.member]);
    await fails("select public.admin_add_person('member@example.test', 'admin')", /only an admin/);
    await fails(`insert into public.user_roles (user_id, role) values ('${ID.member}', 'admin')`, /permission denied/);
    await fails(`update public.user_roles set role = 'admin' where user_id = '${ID.member}'`, /permission denied/);
    await fails(`delete from public.user_deactivations`, /permission denied/);
    await fails(`insert into public.pending_roles (email, role) values ('member@example.test', 'admin')`, /permission denied/);
    await fails('select * from public.admin_users()', /only an admin/);
    await fails(`select public.admin_deactivate_user('${ID.sa}', 'x')`, /only an admin/);
    await fails(`select public.admin_reactivate_user('${ID.sa}')`, /only an admin/);
    await fails(`select private.is_active('${ID.sa}')`, /permission denied/);
    assert.equal(await n('select 1 from public.audit_log'), 0);
    assert.equal(await n('select 1 from public.pending_roles'), 0);
    assert.equal(await n('select 1 from public.user_deactivations'), 0);
    assert.equal(await n('select 1 from public.briefs'), 0);
    assert.equal(await n('select 1 from public.user_roles'), 1);
    assert.equal(await n(`update public.profiles set full_name = 'Taken over' where id = '${ID.client}' returning 1`), 0);
    assert.deepEqual((await q('select public.my_access() a'))[0].a, { active: true, roles: ['member'] });
    ok('a member cannot grant, invite, deactivate, read the audit log or change anyone else (11 attempts refused)');

    // Content Manager
    await as('cm');
    await fails("select public.grant_role($1, 'admin')", /only an admin/, [ID.cm]);
    await fails("select public.revoke_role($1, 'advisor')", /only an admin/, [ID.sales]);
    await fails("select public.admin_add_person('new@example.test', 'advisor')", /only an admin/);
    assert.equal(await n('select 1 from public.briefs'), 0);
    assert.equal(await n('select 1 from public.eois'), 0);
    assert.equal(await n(`select 1 from public.profiles where id = '${ID.client}'`), 0);
    await fails(`select public.set_brief_status('${BRIEF.mine}', 'closed')`, /not allowed/);
    ok('a Content Manager cannot change roles or see enquiries and client details');

    // Sales
    await as('sales');
    assert.deepEqual((await q('select id from public.briefs')).map(r => r.id), [BRIEF.mine]);
    assert.equal(await n('select 1 from public.eois'), 1);
    assert.equal(await n(`select 1 from public.profiles where id in ('${ID.client}', '${ID.client2}')`), 1);
    await db.query(`select public.set_brief_status('${BRIEF.mine}', 'in_review')`);
    await db.query(`select public.log_enquiry_event('${BRIEF.mine}', 'note', 'Called back')`);
    assert.equal(await n('select 1 from public.enquiry_events'), 2);
    await fails(`select public.set_brief_status('${BRIEF.other}', 'closed')`, /not allowed/);
    await fails(`select public.assign_enquiry('${BRIEF.other}', '${ID.sales}')`, /only an admin/);
    await fails("select public.grant_role($1, 'admin')", /only an admin/, [ID.sales]);
    assert.equal(await n('select 1 from public.user_deactivations'), 0);
    ok('Sales sees and works only the enquiries assigned to them, and their clients');

    // Super Admin removes the Sales role: access through assignment ends with it
    await as('sa');
    await db.query("select public.revoke_role($1, 'advisor')", [ID.sales]);
    await as('sales');
    assert.equal(await n('select 1 from public.briefs'), 0);
    assert.equal(await n('select 1 from public.eois'), 0);
    assert.equal(await n('select 1 from public.enquiry_events'), 0);
    assert.equal(await n(`select 1 from public.profiles where id = '${ID.client}'`), 0);
    await fails(`select public.set_brief_status('${BRIEF.mine}', 'closed')`, /not allowed/);
    await fails(`select public.log_enquiry_event('${BRIEF.mine}', 'note', 'x')`, /not allowed/);
    await as('sa');
    await db.query("select public.grant_role($1, 'advisor')", [ID.sales]);
    ok('removing the Sales role ends access to assigned enquiries, events and client details');

    // Invitations
    await as('sa');
    assert.equal((await q("select public.admin_add_person(' New.Person@Example.test ', 'advisor') r"))[0].r, 'waiting');
    assert.equal((await q("select public.admin_add_person('sales2@example.test', 'listings_editor') r"))[0].r, 'granted');
    await sys();
    await db.exec("insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f1', 'new.person@example.test')");
    assert.equal(await n("select 1 from public.user_roles where user_id = '00000000-0000-0000-0000-0000000000f1' and role = 'advisor'"), 0);
    await db.exec("update auth.users set email_confirmed_at = now() where id = '00000000-0000-0000-0000-0000000000f1'");
    assert.equal(await n("select 1 from public.user_roles where user_id = '00000000-0000-0000-0000-0000000000f1' and role = 'advisor'"), 1);
    assert.equal(await n('select 1 from public.pending_roles'), 0);
    ok('an invitation applies only after the invited person confirms that email address');

    await as('sa');
    await db.query("select public.admin_add_person('late@example.test', 'admin')");
    await sys();
    await db.exec("update public.pending_roles set added_at = now() - interval '15 days' where email = 'late@example.test'");
    await db.exec("insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000f2', 'late@example.test', now())");
    assert.equal(await n("select 1 from public.user_roles where user_id = '00000000-0000-0000-0000-0000000000f2' and role = 'admin'"), 0);
    assert.equal(await n('select 1 from public.pending_roles'), 0);
    await as('sa');
    await db.query("select public.admin_add_person('again@example.test', 'advisor')");
    await sys(); await db.exec("update public.pending_roles set added_at = now() - interval '13 days'");
    await as('sa'); await db.query("select public.admin_add_person('again@example.test', 'advisor')");
    assert.ok((await q("select added_at > now() - interval '1 minute' fresh from public.pending_roles"))[0].fresh);
    await db.query("select public.admin_cancel_pending('again@example.test', 'advisor')");
    ok('an invitation older than 14 days gives nothing, and inviting again starts a fresh 14 days');

    // Deactivation
    await as('sales2');
    assert.equal(await n('select 1 from public.briefs'), 1);
    await as('cm');
    await fails(`select public.admin_deactivate_user('${ID.sales2}', 'Left')`, /only an admin/);
    await as('sa');
    await fails(`select public.admin_deactivate_user('${ID.sa}', 'Testing')`, /your own account/);
    await fails(`select public.admin_deactivate_user('${ID.sales2}', '   ')`, /reason/);
    await db.query(`select public.admin_deactivate_user('${ID.sales2}', 'Left Brickloop')`);
    await fails(`select public.admin_deactivate_user('${ID.sales2}', 'Again')`, /already deactivated/);
    await sys();
    const [u] = await q(`select banned_until > now() + interval '99 years' banned from auth.users where id = '${ID.sales2}'`);
    assert.ok(u.banned);
    assert.equal(await n(`select 1 from auth.sessions where user_id = '${ID.sales2}'`), 0);
    assert.equal(await n(`select 1 from auth.refresh_tokens where user_id = '${ID.sales2}' and not revoked`), 0);
    ok('deactivation blocks sign-in and ends every session of that account');

    // The deactivated person's access token is still valid for up to an hour: the database refuses it anyway.
    await as('sales2');
    assert.equal(await n('select 1 from public.briefs'), 0);
    assert.equal(await n(`select 1 from public.profiles where id = '${ID.client2}'`), 0);
    assert.deepEqual((await q('select public.my_access() a'))[0].a.active, false);
    await fails(`select public.set_brief_status('${BRIEF.sales2}', 'closed')`, /not allowed/);
    assert.equal((await q('select private.has_role($1) r', ['listings_editor']))[0].r, false);
    assert.equal((await q('select private.is_staff() r'))[0].r, false);
    ok('a deactivated account keeps no staff permission, even with a token issued before');

    await as('sa');
    await fails(`select public.grant_role('${ID.sales2}', 'admin')`, /deactivated/);
    await fails("select public.admin_add_person('sales2@example.test', 'admin')", /deactivated/);
    await fails(`select public.assign_enquiry('${BRIEF.other}', '${ID.sales2}')`, /not an active advisor/);
    const people = await q('select email, deactivated_at is not null off, deactivation_reason from public.admin_users() where id = $1', [ID.sales2]);
    assert.deepEqual(people, [{ email: 'sales2@example.test', off: true, deactivation_reason: 'Left Brickloop' }]);
    ok('a deactivated account cannot be given roles or enquiries, and the people list shows why it is off');

    // A deactivated Super Admin loses Super Admin powers
    await db.query(`select public.admin_deactivate_user('${ID.sa2}', 'Laptop lost')`);
    await as('sa2');
    await fails(`select public.admin_reactivate_user('${ID.sa2}')`, /only an admin/);
    await fails("select public.grant_role($1, 'admin')", /only an admin/, [ID.member]);
    assert.equal(await n('select 1 from public.audit_log'), 0);
    await as('sa');
    await fails("select public.revoke_role($1, 'admin')", /own admin role/, [ID.sa]);
    ok('a deactivated Super Admin can do nothing, and the last active Super Admin stays');

    // Reactivation
    await db.query(`select public.admin_reactivate_user('${ID.sales2}')`);
    await fails(`select public.admin_reactivate_user('${ID.sales2}')`, /not deactivated/);
    await as('sales2');
    assert.equal(await n('select 1 from public.briefs'), 1);
    await sys();
    assert.equal((await q(`select banned_until from auth.users where id = '${ID.sales2}'`))[0].banned_until, null);
    await db.exec(`update auth.users set banned_until = now() + interval '1 day' where id = '${ID.member}'`);
    await db.exec(`insert into public.user_deactivations (user_id, reason) values ('${ID.member}', 'fixture')`);
    await as('sa'); await db.query(`select public.admin_reactivate_user('${ID.member}')`); await sys();
    assert.ok((await q(`select banned_until is not null b from auth.users where id = '${ID.member}'`))[0].b);
    ok('reactivation restores the roles the account had, and never lifts a shorter ban set elsewhere');

    // Audit log
    await as('sa');
    const log = await q("select actor, action, table_name, coalesce(after, before) ->> 'reason' reason from public.audit_log where table_name = 'user_deactivations' order by id");
    assert.deepEqual(log.map(r => [r.actor, r.action, r.reason]), [
      [ID.sa, 'insert', 'Left Brickloop'], [ID.sa, 'insert', 'Laptop lost'], [ID.sa, 'delete', 'Left Brickloop'],
      [null, 'insert', 'fixture'], [ID.sa, 'delete', 'fixture']]);
    assert.ok(await n(`select 1 from public.audit_log where table_name = 'user_roles' and action = 'delete' and actor = '${ID.sa}'`) >= 1);
    assert.ok(await n("select 1 from public.audit_log where table_name = 'pending_roles' and action = 'insert'") >= 3);
    assert.equal(await n('select 1 from public.user_deactivations'), 1);
    ok('every role change, invitation, deactivation and reactivation is in the audit log with who did it');

    // Rollback and re-apply
    await sys();
    await db.exec(read(ROLLBACK));
    await as('sales2');
    assert.equal(await n('select 1 from public.briefs'), 1);
    await sys();
    await db.exec(read(MIGRATION));
    ok('the rollback restores the previous rules and the migration applies again');

    // Role merge (19 Dec): Approver is part of Super Admin; Sales and Content Manager have the same access.
    console.log('After the role merge');
    await sys(); await db.exec(read(MERGE));
    await db.exec(`insert into public.user_roles (user_id, role) values ('${ID.member}', 'approver')`); // a leftover approver row
    await as('member');
    assert.equal((await q("select private.has_role('approver') r"))[0].r, false);
    assert.equal((await q('select private.is_staff() r'))[0].r, false);
    await as('sa');
    assert.equal((await q("select private.has_role('approver') r"))[0].r, true);
    await fails(`select public.grant_role('${ID.cm}', 'approver')`, /part of Super Admin/);
    await fails("select public.admin_add_person('new2@example.test', 'approver')", /part of Super Admin/);
    await sys(); await db.exec(`delete from public.user_roles where user_id = '${ID.member}' and role = 'approver'`);
    ok('an approver role grants nothing and can no longer be given; only a Super Admin approves');

    await as('cm');
    for (const r of ['advisor', 'listings_editor']) assert.equal((await q('select private.has_role($1) r', [r]))[0].r, true);
    assert.equal((await q("select private.has_role('admin') r"))[0].r, false);
    assert.equal(await n('select 1 from public.briefs'), 0);
    await as('sa');
    await db.query(`select public.assign_enquiry('${BRIEF.other}', '${ID.cm}')`);
    await as('cm');
    assert.deepEqual((await q('select id from public.briefs')).map(r => r.id), [BRIEF.other]);
    await db.query(`select public.set_brief_status('${BRIEF.other}', 'in_review')`);
    assert.equal(await n(`select 1 from public.profiles where id = '${ID.client2}'`), 1);
    await fails(`select public.set_brief_status('${BRIEF.mine}', 'closed')`, /not allowed/);
    await fails("select public.grant_role($1, 'admin')", /only an admin/, [ID.cm]);
    assert.equal(await n('select 1 from public.audit_log'), 0);
    await as('sales');
    for (const r of ['advisor', 'listings_editor']) assert.equal((await q('select private.has_role($1) r', [r]))[0].r, true);
    assert.deepEqual((await q('select id from public.briefs')).map(r => r.id), [BRIEF.mine]);
    ok('Sales and Content Manager have the same access, and each sees only the enquiries assigned to them');

    await as('sa'); await db.query(`select public.admin_deactivate_user('${ID.cm}', 'merge check')`);
    await as('cm');
    assert.equal(await n('select 1 from public.briefs'), 0);
    assert.equal((await q("select private.has_role('listings_editor') r"))[0].r, false);
    await as('sa'); await db.query(`select public.admin_reactivate_user('${ID.cm}')`);
    await as('member');
    await fails("select public.grant_role($1, 'advisor')", /only an admin/, [ID.member]);
    assert.equal(await n('select 1 from public.briefs'), 0);
    ok('deactivation and member limits are unchanged by the merge');

    await sys(); await db.exec(read(MERGE_BACK));
    await as('cm');
    assert.equal(await n('select 1 from public.briefs'), 0, 'after undoing the merge a Content Manager no longer sees enquiries');
    await sys(); await db.exec(read(MERGE));
    ok('the role merge can be undone and applied again');

    console.log(`RBAC database tests passed (${passed})`);
  } finally { await db.close(); }
})().catch(e => { console.error(e.message, e.where || "", e.stack.split("\n").slice(1, 3).join(" ")); process.exitCode = 1; });
