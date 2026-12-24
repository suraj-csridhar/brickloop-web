-- 24 Dec 2026 review, section 10: the question-first second opinion. Run by tests/second-opinion-db.sh on a local copy;
-- never on Supabase. Each block raises an error on the first wrong result, and a notice "ok …" when it passes.
\set ON_ERROR_STOP 1
set client_min_messages = notice;

insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000004', 'Member@Test.Invalid');
insert into public.user_roles values ('00000000-0000-4000-8000-000000000004', 'member');
insert into public.profiles values ('00000000-0000-4000-8000-000000000004', 'Member Owner', '+919900011122');
insert into public.projects (id, name) values ('p1', 'Test Home One'), ('p2', 'Test Home Two'), ('p3', 'Test Home Three') on conflict do nothing;
insert into public.projects (id, name, listing_state) values ('pdraft', 'Draft Home', 'draft') on conflict do nothing;
create function public.t_so(nm text, ph text, d jsonb, proj text default null)
returns text language sql as $$
  select public.submit_lead(nm, ph, 'second_opinion', true, 'I agree that Brickloop may reply to this second-opinion request on WhatsApp.',
                            proj, null, 'Second opinion request.', d, '#home/p1') $$;
grant execute on function public.t_so(text, text, jsonb, text) to anon, authenticated;

/* ---------- A guest: no name, a mobile, three homes (two listed, one outside) ---------- */
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$
declare r text; r2 text;
begin
  r := public.t_so('', '98450 40001', '{"concerns":["choose","price"],"homes":[{"project_id":"p1"},{"project_id":"p2"},{"name":"  Lakeside   Towers ","locality":"Hebbal"}],
    "followup_q":"quote_excludes","followup":" parking  and GST ","contact_channel":"whatsapp","call_opt_in":false,"consent_version":"2026-12-24-so",
    "consent_at":"2026-12-24T10:00:00Z","source":"compare","request_id":"6f1c3a52-1b7e-4a7e-9d61-0a6f4b1d2c3e","home":"Test Home One; Test Home Two; Lakeside Towers, Hebbal"}', 'p1');
  if r !~ '^BL-' then raise exception 'no reference for the guest'; end if;
  -- the same request again (a retry after a lost reply): same reference, nothing new, even with a new consent time
  r2 := public.t_so('', '98450 40001', '{"concerns":["choose","price"],"homes":[{"project_id":"p1"},{"project_id":"p2"},{"name":"Lakeside Towers","locality":"Hebbal"}],
    "followup_q":"quote_excludes","followup":"parking and GST","contact_channel":"whatsapp","consent_at":"2026-12-24T10:05:00Z","source":"compare",
    "request_id":"6f1c3a52-1b7e-4a7e-9d61-0a6f4b1d2c3e"}', 'p1');
  if r2 <> r then raise exception 'a retry made a second request (% then %)', r, r2; end if;
  raise notice 'ok a guest sends a second opinion with no name, three homes (two listed, one outside) and a follow-up; a retry returns the same reference';
end $$;
reset role;
do $$
declare b record;
begin
  if (select count(*) from public.briefs where payload ->> 'request_id' = '6f1c3a52-1b7e-4a7e-9d61-0a6f4b1d2c3e') <> 1 then raise exception 'duplicate saved'; end if;
  select * into b from public.briefs where payload ->> 'request_id' = '6f1c3a52-1b7e-4a7e-9d61-0a6f4b1d2c3e';
  if b.contact_name is not null or b.kind <> 'general_enquiry' or b.source <> 'website: second_opinion' or b.project_id <> 'p1'
     or b.payload -> 'concerns' <> '["price","choose"]'::jsonb
     or b.payload -> 'homes' <> '[{"project_id":"p1"},{"project_id":"p2"},{"name":"Lakeside Towers","locality":"Hebbal"}]'::jsonb
     or b.payload ->> 'followup_q' <> 'quote_excludes' or b.payload ->> 'followup' <> 'parking and GST'
     or b.payload ->> 'source' <> 'compare' or b.payload ->> 'consent_scope' <> 'reply to this request only'
     or (b.payload ->> 'consent_at')::timestamptz <> '2026-12-24T10:00:00Z'::timestamptz and abs(extract(epoch from (b.payload ->> 'consent_at')::timestamptz - now())) > 60
     or b.payload ->> 'call_opt_in' <> 'false' or b.contact_channel <> 'whatsapp' or b.contact_phone <> '+919845040001' then
    raise exception 'guest second opinion stored wrongly: %', row_to_json(b); end if;
  if exists (select 1 from public.consents) and exists (select 1 from public.consents c where c.purpose::text in ('share_with_developer', 'updates')) then
    raise exception 'a second opinion recorded a developer-sharing or marketing consent'; end if;
  if exists (select 1 from public.eois) then raise exception 'a second opinion made an EOI'; end if;
  raise notice 'ok the request keeps concerns (in a fixed order), homes, follow-up, entry point, consent time and scope; no EOI or other consent';
end $$;

