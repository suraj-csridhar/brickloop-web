-- Section 6 (23 Dec 2026): Land Acquisition and Retail Leasing enquiries. Run by tests/service-enquiries-db.sh on a local
-- copy; never on Supabase. Each block raises an error on the first wrong result, and a notice "ok …" when it passes.
\set ON_ERROR_STOP 1
set client_min_messages = notice;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000000001', 'admin@test.invalid'),
  ('00000000-0000-4000-8000-000000000004', 'Member@Test.Invalid');
insert into public.user_roles values ('00000000-0000-4000-8000-000000000001', 'admin'), ('00000000-0000-4000-8000-000000000004', 'member');
insert into public.profiles values ('00000000-0000-4000-8000-000000000004', 'Member Owner', '+919900011122');
insert into public.projects (id, name) values ('p1', 'Test Home One') on conflict do nothing;
create function public.t_lead(nm text, ph text, intent text, d jsonb default '{}'::jsonb, msg text default null, pg text default '#/land-acquisition',
                              proj text default null)
returns text language sql as $$
  select public.submit_lead(nm, ph, intent, true, 'I agree that Brickloop may contact me about this request by WhatsApp, phone or email.',
                            proj, null, msg, d, pg) $$;
grant execute on function public.t_lead(text, text, text, jsonb, text, text, text) to anon, authenticated;

/* ---------- The four service actions, as a guest ---------- */
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$
declare r text;
begin
  r := public.t_lead('Land Owner', '98450 30001', 'land_acquisition',
    '{"role":"landowner","location":"  Devanahalli,   near the  airport ","extent":"2.50","extent_unit":"Acres","structure":"Joint development",
      "contact_channel":"whatsapp","call_opt_in":true,"consent_version":"2026-12-23-v3"}', 'Survey 12/3, 40 ft road');
  if r !~ '^BL-' then raise exception 'no reference for the landowner'; end if;
  r := public.t_lead('Dev Builder', '98450 30002', 'land_acquisition',
    '{"role":"developer","location":"Hoskote","extent":"5","extent_unit":"Acres","structure":"Outright sale or purchase","contact_channel":"phone"}');
  r := public.t_lead('Brand Occupier', '98450 30003', 'retail_leasing',
    '{"role":"occupier","location":"Indiranagar 100 ft road","area_sqft":"2500","lease_type":"Long lease","timeline":"3 to 6 months","contact_channel":"whatsapp"}',
    null, '#/retail-leasing');
  r := public.t_lead('Shop Owner', '', 'retail_leasing',
    '{"role":"owner","location":"Jayanagar 4th Block","area_sqft":"1800","lease_type":"Build-to-suit (BTS)","timeline":"Flexible","email":"Owner@Example.com"}',
    'Ground floor, 30 ft frontage', '#/contact?service=retail');
  raise notice 'ok all four service actions (offer land, share a land requirement, find a location, offer a property) get a reference';
