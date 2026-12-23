-- QA fixes (23 Dec 2026): database checks. Run by tests/qa-fixes-db.sh on a local copy; never on Supabase.
-- Each block raises an error on the first wrong result, and a notice "ok …" when it passes.
\set ON_ERROR_STOP 1
set client_min_messages = notice;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000000001', 'admin@test.invalid'),
  ('00000000-0000-4000-8000-000000000002', 'sales@test.invalid'),
  ('00000000-0000-4000-8000-000000000004', 'Member@Test.Invalid'),
  ('00000000-0000-4000-8000-000000000005', 'noprofile@test.invalid');
insert into public.user_roles values ('00000000-0000-4000-8000-000000000001', 'admin'),
  ('00000000-0000-4000-8000-000000000002', 'advisor'), ('00000000-0000-4000-8000-000000000004', 'member'),
  ('00000000-0000-4000-8000-000000000005', 'member');
insert into public.profiles values ('00000000-0000-4000-8000-000000000004', 'Member Buyer', '+919900011122'),
  ('00000000-0000-4000-8000-000000000005', null, null);
create function public.t_lead(nm text, ph text, intent text default 'callback', d jsonb default '{}'::jsonb, proj text default null)
returns text language sql as $$
  select public.submit_lead(nm, ph, intent, true, 'I agree that Brickloop may contact me about this request by WhatsApp, phone or email.',
                            proj, null, null, d, '#test') $$;
grant execute on function public.t_lead(text, text, text, jsonb, text) to anon, authenticated;
create table public.t_refs (k text primary key, ref text);
grant select, insert on public.t_refs to anon, authenticated;

/* ---------- BL-QA-002: guests give a mobile, an email, or both ---------- */
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$
declare r1 text; r2 text; r3 text;
begin
  r1 := public.t_lead('Mobile Only', '98450 11111');
  r2 := public.t_lead('Email Only', '', 'price', '{"email":" Email.Only@Example.com "}');
  r3 := public.t_lead('Both Ways', '+91 98450 22222', 'site_visit', '{"email":"both@example.com","contact_channel":"whatsapp"}');
  if r1 is null or r2 is null or r3 is null then raise exception 'a reference is missing'; end if;
  insert into public.t_refs values ('mobile', r1), ('email', r2), ('both', r3);
  raise notice 'ok mobile-only, email-only and combined guest enquiries each get a reference';
end $$;
do $$
begin
  begin perform public.t_lead('No Contact', '', 'callback', '{}'); raise exception 'no contact was accepted';
  exception when others then if sqlerrm <> 'contact is needed' then raise; end if; end;
  begin perform public.t_lead('No Contact', '   ', 'shortlist', '{"email":"   "}'); raise exception 'blank contact was accepted';
  exception when others then if sqlerrm <> 'contact is needed' then raise; end if; end;
  begin perform public.t_lead('Bad Email', '', 'callback', '{"email":"not-an-email"}'); raise exception 'bad email was accepted';
  exception when others then if sqlerrm <> 'email check failed' then raise; end if; end;
  begin perform public.t_lead('Bad Phone', '12345', 'callback', '{"email":"ok@example.com"}'); raise exception 'bad phone was accepted';
  exception when others then if sqlerrm <> 'phone check failed' then raise; end if; end;
  raise notice 'ok an enquiry with neither a mobile nor an email is refused; a wrong mobile or email is still refused';
end $$;
reset role;
do $$
declare b record; o record;
begin
  select * into b from public.briefs where contact_name = 'Email Only';
  if b.contact_phone is not null or b.payload ->> 'email' <> 'email.only@example.com' or b.contact_channel <> 'email'
     or (b.payload ->> 'call_opt_in')::boolean then raise exception 'email-only brief stored wrongly: %', row_to_json(b); end if;
  select * into b from public.briefs where contact_name = 'Both Ways';
  if b.contact_phone <> '+919845022222' or b.payload ->> 'email' <> 'both@example.com' or b.contact_channel <> 'whatsapp' then
    raise exception 'combined brief stored wrongly'; end if;
  select * into b from public.briefs where contact_name = 'Mobile Only';
  if b.contact_phone <> '+919845011111' or b.payload ? 'email' or b.contact_channel <> 'phone' then raise exception 'mobile-only brief stored wrongly'; end if;
  -- The CRM queue gets each of them, with whatever contact the visitor gave
  select * into o from public.outbox where enquiry_ref = (select ref from public.briefs where contact_name = 'Email Only');
  if o.payload ->> 'phone' <> '' or o.payload ->> 'email' <> 'email.only@example.com' then raise exception 'email-only queue entry wrong: %', o.payload; end if;
  if (select count(*) from public.outbox) <> 3 then raise exception 'expected 3 queue entries'; end if;
  raise notice 'ok each enquiry is saved with the contact given (email-only replies by email, no calls) and queued for the CRM';
end $$;

