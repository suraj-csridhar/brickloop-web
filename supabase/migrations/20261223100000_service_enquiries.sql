-- Section 6 (23 Dec 2026): website enquiries for Land Acquisition and Retail Leasing, beside the existing Homes requests.
-- NOT APPLIED. Apply only on Suraj's yes; rollback in supabase/rollback/20261223100000_service_enquiries.sql.
--
-- 1. submit_lead (same arguments, so pages already open keep working) takes two more requests:
--      land_acquisition  details.role landowner | developer, location, extent (a number) with extent_unit
--                        (Acres, Guntas, Sq ft, Sq m) and structure (preferred transaction structure)
--      retail_leasing    details.role occupier | owner, location, area_sqft (whole sq ft), lease_type and timeline
--    Each is checked, and only that service's answers are kept (a Homes budget sent along is dropped). Property details
--    are the optional message. Contact rules are unchanged: a name, consent, and a mobile or an email (or the account's).
--    The role picks the kind of brief the console already names: landowner, developer_mandate, tenant_requirement,
--    commercial_owner. These enquiries are not confidential, so their details reach the CRM like other website enquiries.
-- 2. briefs_enqueue carries the service, role and answers in the CRM queue's requirement, and the page the enquiry was
--    sent from in its context, so crm-sync can name them in the CRM lead (supabase/functions/crm-sync/map.js).
-- No new table, column or enum value.

create or replace function public.submit_lead(full_name text, phone text, intent text, consent boolean, consent_wording text,
  project text default null, preferred_time text default null, message text default null, details jsonb default '{}'::jsonb,
  page text default null)
returns text language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := auth.uid();
  prof public.profiles;
  acct_email text;
  nm text := btrim(regexp_replace(coalesce(full_name, ''), '\s+', ' ', 'g'));
  raw_phone text := btrim(coalesce(phone, ''));
  digits text := regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g');
  ph text;
  intents constant text[] := array['site_visit', 'callback', 'price', 'shortlist', 'second_opinion', 'land_acquisition', 'retail_leasing'];
  default_msg constant jsonb := '{"site_visit":"Please arrange a site visit.","callback":"Please call me back.",
    "price":"Please send the price details.","shortlist":"Please send me a shortlist.",
    "second_opinion":"Please look at this home with me.",
    "land_acquisition":"Land Acquisition enquiry.","retail_leasing":"Retail Leasing enquiry."}';
  attr_keys constant text[] := array['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
    'gclid', 'fbclid', 'referrer', 'landing_page'];
  email_re constant text := '^[a-z0-9._%+''-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$';
  extra jsonb := '{}'::jsonb;
  attr jsonb := '{}'::jsonb;
  locs jsonb := '[]'::jsonb;
  pl jsonb;
  k text;
  v text;
  r text;
  em text;
  d jsonb := case when jsonb_typeof(details) = 'object' then details else '{}'::jsonb end;
  ch public.contact_channel;
  calls boolean;
  ver text;
  -- Section 6: the two business services. Each role is saved as the matching kind of brief, which the console already names.
  service boolean := intent in ('land_acquisition', 'retail_leasing');
  roles constant jsonb := '{"land_acquisition":{"landowner":"landowner","developer":"developer_mandate"},
                            "retail_leasing":{"occupier":"tenant_requirement","owner":"commercial_owner"}}';
  bkind public.brief_kind := 'general_enquiry';
  units constant text[] := array['Acres', 'Guntas', 'Sq ft', 'Sq m'];
  structures constant text[] := array['Outright sale or purchase', 'Joint development', 'Joint venture', 'Land aggregation', 'Open to options'];
  leases constant text[] := array['Standard lease', 'Long lease', 'Build-to-suit (BTS)', 'Open to options'];
  timelines constant text[] := array['Within 3 months', '3 to 6 months', '6 to 12 months', 'Flexible'];
  loc text;
