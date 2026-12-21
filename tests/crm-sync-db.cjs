// BL-025: the CRM queue on a local copy of the live definitions. Runs in PGlite only; nothing here touches Supabase.
// Usage: node tests/crm-sync-db.cjs   (needs @electric-sql/pglite; NODE_PATH may point at it)
const { PGlite } = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ID = {
  admin: '00000000-0000-4000-8000-000000000001', sales: '00000000-0000-4000-8000-000000000002',
  member: '00000000-0000-4000-8000-000000000004',
};
const read = p => fs.readFileSync(p, 'utf8');
const WORDING = 'I agree that Brickloop may contact me about this request on WhatsApp or by phone.';

// What BL-025 reads that the BL-024 fixture leaves out: consents, the audit log, and the outbox read policy (as live on 21 Dec 2026).
const EXTRA = `
alter table public.eois add column created_at timestamptz not null default now();
grant usage on schema public, private, auth to service_role;
create type public.consent_purpose as enum ('contact_phone', 'contact_whatsapp', 'contact_email', 'share_with_developer', 'updates');
create table public.consents (id bigint generated always as identity primary key, user_id uuid default auth.uid(), purpose public.consent_purpose not null,
  granted boolean not null, wording text, wording_version text, created_at timestamptz not null default now());
create table public.audit_log (id bigint generated always as identity primary key, at timestamptz not null default now(), actor uuid,
  action text, table_name text, row_id text, before jsonb, after jsonb);
alter table public.outbox enable row level security;
create policy outbox_admin on public.outbox for select to authenticated using (private.has_role('admin'::app_role));
grant select on public.outbox to authenticated;
create or replace function public.set_crm_delivery(mode text) returns void language plpgsql security definer set search_path to '' as $f$
begin
  if not private.has_role('admin') then raise exception 'only an admin can change delivery'; end if;
  update public.settings set value = to_jsonb(mode) where key = 'crm_delivery';
end $f$;
create or replace function public.claim_outbox(batch integer default 10) returns setof public.outbox language sql security definer set search_path to '' as $f$
  update public.outbox o set state = 'sending', attempts = o.attempts + 1, updated_at = now()
   where o.id in (select id from public.outbox where state = 'pending' and next_attempt_at <= now() order by id limit greatest(1, least(batch, 50)) for update skip locked)
  returning o.*; $f$;
create function public.finish_outbox(item bigint, outcome text, err text default null) returns void language plpgsql security definer set search_path to '' as $f$
begin update public.outbox set state = 'failed' where id = item; end $f$;
create or replace function public.retry_delivery(item bigint) returns void language plpgsql security definer set search_path to '' as $f$
begin if not private.has_role('admin') then raise exception 'only an admin can retry'; end if; end $f$;
grant execute on function public.retry_delivery(bigint), public.set_crm_delivery(text) to authenticated;
`;