-- A guest brief with no mobile and no email cannot be written directly either
do $$
begin
  begin
    insert into public.briefs (kind, payload, contact_channel, source, contact_name, consent_wording, consent_version)
    values ('general_enquiry', '{"intent":"callback","message":"x"}', 'phone', 'website: callback', 'Nobody Here', 'I agree to be contacted.', 'v1');
    raise exception 'a guest brief with no contact was stored';
  exception when check_violation then null; end;
  raise notice 'ok the briefs table itself refuses a guest enquiry with no way to reach them';
end $$;

/* ---------- Repeated submissions: no second lead ---------- */
set role anon;
do $$
declare a text; b text; c text;
begin
  a := public.t_lead('Email Only', '', 'price', '{"email":"email.only@example.com"}');
  if a <> (select ref from public.t_refs where k = 'email') then raise exception 'repeat email-only tap made a new brief'; end if;
  b := public.t_lead('Mobile Only', '9845011111');
  if b <> (select ref from public.t_refs where k = 'mobile') then raise exception 'repeat mobile tap made a new brief'; end if;
  c := public.t_lead('Email Only', '', 'second_opinion', '{"email":"email.only@example.com"}');
  if c = a then raise exception 'a different request was treated as a repeat'; end if;
  raise notice 'ok the same request sent again (by mobile or by email) returns the first reference and saves nothing new';
end $$;
reset role;
do $$ begin
  if (select count(*) from public.briefs) <> 4 or (select count(*) from public.outbox) <> 4 then raise exception 'repeat taps added rows'; end if;
end $$;
set role anon;
do $$
begin
  perform public.t_lead('Email Only', '', 'site_visit', '{"email":"email.only@example.com"}');
  begin perform public.t_lead('Email Only', '', 'callback', '{"email":"email.only@example.com"}'); raise exception 'rate limit missed';
  exception when others then if sqlerrm <> 'too many requests' then raise; end if; end;
  raise notice 'ok the limit of 3 requests in 10 minutes also applies to an email address';
end $$;
reset role;

/* ---------- Signed-in visitors are not asked again for what the account holds ---------- */
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000004', false);
do $$
declare r text; b record;
begin
  r := public.t_lead('', '', 'site_visit', '{"contact_channel":"whatsapp"}', null);
  select contact_name, contact_phone, payload ->> 'email' em, contact_channel, user_id into b from public.briefs where ref = r;
  if b.contact_name <> 'Member Buyer' or b.contact_phone <> '+919900011122' or b.em <> 'member@test.invalid'
     or b.contact_channel <> 'whatsapp' or b.user_id <> '00000000-0000-4000-8000-000000000004' then
    raise exception 'signed-in fill wrong: %', row_to_json(b); end if;
  r := public.t_lead('Member Buyer', '98450 33333', 'callback');
  select contact_phone into b from public.briefs where ref = r;
  if b.contact_phone <> '+919845033333' then raise exception 'a typed mobile should win over the account'; end if;
  raise notice 'ok a signed-in visitor can send with only the consent box: name, mobile and email come from the account';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000005', false);
do $$
declare r text; b record;
begin
  begin perform public.t_lead('', '', 'callback'); raise exception 'no name was accepted';
  exception when others then if sqlerrm <> 'name is needed' then raise; end if; end;
  r := public.t_lead('New Person', '', 'callback');
  select contact_phone, payload ->> 'email' em, contact_channel into b from public.briefs where ref = r;
  if b.contact_phone is not null or b.em <> 'noprofile@test.invalid' or b.contact_channel <> 'email' then raise exception 'account email fill wrong'; end if;
  raise notice 'ok an account with no name on file is asked for a name; its sign-in email is used when no mobile is given';
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);

/* ---------- BL-QA-001 / 003: the sync run note ---------- */
set role service_role;
select public.note_crm_sync_run(false, '{}');
reset role;
do $$
declare v jsonb := (select value from public.settings where key = 'crm_sync_last_run');
begin
  if (v ->> 'configured')::boolean or v ->> 'at' is null then raise exception 'run note wrong: %', v; end if;
end $$;
set role service_role;
select public.note_crm_sync_run(true, '{"delivered":2,"retry":1}');
reset role;
do $$
declare v jsonb := (select value from public.settings where key = 'crm_sync_last_run');
begin
  if not (v ->> 'configured')::boolean or (v -> 'counts' ->> 'delivered')::int <> 2 then raise exception 'run note wrong: %', v; end if;
  raise notice 'ok each sync run notes when it ran, whether the CRM login is set and what it sent';
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', false);
do $$ begin
  begin perform public.note_crm_sync_run(true, '{}'); raise exception 'Sales could write the run note';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if (select value ->> 'configured' from public.settings where key = 'crm_sync_last_run') <> 'true' then raise exception 'run note was overwritten'; end if;
  raise notice 'ok only the sync itself writes the run note';
end $$;