begin
  if not coalesce(consent, false) then raise exception 'consent is needed'; end if;
  -- Signed in: the account's name, mobile and email fill what the form leaves out (BL-QA-002).
  if uid is not null then
    select * into prof from public.profiles where id = uid;
    select u.email into acct_email from auth.users u where u.id = uid;
    if char_length(nm) < 2 then nm := btrim(regexp_replace(coalesce(prof.full_name, ''), '\s+', ' ', 'g')); end if;
  end if;
  if char_length(nm) < 2 or char_length(nm) > 120 then raise exception 'name is needed'; end if;
  if intent is null or not (intent = any (intents)) then raise exception 'unknown request'; end if;
  -- Mobile: optional, but checked when given.
  if raw_phone <> '' then
    if digits ~ '^(91|0)?[6-9][0-9]{9}$' then ph := '+91' || right(digits, 10);
    elsif raw_phone like '+%' and digits ~ '^[1-9][0-9]{10,14}$' then ph := '+' || digits;
    else raise exception 'phone check failed'; end if;
  end if;
  -- Email: optional, but it must look like one address when given.
  if jsonb_typeof(d -> 'email') = 'string' and btrim(d ->> 'email') <> '' then
    em := lower(btrim(d ->> 'email'));
    if char_length(em) > 254 or em !~ email_re then raise exception 'email check failed'; end if;
  end if;
  if uid is not null then
    if ph is null and coalesce(prof.phone, '') ~ '^\+[0-9]{11,15}$' then ph := prof.phone; end if;
    if em is null and lower(coalesce(acct_email, '')) ~ email_re and char_length(acct_email) <= 254 then em := lower(acct_email); end if;
  end if;
  if ph is null and em is null then raise exception 'contact is needed'; end if;
  -- Email only: the reply goes by email. A call back is a phone call when there is a number.
  -- Otherwise WhatsApp or phone, as chosen; pages from before this change sent no choice.
  ch := case when ph is null then 'email'
             when intent = 'callback' then 'phone'
             when d ->> 'contact_channel' = 'whatsapp' then 'whatsapp'
             when d ->> 'contact_channel' = 'email' and em is not null then 'email'
             else 'phone' end::public.contact_channel;
  calls := ph is not null and (ch = 'phone' or (jsonb_typeof(d -> 'call_opt_in') = 'boolean' and (d ->> 'call_opt_in')::boolean));
  ver := case when coalesce(d ->> 'consent_version', '') ~ '^[A-Za-z0-9._-]{1,20}$' then d ->> 'consent_version' else 'draft-1' end;
  if service then
    -- Only this service's answers are kept; anything else sent along (a home's budget, say) is dropped.
    if roles -> intent -> (d ->> 'role') is null then raise exception 'role is needed'; end if;
    bkind := (roles -> intent ->> (d ->> 'role'))::public.brief_kind;
    loc := btrim(regexp_replace(coalesce(d ->> 'location', ''), '\s+', ' ', 'g'));
    if char_length(loc) < 2 or char_length(loc) > 160 then raise exception 'location is needed'; end if;
    extra := jsonb_build_object('service', intent, 'role', d ->> 'role', 'location', loc);
    if intent = 'land_acquisition' then
      if coalesce(d ->> 'extent', '') !~ '^[0-9]{1,7}(\.[0-9]{1,4})?$' or (d ->> 'extent')::numeric <= 0 or (d ->> 'extent')::numeric > 1000000 then
        raise exception 'extent check failed'; end if;
      if not (coalesce(d ->> 'extent_unit', '') = any (units)) then raise exception 'extent unit is needed'; end if;
      if not (coalesce(d ->> 'structure', '') = any (structures)) then raise exception 'structure is needed'; end if;
      extra := extra || jsonb_build_object('extent', ((d ->> 'extent')::numeric)::text, 'extent_unit', d ->> 'extent_unit', 'structure', d ->> 'structure');
    else
      if coalesce(d ->> 'area_sqft', '') !~ '^[0-9]{1,8}$' or (d ->> 'area_sqft')::bigint <= 0 then raise exception 'area check failed'; end if;
      if not (coalesce(d ->> 'lease_type', '') = any (leases)) then raise exception 'lease type is needed'; end if;
      if not (coalesce(d ->> 'timeline', '') = any (timelines)) then raise exception 'timeline is needed'; end if;
      extra := extra || jsonb_build_object('area_sqft', ((d ->> 'area_sqft')::bigint)::text, 'lease_type', d ->> 'lease_type', 'timeline', d ->> 'timeline');
    end if;
  end if;
  for k in select jsonb_object_keys(d) loop
    if not service and k = any (array['budget', 'area', 'home', 'timeline', 'unit', 'visit_day', 'open_items', 'property_type', 'configuration'])
       and jsonb_typeof(d -> k) = 'string' and btrim(d ->> k) <> '' then
      extra := extra || jsonb_build_object(k, left(btrim(d ->> k), 200));
    end if;
  end loop;
  if not service and d ->> 'purpose' in ('self_use', 'investment') then extra := extra || jsonb_build_object('purpose', d ->> 'purpose'); end if;
  if not service and jsonb_typeof(d -> 'locations') = 'array' then
    for v in select distinct on (lower(btrim(x))) left(btrim(x), 60)
               from jsonb_array_elements_text(case when jsonb_array_length(d -> 'locations') <= 20 then d -> 'locations' else '[]' end) as t(x)
              where btrim(x) <> '' order by lower(btrim(x)) limit 8 loop
      locs := locs || to_jsonb(v);
    end loop;
    if jsonb_array_length(locs) > 0 then extra := extra || jsonb_build_object('locations', locs); end if;
  end if;
  if em is not null then extra := extra || jsonb_build_object('email', em); end if;
  if jsonb_typeof(d -> 'attribution') = 'object' then
    foreach k in array attr_keys loop
      if jsonb_typeof(d -> 'attribution' -> k) = 'string' and btrim(d -> 'attribution' ->> k) <> '' then
        attr := attr || jsonb_build_object(k, left(btrim(d -> 'attribution' ->> k), 200));
      end if;
    end loop;
  end if;
  pl := extra || jsonb_build_object('intent', intent,
                                    'message', left(coalesce(nullif(btrim(message), ''), default_msg ->> intent), 1000),
                                    'page', left(coalesce(page, ''), 120),
                                    'call_opt_in', calls);
  if attr <> '{}'::jsonb then pl := pl || jsonb_build_object('attribution', attr); end if;
  -- The same request again from the same mobile (or, with no mobile, the same email): hand back the first reference
  -- and save nothing new, so a repeated tap never makes a second lead.
  select b.ref into r from public.briefs b
   where ((ph is not null and b.contact_phone = ph)
          or (ph is null and b.contact_phone is null and lower(b.payload ->> 'email') = em))
     and b.created_at > now() - interval '24 hours'
     and b.status not in ('closed', 'withdrawn')
     and b.payload ->> 'intent' = intent
     and coalesce(b.project_id, '') = coalesce(nullif(project, ''), '')
     and b.contact_channel = ch
     and (b.payload - 'page' - 'attribution') = (pl - 'page' - 'attribution')
   order by b.created_at desc limit 1;
  if r is not null then return r; end if;
  if (select count(*) from public.briefs b
       where ((ph is not null and b.contact_phone = ph) or (em is not null and lower(b.payload ->> 'email') = em))
         and b.created_at > now() - interval '10 minutes') >= 3
     or (select count(*) from public.briefs b where b.source like 'website: %' and b.created_at > now() - interval '5 minutes') >= 60 then
    raise exception 'too many requests';
  end if;
  insert into public.briefs (user_id, kind, project_id, payload, contact_channel, contact_time, source,
                             contact_name, contact_phone, consent_wording, consent_version, confidential)
  values (uid, bkind, case when service then null else nullif(project, '') end, pl,
          ch, left(nullif(btrim(preferred_time), ''), 80), 'website: ' || intent,
          nm, ph, left(consent_wording, 1000), ver, false)
  returning ref into r;
  return r;