(async () => {
  const map = await import(pathToFileURL(path.resolve('supabase/functions/crm-sync/map.js')).href);
  const db = new PGlite();
  let n = 0;
  const ok = msg => { n++; console.log('  ok ' + msg); };
  const as = async who => {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who && ID[who] ? ID[who] : '']);
    await db.exec(`set role ${who === 'service' ? 'service_role' : who ? 'authenticated' : 'anon'}`);
  };
  const q = async (sql, args) => (await db.query(sql, args)).rows;
  const lead = async (o = {}) => {
    const a = { full_name: 'Test Buyer', phone: '98450 12345', intent: 'shortlist', consent: true, consent_wording: WORDING,
      project: null, preferred_time: null, message: null, details: {}, page: '#top', ...o };
    const [r] = await q(`select public.submit_lead($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10) as ref`,
      [a.full_name, a.phone, a.intent, a.consent, a.consent_wording, a.project, a.preferred_time, a.message, JSON.stringify(a.details), a.page]);
    return r.ref;
  };
  const box = async () => { await db.exec('reset role'); return q(`select * from public.outbox order by id`); };

  try {
    await db.exec(read('supabase/tests/leads_baseline.sql'));
    await db.exec(read('supabase/migrations/20261221025224_requirement_capture.sql'));
    await db.exec(EXTRA);
    await db.exec(`
      insert into auth.users (id, email) values ('${ID.admin}','admin@test.invalid'),('${ID.sales}','sales@test.invalid'),('${ID.member}','member@test.invalid');
      insert into public.user_roles values ('${ID.admin}','admin'),('${ID.sales}','advisor'),('${ID.member}','member');
      insert into public.profiles values ('${ID.member}', 'Member Buyer', '+919900011122');
      insert into public.projects (id, name) values ('p1','Test Home One'),('p2','Test Home Two');
      grant execute on function public.claim_outbox(integer) to service_role;`);
    await db.exec(read('supabase/migrations/20261221035921_crm_sync.sql'));
    ok('the migration applies on top of the live definitions');

    // 1. A visitor's enquiry: one outbox entry with the context the CRM notes need
    await as(null);
    const ref = await lead({ intent: 'site_visit', project: 'p1', preferred_time: 'Saturday morning', message: 'Please arrange a visit.',
      details: { contact_channel: 'whatsapp', call_opt_in: true, consent_version: '2026-12-17-v2', unit: '3 BHK East',
        attribution: { utm_source: 'google', utm_campaign: 'north' } } });
    let [o] = await box();
    assert.equal(o.state, 'held'); assert.equal(o.enquiry_ref, ref); assert.equal(o.crm_lead_id, null);
    const c = o.payload.context;
    assert.equal(c.ref, ref); assert.equal(c.intent, 'site_visit'); assert.equal(c.project_name, 'Test Home One'); assert.equal(c.unit, '3 BHK East');
    assert.equal(c.preferred_time, 'Saturday morning'); assert.equal(c.call_opt_in, true); assert.equal(c.confidential, false);
    assert.equal(c.consent.version, '2026-12-17-v2'); assert.equal(c.consent.record, 'enquiry ' + ref); assert.ok(c.submitted_at);
    let built = map.buildLead(o);
    assert.equal(built.error, undefined);
    assert.equal(built.lead.property_interest, 'Test Home One · 3 BHK East');
    assert.match(built.lead.notes, new RegExp(`Website reference: ${ref}`)); assert.match(built.lead.notes, /Campaign: utm_source=google, utm_campaign=north/);
    ok('a visitor enquiry queues one entry with its reference, project, consent and campaign, and maps to a valid CRM request');

    // 2. No website-side customer duplicate check: a second, different enquiry from the same mobile is queued to send
    await as(null);
    await lead({ intent: 'site_visit', project: 'p1', message: 'Can we make it Sunday instead?', details: { contact_channel: 'whatsapp' } });
    const two = await box();
    assert.equal(two.length, 2); assert.ok(two.every(x => x.state === 'held' && x.duplicate_of === null));
    ok('a second enquiry from the same mobile is not marked duplicate: the CRM decides');

    // 3. Signed-in enquiries: the consent row is the record; a confidential brief carries no detail
    await db.exec('reset role');
    await db.exec(`insert into public.consents (user_id, purpose, granted, wording, wording_version) values ('${ID.member}', 'contact_phone', true, 'x', '2026-12-17-v2'),
                   ('${ID.member}', 'share_with_developer', true, 'y', '2026-12-17-v2')`);
    await db.exec(`insert into public.briefs (user_id, kind, payload, contact_channel) values ('${ID.member}', 'landowner', '{"site":"secret survey number"}', 'phone')`);
    o = (await box()).at(-1);
    assert.equal(o.payload.context.confidential, true); assert.equal(o.payload.context.message, undefined);
    assert.match(o.payload.context.consent.record, /^consent #\d+$/); assert.equal(o.payload.lead_name, 'Member Buyer');
    assert.ok(!JSON.stringify(o.payload).includes('secret survey number'));
    await db.exec(`insert into public.eois (user_id, project_id, eoi_type, contact_channel) values ('${ID.member}', 'p2', 'Online, non-paid', 'phone')`);
    o = (await box()).at(-1);
    assert.equal(o.payload.context.kind, 'eoi'); assert.equal(o.payload.context.project_name, 'Test Home Two');
    assert.match(o.payload.context.consent.record, /^consent #\d+ and consent #\d+$/);
    assert.equal(map.buildLead(o).error, undefined);
    await db.exec(`insert into public.eois (user_id, project_id, eoi_type, contact_channel) values ('${ID.member}', 'p2', 'Online', 'email')`);
    o = (await box()).at(-1);
    assert.equal(o.payload.context.consent, undefined); assert.deepEqual(map.buildLead(o).error, ['consent']);
    ok('signed-in briefs and EOIs carry their consent record; a confidential brief sends no detail; no consent means not sent');

    // 4. Only Super Admin reads the queue or changes it; the sending functions are for the service role only
    for (const who of [null, 'sales', 'member']) {
      await as(who);
      const seen = await q('select count(*)::int c from public.outbox').then(r => r[0].c, e => (/permission denied/.test(e.message) ? 0 : Promise.reject(e)));
      assert.equal(seen, 0, `${who || 'anon'} reads nothing`);
      await assert.rejects(q('select * from public.claim_outbox(10)'), /permission denied/);
      await assert.rejects(q(`select public.finish_outbox(1, 'delivered', null, 'x')`), /permission denied/);
    }
    await as('sales');
    await assert.rejects(q(`select public.retry_delivery(1)`), /only an admin/);
    await assert.rejects(q(`select public.reconcile_delivery(1, 'x', null)`), /only an admin/);
    await assert.rejects(q(`select public.set_crm_delivery('on')`), /only an admin/);
    await as(null);
    await assert.rejects(q(`select public.reconcile_delivery(1, 'x', null)`), /permission denied/);
    ok('anonymous visitors, Sales and members cannot read the queue, claim, finish, retry, reconcile or switch sending');

    // 5. Turning sending on releases what was held
    await as('admin');
    await q(`select public.set_crm_delivery('on')`);
    assert.ok((await box()).every(x => x.state === 'pending'));
    assert.equal((await q(`select count(*)::int c from public.audit_log where row_id = 'crm_delivery'`))[0].c, 1);
    ok('turning sending on moves held entries to Pending and is logged');

    // 6. A run: claim, then each outcome
    await as('service');
    const got = await q('select * from public.claim_outbox(3)');
    assert.equal(got.length, 3); assert.ok(got.every(x => x.state === 'sending' && x.attempts === 1 && x.last_attempt_at));
    const [a1, a2, a3] = got.map(x => x.id);
    await q(`select public.finish_outbox($1, 'delivered', null, '6f1c0b7e-1111-4222-8333-944445555666')`, [a1]);
    await q(`select public.finish_outbox($1, 'uncertain', 'No reply from the CRM within 10 seconds.')`, [a2]);
    await q(`select public.finish_outbox($1, 'retry', 'The CRM could not save the lead (500).')`, [a3]);
    await assert.rejects(q(`select public.finish_outbox($1, 'sent')`, [a3]), /unknown outcome/);
    let rows = await box(), by = id => rows.find(x => x.id === id);
    assert.equal(by(a1).state, 'delivered'); assert.equal(by(a1).crm_lead_id, '6f1c0b7e-1111-4222-8333-944445555666'); assert.ok(by(a1).delivered_at); assert.equal(by(a1).last_error, null);
    assert.equal(by(a2).state, 'uncertain');
    assert.equal(by(a3).state, 'pending'); assert.ok(new Date(by(a3).next_attempt_at) > new Date());
    // A second finish for an entry no longer Processing changes nothing
    await as('service');
    await q(`select public.finish_outbox($1, 'failed', 'late')`, [a1]);
    assert.equal((await box()).find(x => x.id === a1).state, 'delivered');
    ok('Processing → Synced with the CRM lead id; an unclear reply → Reconciliation required; a 500 → Pending later; a late finish changes nothing');

    // 7. Backoff: an entry waits, and after 6 tries it stops as Failed
    await db.exec('reset role');
    await db.exec(`update public.outbox set next_attempt_at = now() - interval '1 second', attempts = 5 where id = ${a3}`);
    await as('service');
    const [again] = await q('select * from public.claim_outbox(1)');
    assert.equal(again.id, a3); assert.equal(again.attempts, 6);
    await q(`select public.finish_outbox($1, 'retry', 'The CRM was unavailable (503).')`, [a3]);
    o = (await box()).find(x => x.id === a3);
    assert.equal(o.state, 'failed'); assert.match(o.last_error, /^Stopped after 6 tries\. The CRM was unavailable/);
    ok('confirmed failures are retried with a growing wait and stop as Failed after 6 tries');

    // 8. A run that stopped mid-way: the entry becomes Reconciliation required, never resent by itself
    await as('service');
    const [stuck] = await q('select * from public.claim_outbox(1)');
    await db.exec('reset role');
    await db.exec(`update public.outbox set last_attempt_at = now() - interval '11 minutes' where id = ${stuck.id}`);
    await as('service');
    await q('select * from public.claim_outbox(10)');
    o = (await box()).find(x => x.id === stuck.id);
    assert.equal(o.state, 'uncertain'); assert.match(o.last_error, /stopped before the CRM replied/);
    ok('an entry left in Processing for 10 minutes moves to Reconciliation required');

    // 9. Super Admin: send again, or mark as found in the CRM; both logged
    await as('admin');
    await q(`select public.retry_delivery($1)`, [a2]);
    assert.equal((await box()).find(x => x.id === a2).state, 'pending');
    await assert.rejects(q(`select public.retry_delivery($1)`, [a1]), /nothing to retry/);
    await as('admin');
    await q(`select public.reconcile_delivery($1, ' crm-lead-42 ', 'Found by phone')`, [stuck.id]);
    o = (await box()).find(x => x.id === stuck.id);
    assert.equal(o.state, 'delivered'); assert.equal(o.crm_lead_id, 'crm-lead-42'); assert.equal(o.reconciled_by, ID.admin);
    assert.match(o.last_error, /Found in the CRM by an admin\. Found by phone/);
    await as('admin');
    await assert.rejects(q(`select public.reconcile_delivery($1, null, null)`, [a1]), /nothing to reconcile/);
    await db.exec('reset role');
    const log = await q(`select action from public.audit_log where table_name = 'outbox' order by id`);
    assert.deepEqual(log.map(x => x.action), ['crm_retry', 'crm_reconcile']);
    ok('Super Admin can send an entry again or mark it found in the CRM (with its lead id); both go in the audit log');

    // 10. The admin sees the queue with the new columns
    await as('admin');
    const seen = await q('select enquiry_ref, crm_lead_id, last_attempt_at, reconciled_at from public.outbox');
    assert.ok(seen.length >= 5);
    ok('Super Admin reads the queue with references, CRM lead ids and attempt times');

    // 11. Rollback puts the BL-024 functions back
    await db.exec('reset role');
    await db.exec(read('supabase/rollback/20261221035921_crm_sync.sql'));
    const cols = await q(`select column_name from information_schema.columns where table_name = 'outbox' and column_name in ('crm_lead_id', 'enquiry_ref')`);
    assert.equal(cols.length, 0);
    assert.equal((await q(`select count(*)::int c from pg_proc where proname = 'reconcile_delivery'`))[0].c, 0);
    ok('the rollback applies and removes the BL-025 columns and functions');

    console.log(`\n${n} checks passed`);
  } catch (e) {
    console.error(e);
    process.exit(1);
  }
})();