/* ---------- Controlled failure and recovery, end to end on the queue ---------- */
update public.settings set value = '"on"' where key = 'crm_delivery';
update public.outbox set state = 'pending', next_attempt_at = now() - interval '1 second';
set role service_role;
do $$
declare got bigint[];
begin
  select array_agg(id order by id) into got from public.claim_outbox(50);
  if array_length(got, 1) < 4 then raise exception 'claim got %', got; end if;
  -- 1st: CRM down (503), tried again later. 2nd: timeout, reconciliation. The rest delivered.
  perform public.finish_outbox(got[1], 'retry', 'The CRM was unavailable (503). It will be tried again.');
  perform public.finish_outbox(got[2], 'uncertain', 'No reply from the CRM within 10 seconds.');
  for i in 3 .. array_length(got, 1) loop perform public.finish_outbox(got[i], 'delivered', null, 'crm-' || got[i]); end loop;
end $$;
reset role;
update public.outbox set next_attempt_at = now() - interval '1 second' where state = 'pending';
set role service_role;
do $$
declare again record;
begin
  select * into again from public.claim_outbox(10);
  if again.id is null or again.attempts <> 2 then raise exception 'the 503 entry was not retried'; end if;
  perform public.finish_outbox(again.id, 'delivered', null, 'crm-recovered');
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', false);
do $$
declare u bigint := (select id from public.outbox where state = 'uncertain');
begin
  perform public.reconcile_delivery(u, 'crm-found-by-admin', 'Checked in CRM');
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  if exists (select 1 from public.outbox where state <> 'delivered' or crm_lead_id is null) then
    raise exception 'not every entry ended Synced with a CRM id: %', (select json_agg(row_to_json(o)) from (select id, state, crm_lead_id from public.outbox) o);
  end if;
  if not exists (select 1 from public.outbox where crm_lead_id = 'crm-recovered') then raise exception 'recovered id missing'; end if;
  raise notice 'ok after a CRM outage (503) and a timeout, every enquiry ends Synced with a CRM lead id: one by the automatic retry, one by Found in CRM';
end $$;

/* ---------- BL-QA-006: builder master ---------- */
do $$ begin
  insert into public.projects (id, name, developer) values ('t1', 'Test One', 'Prestige  Group'), ('t2', 'Test Two', 'prestige group'), ('t3', 'Test Three', null);
  if (select count(distinct builder_id) from public.projects where id in ('t1', 't2')) <> 1 then raise exception 'two spellings made two builders'; end if;
  if (select string_agg(distinct developer, '|') from public.projects where id in ('t1', 't2')) <> 'Prestige Group' then raise exception 'names not made consistent'; end if;
  if (select builder_id from public.projects where id = 't3') is not null then raise exception 'blank developer linked'; end if;
  raise notice 'ok a developer typed two ways is one builder, and both listings show the same name';
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', false);
do $$
declare b uuid;
begin
  insert into public.builders (name) values ('  Sobha   Limited ') returning id into b;
  if (select name from public.builders where id = b) <> 'Sobha Limited' then raise exception 'name not tidied'; end if;
  begin insert into public.builders (name) values ('SOBHA limited'); raise exception 'duplicate builder allowed';
  exception when unique_violation then null; end;
  update public.projects set builder_id = b where id = 't3';
  if (select developer from public.projects where id = 't3') <> 'Sobha Limited' then raise exception 'picking a builder did not set the developer'; end if;
  update public.builders set name = 'Renamed by Sales' where id = b;
  if found then raise exception 'Sales renamed a builder'; end if;
  raise notice 'ok Sales and Content Manager add builders and pick them on a listing; duplicates are refused; they cannot rename';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000004', false);
do $$ begin
  if (select count(*) from public.builders) <> 0 then raise exception 'a member can read builders'; end if;
  begin insert into public.builders (name) values ('Member Builder'); raise exception 'member added a builder';
  exception when insufficient_privilege then null; end;
  raise notice 'ok members neither see nor add builders';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', false);
do $$
declare b uuid := (select builder_id from public.projects where id = 't1');
begin
  update public.builders set name = 'Prestige Estates' where id = b;
  if (select count(*) from public.projects where builder_id = b and developer = 'Prestige Estates') <> 2 then raise exception 'rename not carried to listings'; end if;
  raise notice 'ok a Super Admin renames a builder and every listing that uses it follows';
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$
begin
  -- A text-only save (an older console page) still lands on the matching builder
  update public.projects set developer = 'sobha limited' where id = 't1';
  if (select developer from public.projects where id = 't1') <> 'Sobha Limited'
     or (select builder_id from public.projects where id = 't1') <> (select id from public.builders where name = 'Sobha Limited') then
    raise exception 'text save not matched'; end if;
  begin delete from public.builders where name = 'Sobha Limited'; raise exception 'a builder in use was deleted';
  exception when foreign_key_violation then null; end;
  if not exists (select 1 from public.audit_log where table_name = 'builders' and action = 'update') then raise exception 'rename not audited'; end if;
  raise notice 'ok a text-only save is matched to its builder; a builder in use cannot be deleted; builder changes are in the audit log';
end $$;
drop function public.t_lead(text, text, text, jsonb, text);
drop table public.t_refs;