/* ---------- Email only, not shortlisted, Something else; checks that must fail ---------- */
set role anon;
do $$
declare r text; bad text;
begin
  r := public.t_so('Asha', '', '{"concerns":["wait","other"],"concern_other":"Is resale easy here?","no_shortlist":true,"followup_q":"decide_by","followup":"Within a month",
    "contact_channel":"email","email":"Asha@Example.com","source":"hero","request_id":"0b6d7a3e-4c55-4f4b-8d2b-7c4b2a1e9f10"}');
  if r !~ '^BL-' then raise exception 'no reference for email only'; end if;
  foreach bad in array array[
    '{"concerns":[],"no_shortlist":true,"email":"x@example.com"}',
    '{"concerns":["nope"],"no_shortlist":true,"email":"x@example.com"}',
    '{"concerns":["other"],"no_shortlist":true,"email":"x@example.com"}',
    '{"concerns":["price"],"email":"x@example.com"}',
    '{"concerns":["price"],"no_shortlist":true,"homes":[{"project_id":"p1"}],"email":"x@example.com"}',
    '{"concerns":["price"],"homes":[{"project_id":"p1"},{"project_id":"p2"},{"project_id":"p3"},{"name":"Four","locality":"Hebbal"}],"email":"x@example.com"}',
    '{"concerns":["price"],"homes":[{"project_id":"pdraft"}],"email":"x@example.com"}',
    '{"concerns":["price"],"homes":[{"project_id":"nope"}],"email":"x@example.com"}',
    '{"concerns":["price"],"homes":[{"name":"Outside","locality":""}],"email":"x@example.com"}',
    '{"concerns":["price"],"no_shortlist":true,"followup":"x","followup_q":"bad","email":"x@example.com"}',
    '{"concerns":["price"],"no_shortlist":true}'] loop
    begin
      perform public.t_so('', '', bad::jsonb);
      raise exception 'accepted a bad request: %', bad;
    exception when others then
      if sqlerrm like 'accepted a bad request%' then raise; end if;
    end;
  end loop;
  raise notice 'ok email only and not shortlisted works; missing concerns, unknown concerns, an empty Something else, no home, a home with no shortlist, four homes, a draft or unknown listing, an outside home with no locality, a bad follow-up and no contact are all refused';
end $$;
reset role;
do $$
declare b record;
begin
  select * into b from public.briefs where payload ->> 'request_id' = '0b6d7a3e-4c55-4f4b-8d2b-7c4b2a1e9f10';
  if b.contact_name <> 'Asha' or b.contact_phone is not null or b.contact_channel <> 'email' or b.payload ->> 'email' <> 'asha@example.com'
     or b.payload -> 'concerns' <> '["wait","other"]'::jsonb or b.payload ->> 'concern_other' <> 'Is resale easy here?'
     or b.payload ->> 'no_shortlist' <> 'true' or b.payload ? 'homes' or b.project_id is not null then
    raise exception 'email-only second opinion stored wrongly: %', row_to_json(b); end if;
  raise notice 'ok email only is saved with the reply by email and no mobile';
end $$;

/* ---------- Signed in: confirms the account's contact; the name is optional ---------- */
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000004', false);
do $$
declare r text;
begin
  r := public.t_so('', '', '{"concerns":["location"],"homes":[{"project_id":"p3"}],"followup_q":"daily_journey","followup":"School run to Hebbal",
    "contact_channel":"phone","call_opt_in":true,"source":"property","request_id":"9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d"}', 'p3');
  if r !~ '^BL-' then raise exception 'no reference when signed in'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$
declare b record;
begin
  select * into b from public.briefs where payload ->> 'request_id' = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
  if b.user_id <> '00000000-0000-4000-8000-000000000004' or b.contact_name <> 'Member Owner' or b.contact_phone <> '+919900011122'
     or b.contact_channel <> 'phone' or b.payload ->> 'email' <> 'member@test.invalid' then
    raise exception 'signed-in second opinion stored wrongly: %', row_to_json(b); end if;
  raise notice 'ok a signed-in buyer sends with only the consent: the account name, mobile and email are used';
end $$;

/* ---------- Older pages and the other requests keep their rules ---------- */
set role anon;
do $$
begin
  begin
    perform public.submit_lead('', '98450 40009', 'second_opinion', true, 'I agree that Brickloop may contact me about this request.', null, null, 'Old form', '{}'::jsonb, '#t');
    raise exception 'an old-style second opinion without a name was accepted';
  exception when others then if sqlerrm <> 'name is needed' then raise; end if;
  end;
  perform public.submit_lead('Old Form', '98450 40009', 'second_opinion', true, 'I agree that Brickloop may contact me about this request.', null, null, 'Old form', '{}'::jsonb, '#t');
  begin
    perform public.submit_lead('', '98450 40010', 'callback', true, 'I agree that Brickloop may contact me about this request.');
    raise exception 'a call back without a name was accepted';
  exception when others then if sqlerrm <> 'name is needed' then raise; end if;
  end;
  raise notice 'ok second opinions from older pages and every other request still need a name';
end $$;
reset role;
do $$
begin
  if (select count(*) from public.outbox o join public.briefs b on o.source_id = b.id where b.payload ->> 'intent' = 'second_opinion')
     <> (select count(*) from public.briefs where payload ->> 'intent' = 'second_opinion') then
    raise exception 'each second opinion should have exactly one CRM queue entry'; end if;
  raise notice 'ok every saved second opinion has exactly one CRM queue entry';
end $$;