end $$;
revoke all on function public.submit_lead(text, text, text, boolean, text, text, text, text, jsonb, text) from public;
grant execute on function public.submit_lead(text, text, text, boolean, text, text, text, text, jsonb, text) to anon, authenticated, service_role;

create or replace function public.briefs_enqueue()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  pl jsonb := coalesce(new.payload, '{}'::jsonb);
  req jsonb := '{}'::jsonb;
  summary text := '';
  consent jsonb;
  ctx jsonb;
begin
  if not new.confidential then
    req := jsonb_strip_nulls(jsonb_build_object(
      'purpose', pl -> 'purpose', 'locations', pl -> 'locations', 'area', pl -> 'area',
      'property_type', pl -> 'property_type', 'configuration', pl -> 'configuration', 'home', pl -> 'home',
      'budget', pl -> 'budget', 'timeline', pl -> 'timeline',
      -- Section 6: Land Acquisition and Retail Leasing answers
      'service', pl -> 'service', 'role', pl -> 'role', 'location', pl -> 'location', 'extent', pl -> 'extent',
      'extent_unit', pl -> 'extent_unit', 'structure', pl -> 'structure', 'area_sqft', pl -> 'area_sqft', 'lease_type', pl -> 'lease_type'));
    summary := concat_ws(' · ',
      case pl ->> 'service' when 'land_acquisition' then 'Land Acquisition' when 'retail_leasing' then 'Retail Leasing' end,
      'Role: ' || (pl ->> 'role'),
      'Location: ' || (pl ->> 'location'),
      'Extent: ' || nullif(concat_ws(' ', pl ->> 'extent', pl ->> 'extent_unit'), ''),
      'Structure: ' || (pl ->> 'structure'),
      'Area: ' || (pl ->> 'area_sqft') || ' sq ft',
      'Lease: ' || (pl ->> 'lease_type'),
      case pl ->> 'purpose' when 'self_use' then 'Buying to live in' when 'investment' then 'Buying as an investment' end,
      'Budget: ' || (pl ->> 'budget'),
      'Areas: ' || nullif(concat_ws(', ', (select string_agg(x, ', ') from jsonb_array_elements_text(
                      case when jsonb_typeof(pl -> 'locations') = 'array' then pl -> 'locations' else '[]' end) as t(x)), pl ->> 'area'), ''),
      'Type: ' || (pl ->> 'property_type'),
      'Size: ' || (pl ->> 'configuration'),
      'Home: ' || (pl ->> 'home'),
      case when pl ? 'service' then 'Timeline: ' else 'Buying: ' end || (pl ->> 'timeline'));
  end if;
  -- Consent: the wording stored with the enquiry (no-account forms), else the consent row saved just before it.
  consent := case when new.consent_wording is not null
    then jsonb_strip_nulls(jsonb_build_object('version', coalesce(new.consent_version, 'unversioned'), 'recorded_at', new.created_at,
                                              'record', 'enquiry ' || new.ref))
    else private.consent_record(new.user_id, 'contact_' || new.contact_channel::text, new.created_at) end;
  ctx := jsonb_strip_nulls(jsonb_build_object(
    'ref', new.ref, 'kind', new.kind::text, 'intent', pl ->> 'intent', 'project_id', new.project_id,
    'project_name', (select pr.name from public.projects pr where pr.id = new.project_id),
    'submitted_at', new.created_at, 'confidential', new.confidential, 'consent', consent))
    || case when new.confidential then '{}'::jsonb else jsonb_strip_nulls(jsonb_build_object(
      'message', left(pl ->> 'message', 2000), 'page', left(pl ->> 'page', 120), 'unit', pl ->> 'unit', 'visit_day', pl ->> 'visit_day',
      'preferred_time', new.contact_time, 'open_items', pl ->> 'open_items',
      'call_opt_in', case when jsonb_typeof(pl -> 'call_opt_in') = 'boolean' then pl -> 'call_opt_in' end)) end;
  perform public.enqueue_crm_lead('briefs', new.id, new.user_id,
    coalesce(pl ->> 'intent', new.kind::text), new.project_id,
    new.contact_channel::text, 'Brickloop ref ' || new.ref ||
    case when new.confidential then ' (confidential brief, open in the Brickloop console)'
         else ': ' || coalesce(pl ->> 'message', '') end ||
    case when summary <> '' then ' · ' || summary else '' end ||
    case when pl ->> 'call_opt_in' = 'true' then ' · Calls allowed'
         when pl ->> 'call_opt_in' = 'false' then ' · No calls: WhatsApp only'
         else '' end,
    new.contact_name, new.contact_phone,
    case when new.confidential then null else pl ->> 'email' end,
    case when new.confidential then jsonb_build_object('context', ctx)
         else jsonb_build_object('requirement', req, 'attribution', coalesce(pl -> 'attribution', '{}'::jsonb), 'context', ctx) end);
  return new;
end $function$;

notify pgrst, 'reload schema';
