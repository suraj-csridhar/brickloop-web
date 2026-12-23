-- Sections 7 to 10 (23 Dec 2026): the compact enquiry form and people and cases. Run by tests/sections7-10-db.sh on a
-- local copy; never on Supabase. Each block raises an error on the first wrong result, and a notice "ok …" when it passes.
\set ON_ERROR_STOP 1
set client_min_messages = notice;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000000001', 'admin@test.invalid'),
  ('00000000-0000-4000-8000-000000000002', 'content@test.invalid'),
  ('00000000-0000-4000-8000-000000000003', 'sales-advisor@test.invalid'),
  ('00000000-0000-4000-8000-000000000004', 'member@test.invalid');
insert into public.user_roles values ('00000000-0000-4000-8000-000000000001', 'admin'), ('00000000-0000-4000-8000-000000000002', 'listings_editor'),
  ('00000000-0000-4000-8000-000000000003', 'advisor'), ('00000000-0000-4000-8000-000000000004', 'member');
insert into public.profiles values ('00000000-0000-4000-8000-000000000004', 'Member Owner', '+919900011122');
insert into public.projects (id, name) values ('p1', 'Test Home One') on conflict do nothing;
create function public.t_c(nm text, ph text, intent text, d jsonb default '{}'::jsonb, msg text default null, proj text default null)
returns text language sql as $$
  select public.submit_lead(nm, ph, intent, true, 'I agree that Brickloop may contact me by WhatsApp about this request.', proj, null, msg, d, '#/contact') $$;
grant execute on function public.t_c(text, text, text, jsonb, text, text) to anon, authenticated;
create table public.t_refs (k text primary key, r text);
grant insert, select on public.t_refs to anon, authenticated;

/* ---------- Section 8: the compact form ---------- */
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$
begin
  insert into public.t_refs values ('mobile', public.t_c('', '98450 40001', 'shortlist', '{"contact_channel":"whatsapp","call_opt_in":false,"help":"find","developer_share":false}'));
  insert into public.t_refs values ('email', public.t_c('Asha', '', 'second_opinion', '{"email":"Asha@Example.com","contact_channel":"whatsapp","help":"compare","developer_share":true}'));
  insert into public.t_refs values ('cb_wa', public.t_c('Ravi', '98450 40002', 'callback', '{"contact_channel":"whatsapp","call_opt_in":false}'));
  insert into public.t_refs values ('cb_ph', public.t_c('Ravi P', '98450 40003', 'callback', '{"contact_channel":"phone","call_opt_in":true}'));
  insert into public.t_refs values ('cb_old', public.t_c('Old Page', '98450 40004', 'callback', '{}'));
  insert into public.t_refs values ('visit', public.t_c('No Share', '98450 40005', 'site_visit', '{"contact_channel":"whatsapp"}', null, 'p1'));
  insert into public.t_refs values ('land', public.t_c('', '98450 40011', 'land_acquisition', '{"role":"landowner","contact_channel":"whatsapp"}'));
  insert into public.t_refs values ('retail', public.t_c('', '98450 40012', 'retail_leasing', '{"role":"occupier","area_sqft":"1200","contact_channel":"whatsapp","budget":"x","help":"find"}'));
end $$;
reset role;
do $$
declare b public.briefs;
begin
  select * into b from public.briefs where ref = (select r from public.t_refs where k = 'mobile');
  if b.contact_name <> 'Name not given' or b.contact_channel <> 'whatsapp' or (b.payload ->> 'call_opt_in')::boolean
     or b.payload ->> 'help' <> 'find' or (b.payload ->> 'developer_share')::boolean or b.payload ->> 'name_given' <> 'false' then
    raise exception 'mobile-only, no name: %', row_to_json(b); end if;
  select * into b from public.briefs where ref = (select r from public.t_refs where k = 'email');
  if b.contact_channel <> 'email' or b.contact_phone is not null or b.payload ->> 'email' <> 'asha@example.com' or b.payload ->> 'help' <> 'compare'
     or not (b.payload ->> 'developer_share')::boolean or b.payload ? 'name_given' then raise exception 'email-only: %', row_to_json(b); end if;
  select * into b from public.briefs where ref = (select r from public.t_refs where k = 'cb_wa');
  if b.contact_channel <> 'whatsapp' or (b.payload ->> 'call_opt_in')::boolean then raise exception 'callback channel: %', row_to_json(b); end if;
  select * into b from public.briefs where ref = (select r from public.t_refs where k = 'cb_ph');
  if b.contact_channel <> 'phone' or not (b.payload ->> 'call_opt_in')::boolean then raise exception 'callback phone: %', row_to_json(b); end if;
  if (select contact_channel from public.briefs where ref = (select r from public.t_refs where k = 'cb_old')) <> 'phone' then raise exception 'older call back page'; end if;
  if (select (payload ->> 'developer_share')::boolean from public.briefs where ref = (select r from public.t_refs where k = 'visit')) then raise exception 'developer sharing implied'; end if;
  raise notice 'ok guest requests: no name, mobile only, email only, channel as picked, calls only when chosen, developer sharing only when ticked';
  select * into b from public.briefs where ref = (select r from public.t_refs where k = 'land');
  if b.payload ->> 'role' <> 'landowner' or b.payload ? 'location' or b.payload ? 'extent' or b.payload ? 'developer_share' then
    raise exception 'land role only: %', b.payload; end if;
  select * into b from public.briefs where ref = (select r from public.t_refs where k = 'retail');
  if b.payload ->> 'area_sqft' <> '1200' or b.payload ? 'budget' or b.payload ? 'help' then raise exception 'retail: %', b.payload; end if;
  raise notice 'ok Land and Retail save with only the role; Homes answers sent with them are dropped';
