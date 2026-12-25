-- BL-027: the CRM queue fixes, on a local copy only (run by tests/crm-activation-db.sh); never on Supabase.
-- Each block raises an error on the first wrong result, and a notice "ok …" when it passes.
\set ON_ERROR_STOP 1
set client_min_messages = notice;

insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000001', 'admin@test.invalid'),
  ('00000000-0000-4000-8000-000000000004', 'member@test.invalid') on conflict do nothing;
insert into public.user_roles values ('00000000-0000-4000-8000-000000000001', 'admin'), ('00000000-0000-4000-8000-000000000004', 'member') on conflict do nothing;
insert into public.profiles values ('00000000-0000-4000-8000-000000000004', 'Member Owner', '+919900011122') on conflict (id) do nothing;
insert into public.projects (id, name) values ('p1', 'Test Home One') on conflict do nothing;
create function public.t_lead(nm text, ph text, d jsonb, intent text default 'callback')
returns text language sql as $$
  select public.submit_lead(nm, ph, intent, true, 'I agree that Brickloop may contact me about this request on WhatsApp or by phone.',
                            null, null, null, d, '#top') $$;
grant execute on function public.t_lead(text, text, jsonb, text) to anon, authenticated;

/* ---------- Held: enquiries wait, nothing can be claimed, Send now is refused ---------- */
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$
declare r1 text; r2 text; r3 text;
begin
  r1 := public.t_lead('QA TEST Email Only', '', '{"email":"qa.email@example.com","consent_version":"2026-12-23-v3"}');
  r2 := public.t_lead('QA TEST Mobile Only', '98450 70001', '{"contact_channel":"whatsapp","call_opt_in":true,"consent_version":"2026-12-23-v3"}');
  r3 := public.t_lead('QA TEST Both', '98450 70002', '{"email":"qa.both@example.com","contact_channel":"phone","consent_version":"2026-12-23-v3"}');
  -- the same request again, straight after: same reference, nothing new
  if public.t_lead('QA TEST Mobile Only', '98450 70001', '{"contact_channel":"whatsapp","call_opt_in":true,"consent_version":"2026-12-23-v3"}') <> r2 then
    raise exception 'a repeated submit made a second enquiry'; end if;
  raise notice 'ok guests send with email only, mobile only and both; an identical resubmit returns the same reference';
end $$;
reset role;
do $$
begin
  if (select count(*) from public.outbox) <> 3 then raise exception 'expected 3 queue entries, got %', (select count(*) from public.outbox); end if;
  if exists (select 1 from public.outbox where state <> 'held') then raise exception 'an entry is not held while sending is held'; end if;
  if (select count(*) from public.outbox o join public.briefs b on b.id = o.source_id and b.ref = o.enquiry_ref) <> 3 then
    raise exception 'every entry carries its enquiry reference'; end if;
  if (select payload ->> 'phone' from public.outbox where enquiry_ref = (select ref from public.briefs where contact_name = 'QA TEST Mobile Only')) <> '+919845070001' then
    raise exception 'mobile not stored with its country code'; end if;
  if (select payload ->> 'phone' from public.outbox where enquiry_ref = (select ref from public.briefs where contact_name = 'QA TEST Email Only')) <> '' then
    raise exception 'an email-only enquiry got a mobile'; end if;
  raise notice 'ok each enquiry has exactly one Held queue entry with its reference; the mobile is +country code';
end $$;

-- An entry made Pending by hand (as an older console could): still not claimed while held
update public.outbox set state = 'pending', next_attempt_at = now() - interval '1 minute' where id = (select min(id) from public.outbox);
set role service_role;
do $$
begin
  if exists (select 1 from public.claim_outbox(10)) then raise exception 'claimed while sending is held'; end if;
  raise notice 'ok nothing is claimed while sending is held, even a Pending entry';
end $$;
reset role;
update public.outbox set state = 'held' where state = 'pending';

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', false);
do $$
begin
  begin perform public.retry_delivery((select min(id) from public.outbox)); raise exception 'retry ran while held';
  exception when others then if sqlerrm not like 'Sending to the CRM is held%' then raise; end if; end;
  raise notice 'ok Send now is refused while sending is held, with a message that says what to do';
end $$;

/* ---------- On: claim, release, and holding again ---------- */
select public.set_crm_delivery('on');
reset role;
set role service_role;
do $$
declare a bigint[]; b bigint[];
begin
  select array_agg(id order by id) into a from public.claim_outbox(2);
  if cardinality(a) <> 2 then raise exception 'claimed % entries, expected 2', cardinality(a); end if;
  select array_agg(id order by id) into b from public.claim_outbox(10);
  if cardinality(b) <> 1 or b[1] = any (a) then raise exception 'a second claim took an entry already claimed'; end if;
  if exists (select 1 from public.claim_outbox(10)) then raise exception 'a third claim found work'; end if;
  -- a run that stops before sending hands entries back
  perform public.finish_outbox(a[1], 'release');
  perform public.finish_outbox(a[2], 'delivered', null, 'crm-lead-1');
  perform public.finish_outbox(b[1], 'uncertain', 'No reply from the CRM within 10 seconds.');
  -- release never touches an entry that is not Processing
  perform public.finish_outbox(a[2], 'release');
  begin perform public.finish_outbox(a[1], 'bogus'); raise exception 'unknown outcome accepted';
  exception when others then if sqlerrm <> 'unknown outcome' then raise; end if; end;
  perform set_config('t.released', a[1]::text, false);
  perform set_config('t.delivered', a[2]::text, false);