end $$;
reset role;
do $$
declare b record; o record;
begin
  select * into b from public.briefs where contact_name = 'Land Owner';
  if b.kind <> 'general_enquiry' or b.confidential or b.project_id is not null or b.source <> 'website: land_acquisition'
     or b.payload ->> 'service' <> 'land_acquisition' or b.payload ->> 'role' <> 'landowner'
     or b.payload ->> 'location' <> 'Devanahalli, near the airport' or b.payload ->> 'extent' <> '2.50' or b.payload ->> 'extent_unit' <> 'Acres'
     or b.payload ->> 'structure' <> 'Joint development' or b.payload ->> 'message' <> 'Survey 12/3, 40 ft road'
     or b.payload ->> 'page' <> '#/land-acquisition' or b.consent_wording is null or b.consent_version <> '2026-12-23-v3'
     or b.contact_channel <> 'whatsapp' or b.contact_phone <> '+919845030001' then
    raise exception 'landowner enquiry stored wrongly: %', row_to_json(b); end if;
  if (select payload ->> 'role' from public.briefs where contact_name = 'Dev Builder') <> 'developer'
     or (select payload ->> 'role' from public.briefs where contact_name = 'Brand Occupier') <> 'occupier'
     or (select payload ->> 'role' from public.briefs where contact_name = 'Shop Owner') <> 'owner'
     or exists (select 1 from public.briefs where kind <> 'general_enquiry') then
    raise exception 'a role or kind was saved wrongly'; end if;
  select * into b from public.briefs where contact_name = 'Brand Occupier';
  if b.payload ->> 'area_sqft' <> '2500' or b.payload ->> 'lease_type' <> 'Long lease' or b.payload ->> 'timeline' <> '3 to 6 months'
     or b.payload ? 'extent' or b.payload ->> 'page' <> '#/retail-leasing' then raise exception 'occupier enquiry stored wrongly: %', b.payload; end if;
  select * into b from public.briefs where contact_name = 'Shop Owner';
  if b.contact_phone is not null or b.contact_channel <> 'email' or b.payload ->> 'email' <> 'owner@example.com' then
    raise exception 'email-only owner stored wrongly: %', row_to_json(b); end if;
  -- The CRM queue: service, role and answers in the requirement; the page and the consent in the context
  select * into o from public.outbox where enquiry_ref = (select ref from public.briefs where contact_name = 'Land Owner');
  if o.payload -> 'requirement' ->> 'service' <> 'land_acquisition' or o.payload -> 'requirement' ->> 'role' <> 'landowner'
     or o.payload -> 'requirement' ->> 'location' <> 'Devanahalli, near the airport' or o.payload -> 'requirement' ->> 'extent_unit' <> 'Acres'
     or o.payload -> 'requirement' ->> 'structure' <> 'Joint development' or o.payload -> 'context' ->> 'page' <> '#/land-acquisition'
     or o.payload -> 'context' -> 'consent' ->> 'version' <> '2026-12-23-v3' or o.payload -> 'context' ->> 'kind' <> 'general_enquiry'
     or o.payload -> 'context' ->> 'message' <> 'Survey 12/3, 40 ft road' or o.state <> 'held' then
    raise exception 'landowner queue entry wrong: %', o.payload; end if;
  if position('Land Acquisition' in o.payload ->> 'notes') = 0 or position('Extent: 2.50 Acres' in o.payload ->> 'notes') = 0 then
    raise exception 'queue summary note is missing the service: %', o.payload ->> 'notes'; end if;
  select * into o from public.outbox where enquiry_ref = (select ref from public.briefs where contact_name = 'Shop Owner');
  if o.payload ->> 'email' <> 'owner@example.com' or o.payload ->> 'phone' <> '' or o.payload -> 'requirement' ->> 'area_sqft' <> '1800'
     or o.payload -> 'requirement' ->> 'lease_type' <> 'Build-to-suit (BTS)' then raise exception 'owner queue entry wrong: %', o.payload; end if;
  if (select count(*) from public.outbox) <> 4 then raise exception 'expected 4 queue entries'; end if;
  raise notice 'ok each saved with its service, role, answers, source page and consent, and queued for the CRM (held while sending is off)';
end $$;

/* ---------- Answers that belong to another service are not kept ---------- */
-- The blocks below run as the database owner, with no signed-in user (auth.uid() is empty), so they can read back what was saved.
do $$
declare r text; p jsonb;
begin
  r := public.t_lead('Mixed Up', '98450 30005', 'land_acquisition',
    '{"role":"landowner","location":"Kanakapura Road","extent":"10","extent_unit":"Guntas","structure":"Open to options",
      "budget":"₹1 to 2 Cr","area":"North Bengaluru","timeline":"Within a year","locations":["Hebbal"],"purpose":"investment",
      "area_sqft":"900","lease_type":"Long lease","unit":"3 BHK"}', null, '#/land-acquisition', 'p1');
  select payload into p from public.briefs where ref = r;
  if p ?| array['budget', 'area', 'timeline', 'locations', 'purpose', 'area_sqft', 'lease_type', 'unit'] then raise exception 'unrelated answers kept: %', p; end if;
  if (select project_id from public.briefs where ref = r) is not null then raise exception 'a home was attached to a land enquiry'; end if;
  r := public.t_lead('Homes Caller', '98450 30006', 'callback',
    '{"role":"landowner","location":"Kanakapura Road","extent":"10","extent_unit":"Acres","structure":"Joint development","budget":"₹1 to 2 Cr"}', null, '#/contact');
  select payload into p from public.briefs where ref = r;
  if p ?| array['role', 'location', 'extent', 'extent_unit', 'structure', 'service'] or p ->> 'budget' <> '₹1 to 2 Cr' then
    raise exception 'a Homes call back kept land answers: %', p; end if;
  if (select kind from public.briefs where ref = r) <> 'general_enquiry' then raise exception 'a Homes call back changed kind'; end if;
  raise notice 'ok switching services clears unrelated answers on the server too: land keeps only land answers, Homes keeps only Homes answers';
end $$;

/* ---------- Required answers are checked ---------- */
do $$
declare
  ok_land jsonb := '{"role":"landowner","location":"Hoskote","extent":"3","extent_unit":"Acres","structure":"Joint venture"}';
  ok_retail jsonb := '{"role":"owner","location":"Whitefield","area_sqft":"1200","lease_type":"Standard lease","timeline":"Within 3 months"}';
  t record;