end $$;
set role anon;
select set_config('request.jwt.claim.sub', '', false);

do $$
declare r text;
begin
  begin perform public.t_c('', '', 'shortlist', '{}'); raise exception 'no contact accepted';
  exception when others then if sqlerrm <> 'contact is needed' then raise; end if; end;
  begin perform public.submit_lead('', '98450 40006', 'shortlist', false, 'x'); raise exception 'no consent accepted';
  exception when others then if sqlerrm <> 'consent is needed' then raise; end if; end;
  begin perform public.t_c('', '12345', 'shortlist', '{}'); raise exception 'bad mobile accepted';
  exception when others then if sqlerrm <> 'phone check failed' then raise; end if; end;
  begin perform public.t_c(repeat('x', 121), '98450 40007', 'shortlist', '{}'); raise exception 'long name accepted';
  exception when others then if sqlerrm <> 'name is too long' then raise; end if; end;
  raise notice 'ok refused: no contact, consent refused, a bad mobile, a name over 120 characters';
end $$;

/* Land and Retail: other answers are checked when given */
do $$
begin
  begin perform public.t_c('', '98450 40013', 'land_acquisition', '{"contact_channel":"whatsapp"}'); raise exception 'no role accepted';
  exception when others then if sqlerrm <> 'role is needed' then raise; end if; end;
  begin perform public.t_c('', '98450 40014', 'land_acquisition', '{"role":"developer","extent":"abc"}'); raise exception 'bad extent accepted';
  exception when others then if sqlerrm <> 'extent check failed' then raise; end if; end;
  begin perform public.t_c('', '98450 40015', 'land_acquisition', '{"role":"developer","extent":"3"}'); raise exception 'extent without unit accepted';
  exception when others then if sqlerrm <> 'extent unit is needed' then raise; end if; end;
  begin perform public.t_c('', '98450 40016', 'retail_leasing', '{"role":"owner","lease_type":"Forever"}'); raise exception 'bad lease accepted';
  exception when others then if sqlerrm <> 'lease type is needed' then raise; end if; end;
  raise notice 'ok refused: no role, a bad extent, an extent without its unit, an unknown lease type';
end $$;

/* Duplicate taps: the same request again gives the same reference */
do $$
declare a text; b text;
begin
  a := public.t_c('', '98450 40021', 'second_opinion', '{"contact_channel":"whatsapp","help":"review"}', 'YES Test (self-reported) · Khata: No');
  b := public.t_c('', '98450 40021', 'second_opinion', '{"contact_channel":"whatsapp","help":"review"}', 'YES Test (self-reported) · Khata: No');
  if a <> b then raise exception 'a repeated tap made a second enquiry'; end if;
  raise notice 'ok a repeated tap returns the first reference and saves nothing new';
end $$;
reset role;

/* Signed in: only the consent box; account details fill the rest */
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000004', false);
do $$
begin
  insert into public.t_refs values ('member', public.t_c('', '', 'second_opinion', '{"contact_channel":"whatsapp","help":"review"}'));
end $$;
reset role;
do $$
declare b public.briefs;
begin
  if (select count(*) from public.briefs where contact_phone = '+919845040021') <> 1 then raise exception 'a repeated tap saved two rows'; end if;
  select * into b from public.briefs where ref = (select r from public.t_refs where k = 'member');
  if b.contact_name <> 'Member Owner' or b.contact_phone <> '+919900011122' or b.payload ->> 'email' <> 'member@test.invalid' or b.payload ? 'name_given' then
    raise exception 'signed in: %', row_to_json(b); end if;
  raise notice 'ok a signed-in visitor sends with the consent box only; name, mobile and email come from the account';
end $$;

/* The CRM queue entries carry help, developer sharing and a missing name; failed deliveries stay queued for retry */
do $$
declare o public.outbox;
begin
  select * into o from public.outbox where payload -> 'context' ->> 'help' = 'compare' limit 1;
  if o.id is null or (o.payload -> 'context' ->> 'developer_share') <> 'true' then raise exception 'queue: help/developer_share missing'; end if;
  if not exists (select 1 from public.outbox where payload -> 'context' ->> 'name_given' = 'false' and payload ->> 'lead_name' = 'Name not given') then
    raise exception 'queue: missing name not marked'; end if;
  if exists (select 1 from public.outbox where state <> 'held') then raise exception 'something left the held queue'; end if;
  update public.outbox set state = 'failed', last_error = 'test: CRM said no' where id = o.id;
  if (select state from public.outbox where id = o.id) <> 'failed' or not exists (select 1 from public.briefs b where b.id = o.source_id) then
    raise exception 'a failed delivery lost the enquiry'; end if;
  raise notice 'ok CRM queue entries carry help, developer sharing and a missing name; a failed delivery keeps the enquiry and its queue row';