end $$;
reset role;
do $$
declare rel bigint := current_setting('t.released')::bigint; del bigint := current_setting('t.delivered')::bigint;
begin
  if (select state from public.outbox where id = rel) <> 'pending' or (select attempts from public.outbox where id = rel) <> 0 then
    raise exception 'release did not restore the entry'; end if;
  if (select state from public.outbox where id = del) <> 'delivered' or (select crm_lead_id from public.outbox where id = del) <> 'crm-lead-1' then
    raise exception 'release changed a delivered entry'; end if;
  if (select delivered_at from public.outbox where id = del) is null then raise exception 'no delivery time'; end if;
  raise notice 'ok when on, a claim never takes an entry twice; release puts an unsent entry back without counting a try; a delivered entry keeps its CRM id and time';
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', false);
select public.set_crm_delivery('held');
reset role;
do $$
begin
  if exists (select 1 from public.outbox where state = 'pending') then raise exception 'Pending entries stayed Pending after holding'; end if;
  if (select count(*) from public.outbox where state = 'held') <> 1 then raise exception 'the released entry should be Held'; end if;
  if (select state from public.outbox where crm_lead_id = 'crm-lead-1') <> 'delivered' then raise exception 'holding changed a delivered entry'; end if;
  if (select state::text from public.outbox where last_error like 'No reply%') <> 'uncertain' then raise exception 'holding changed a reconciliation entry'; end if;
  if (select count(*) from public.audit_log where table_name = 'settings' and row_id = 'crm_delivery') < 2 then raise exception 'delivery changes not audited'; end if;
  raise notice 'ok holding again moves Pending entries back to Held and leaves Synced and Reconciliation entries as they are; both changes are audited';
end $$;

/* ---------- Signed in: the account fills the gaps, a mobile typed with the enquiry wins ---------- */
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000004', false);
do $$
declare r1 text; r2 text;
begin
  r1 := public.t_lead('', '', '{"consent_version":"2026-12-23-v3"}');
  r2 := public.t_lead('', '98450 70009', '{"contact_channel":"whatsapp","consent_version":"2026-12-23-v3"}', 'price');
  raise notice 'ok a signed-in member sends with nothing typed, and with a different mobile typed';
end $$;
reset role;
do $$
declare o1 jsonb; o2 jsonb;
begin
  select payload into o1 from public.outbox where payload ->> 'brickloop_user' = '00000000-0000-4000-8000-000000000004' and payload ->> 'property_interest' = 'callback';
  select payload into o2 from public.outbox where payload ->> 'brickloop_user' = '00000000-0000-4000-8000-000000000004' and payload ->> 'property_interest' = 'price';
  if o1 ->> 'lead_name' <> 'Member Owner' or o1 ->> 'phone' <> '+919900011122' or o1 ->> 'email' <> 'member@test.invalid' then
    raise exception 'account details not used: %', o1; end if;
  if o2 ->> 'phone' <> '+919845070009' or o2 ->> 'lead_name' <> 'Member Owner' then raise exception 'the typed mobile did not win: %', o2; end if;
  raise notice 'ok signed in: the account name, mobile and email fill the gaps; a mobile typed with the enquiry is the one sent';
end $$;

/* ---------- Missing contact or consent never reaches the queue ---------- */
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$
declare n0 int;
begin
  begin perform public.t_lead('QA TEST Nobody', '', '{}'); raise exception 'no contact accepted';
  exception when others then if sqlerrm <> 'contact is needed' then raise; end if; end;
  begin perform public.submit_lead('QA TEST NoConsent', '98450 70003', 'callback', false, 'x', null, null, null, '{}', '#top'); raise exception 'no consent accepted';
  exception when others then if sqlerrm <> 'consent is needed' then raise; end if; end;
  begin perform public.t_lead('QA TEST BadPhone', '12345', '{}'); raise exception 'bad phone accepted';
  exception when others then if sqlerrm <> 'phone check failed' then raise; end if; end;
  begin perform public.t_lead('QA TEST BadEmail', '', '{"email":"not-an-email"}'); raise exception 'bad email accepted';
  exception when others then if sqlerrm <> 'email check failed' then raise; end if; end;
  raise notice 'ok no contact, no consent, a bad mobile or a bad email is refused with a message the form turns into advice';
end $$;
reset role;