begin
  for t in select * from (values
    ('land_acquisition', ok_land - 'role', 'role is needed'),
    ('land_acquisition', ok_land || '{"role":"occupier"}', 'role is needed'),
    ('retail_leasing', ok_retail || '{"role":"developer"}', 'role is needed'),
    ('land_acquisition', ok_land || '{"location":" a "}', 'location is needed'),
    ('land_acquisition', ok_land - 'location', 'location is needed'),
    ('land_acquisition', ok_land || '{"extent":"0"}', 'extent check failed'),
    ('land_acquisition', ok_land || '{"extent":"-2"}', 'extent check failed'),
    ('land_acquisition', ok_land || '{"extent":"two"}', 'extent check failed'),
    ('land_acquisition', ok_land || '{"extent_unit":"Hectares"}', 'extent unit is needed'),
    ('land_acquisition', ok_land - 'structure', 'structure is needed'),
    ('retail_leasing', ok_retail || '{"area_sqft":"12.5"}', 'area check failed'),
    ('retail_leasing', ok_retail || '{"area_sqft":"0"}', 'area check failed'),
    ('retail_leasing', ok_retail || '{"lease_type":"Rent"}', 'lease type is needed'),
    ('retail_leasing', ok_retail - 'timeline', 'timeline is needed')) as x(intent, d, msg) loop
    begin
      perform public.t_lead('Check Answers', '98450 30009', t.intent, t.d);
      raise exception 'accepted: % %', t.intent, t.d;
    exception when others then
      if sqlerrm <> t.msg then raise exception 'for % expected "%" and got "%"', t.d, t.msg, sqlerrm; end if;
    end;
  end loop;
  begin perform public.t_lead('No Contact', '', 'land_acquisition', ok_land); raise exception 'no contact accepted';
  exception when others then if sqlerrm <> 'contact is needed' then raise; end if; end;
  begin perform public.submit_lead('No Consent', '98450 30010', 'retail_leasing', false, 'I agree that Brickloop may contact me.', null, null, null, ok_retail, '#t');
    raise exception 'no consent accepted';
  exception when others then if sqlerrm <> 'consent is needed' then raise; end if; end;
  raise notice 'ok role, location, extent and unit, structure, area, lease type, timeline, a way to reach them and consent are each required';
end $$;

/* ---------- The same request twice saves one enquiry ---------- */
do $$
declare a text; b text; n int;
begin
  select count(*) into n from public.briefs where contact_phone = '+919845030003';
  if n <> 1 then raise exception 'setup: expected one occupier enquiry'; end if;
  a := (select ref from public.briefs where contact_phone = '+919845030003');
  b := public.t_lead('Brand Occupier', '98450 30003', 'retail_leasing',
    '{"role":"occupier","location":"Indiranagar 100 ft road","area_sqft":"2500","lease_type":"Long lease","timeline":"3 to 6 months","contact_channel":"whatsapp"}',
    null, '#/retail-leasing');
  if a <> b or (select count(*) from public.briefs where contact_phone = '+919845030003') <> 1 then raise exception 'the repeat made a second enquiry'; end if;
  raise notice 'ok the same service request sent again returns the first reference and saves nothing new';
end $$;

/* ---------- Signed in: only the consent box ---------- */
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000004', false);
do $$
declare r text; b record;
begin
  r := public.t_lead('', '', 'retail_leasing', '{"role":"owner","location":"HSR Layout","area_sqft":"3000","lease_type":"Long lease","timeline":"Flexible"}');
  select * into b from public.briefs where ref = r;
  if b.user_id <> '00000000-0000-4000-8000-000000000004' or b.contact_name <> 'Member Owner' or b.contact_phone <> '+919900011122'
     or b.payload ->> 'email' <> 'member@test.invalid' or b.payload ->> 'role' <> 'owner' then raise exception 'signed-in enquiry wrong: %', row_to_json(b); end if;
  raise notice 'ok a signed-in visitor sends a service enquiry with only the consent box: name, mobile and email come from the account';
end $$;
reset role;

/* ---------- Homes requests are unchanged ---------- */
select set_config('request.jwt.claim.sub', '', false);
do $$
declare r text; p jsonb;
begin
  r := public.t_lead('Home Buyer', '98450 30020', 'shortlist',
    '{"purpose":"self_use","budget":"₹2 to 4 Cr","locations":["Hebbal","Thanisandra"],"timeline":"Within 6 months","contact_channel":"whatsapp"}', null, '#top');
  select payload into p from public.briefs where ref = r;
  if p ->> 'budget' <> '₹2 to 4 Cr' or p ->> 'purpose' <> 'self_use' or jsonb_array_length(p -> 'locations') <> 2 or p ? 'service'
     or (select kind from public.briefs where ref = r) <> 'general_enquiry' then raise exception 'Homes shortlist changed: %', p; end if;
  r := public.t_lead('Visit Buyer', '98450 30021', 'site_visit', '{"visit_day":"This weekend"}', null, '#home/p1', 'p1');
  if (select project_id from public.briefs where ref = r) <> 'p1' then raise exception 'site visit lost its home'; end if;
  raise notice 'ok Homes requests (shortlist, site visit) are saved exactly as before';
end $$;