end $$;

/* ---------- Section 9: people and cases ---------- */
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', false); -- Content Manager
do $$
declare pid uuid; cid uuid;
begin
  insert into public.editorial_entries (kind, slug, title, subtitle, body) values ('team_profile', 'test-person', 'Test Person', 'Advisor', 'A draft profile for the tests, long enough.')
    returning id into pid;
  insert into public.editorial_entries (kind, slug, title, body) values ('decision_case', 'test-case', 'Why we suggested waiting', 'A draft case for the tests, long enough to pass.')
    returning id into cid;
  begin update public.editorial_entries set state = 'published' where id = pid; raise exception 'a Content Manager published';
  exception when others then if sqlerrm <> 'Only a Super Admin can publish' then raise; end if; end;
  begin insert into public.editorial_entries (kind, slug, title, body, state) values ('team_profile', 'x-y', 'X Y', 'Published straight away, not allowed.', 'published');
    raise exception 'inserted as published';
  exception when others then if sqlerrm <> 'Save a draft first' then raise; end if; end;
  begin update public.editorial_entries set link_url = 'https://example.com/me' where id = pid; raise exception 'a non-LinkedIn link';
  exception when check_violation then null; end;
  raise notice 'ok a Content Manager drafts profiles and cases but cannot publish; links go to LinkedIn profiles only';
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000003', false); -- an advisor (Sales-type role)
do $$
begin
  if exists (select 1 from public.editorial_entries) then raise exception 'an advisor can read drafts'; end if;
  begin insert into public.editorial_entries (kind, slug, title, body) values ('team_profile', 'adv', 'Adv Isor', 'An advisor should not be able to add this.');
    raise exception 'an advisor added an entry';
  exception when others then if sqlerrm not like 'Only a Content Manager%' and sqlerrm not like '%row-level security%' then raise; end if; end;
  raise notice 'ok other roles cannot read drafts or add entries';
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', false); -- Super Admin
do $$
declare pid uuid := (select id from public.editorial_entries where slug = 'test-person');
        cid uuid := (select id from public.editorial_entries where slug = 'test-case');
begin
  begin update public.editorial_entries set state = 'published' where id = pid; raise exception 'published without approval';
  exception when check_violation then null; end;
  update public.editorial_entries set subject_approved_on = '2026-12-20' where id = pid;
  if (select review_due from public.editorial_entries where id = pid) <> '2027-12-20' then raise exception 'review date not set a year on'; end if;
  begin update public.editorial_entries set image_path = 'editorial/00000000-0000-4000-8000-0000000000aa.webp', image_kind = 'photo', state = 'published' where id = pid;
    raise exception 'published a photo without image permission';
  exception when check_violation then null; end;
  update public.editorial_entries set state = 'published' where id = pid;
  begin update public.editorial_entries set body = 'Changed while published, which is not allowed.' where id = pid; raise exception 'edited published wording';
  exception when others then if sqlerrm <> 'Unpublish before changing published wording' then raise; end if; end;
  -- A case needs the buyer's approval, the dated source note and the channel disclosure
  update public.editorial_entries set subject_approved_on = '2026-12-21' where id = cid;
  begin update public.editorial_entries set state = 'published' where id = cid; raise exception 'case published without its source note';
  exception when check_violation then null; end;
  update public.editorial_entries set source_note = 'Developer project page, read on the date shown.', source_checked_on = '2026-12-22',
    disclosure = 'Brickloop is a channel partner of the developer.' where id = cid;
  update public.editorial_entries set state = 'published' where id = cid;
  raise notice 'ok a Super Admin publishes only after approval; a photo needs its own permission; a case needs its source note and disclosure; published wording is locked';
end $$;
reset role;

set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$
begin
  if (select count(*) from public.editorial_entries) <> 2 then raise exception 'visitors do not see the two published entries'; end if;
  begin perform subject_approved_on from public.editorial_entries limit 1; raise exception 'visitors can read approval dates';
  exception when insufficient_privilege then null; end;
  raise notice 'ok visitors see published entries only, without the staff fields';
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', false);
do $$
begin
  update public.editorial_entries set state = 'draft' where slug = 'test-case';
  delete from public.editorial_entries where slug = 'test-case';
  begin delete from public.editorial_entries where slug = 'test-person'; if found then raise exception 'deleted a published entry'; end if; end;
  raise notice 'ok a Super Admin unpublishes and deletes drafts; a published entry cannot be deleted';
end $$;
reset role;
set role anon;
do $$ begin
  if (select count(*) from public.editorial_entries) <> 1 then raise exception 'an unpublished case is still public'; end if;
  raise notice 'ok an unpublished case disappears from public reads';
end $$;
reset role;
