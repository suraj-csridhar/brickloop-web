-- Sections 7 to 10 (Suraj, 23 Dec 2026). Not applied: apply only on his yes, before or with the merge.
--   1. The compact enquiry form (Section 8): submit_lead accepts a request with no name (saved as "Name not given"), takes the
--      channel picked on every request (a call back is no longer assumed to be a phone call), keeps "How can we help?"
--      (help: find, review, compare) and a separate developer-sharing consent (developer_share, false unless ticked), and for
--      Land Acquisition and Retail Leasing needs only the role: location, extent, structure, area, lease and timeline are
--      optional and checked when given. The CRM queue entry carries help, developer_share and name_given.
--   2. People and cases (Section 9 A and B): editorial_entries holds team profiles and customer decision cases. Drafts are
--      readable only by Content Manager and Super Admin; visitors read published rows only. A Super Admin publishes, and
--      only once the person (the team member, or the buyer) has approved the wording; a case also needs its dated source note, the
--      channel disclosure and, for any photo, separate image permission. Nothing is published by the site or by AI.
-- Saved homes (Section 9 D) reuse shortlist_items, which already lets each account read and change only its own rows and
-- add only published homes: no database change.
-- Rollback: supabase/rollback/20261223150000_sections_7_10.sql. Tests: tests/sections7-10-db.sh.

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
  -- Sections 7 to 10: the name is optional on the compact form; a guest who gives none is recorded as this.
  no_name constant text := 'Name not given';
  named boolean := true;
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
  -- Section 6: the two business services and the roles each accepts.
  service boolean := intent in ('land_acquisition', 'retail_leasing');
  roles constant jsonb := '{"land_acquisition":["landowner","developer"],"retail_leasing":["occupier","owner"]}';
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
  if char_length(nm) > 120 then raise exception 'name is too long'; end if;
  if char_length(nm) < 2 then nm := no_name; named := false; end if;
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
  -- Sections 7 to 10: a call back follows the channel picked too, so a phone call is never assumed. Older pages that send
  -- no choice keep their earlier meaning (a call back is a call; anything else a call unless WhatsApp was picked).
  ch := case when ph is null then 'email'
             when d ->> 'contact_channel' = 'whatsapp' then 'whatsapp'
             when d ->> 'contact_channel' = 'phone' then 'phone'
             when intent = 'callback' then 'phone'
             when d ->> 'contact_channel' = 'email' and em is not null then 'email'
             else 'phone' end::public.contact_channel;
  calls := ph is not null and (ch = 'phone' or (jsonb_typeof(d -> 'call_opt_in') = 'boolean' and (d ->> 'call_opt_in')::boolean));
  ver := case when coalesce(d ->> 'consent_version', '') ~ '^[A-Za-z0-9._-]{1,20}$' then d ->> 'consent_version' else 'draft-1' end;
  if service then
    -- Only this service's answers are kept; anything else sent along (a home's budget, say) is dropped.
    if d ->> 'role' is null or not (roles -> intent ? (d ->> 'role')) then raise exception 'role is needed'; end if;
    -- Sections 7 to 10: only the role is needed. Every other answer sits under Add details and is checked when given.
    loc := btrim(regexp_replace(coalesce(d ->> 'location', ''), '\s+', ' ', 'g'));
    if char_length(loc) > 160 or char_length(loc) = 1 then raise exception 'location is needed'; end if;
    extra := jsonb_strip_nulls(jsonb_build_object('service', intent, 'role', d ->> 'role', 'location', nullif(loc, '')));
    if intent = 'land_acquisition' then
      if coalesce(d ->> 'extent', '') <> '' then
        if (d ->> 'extent') !~ '^[0-9]{1,7}(\.[0-9]{1,4})?$' or (d ->> 'extent')::numeric <= 0 or (d ->> 'extent')::numeric > 1000000 then
          raise exception 'extent check failed'; end if;
        if not (coalesce(d ->> 'extent_unit', '') = any (units)) then raise exception 'extent unit is needed'; end if;
        extra := extra || jsonb_build_object('extent', ((d ->> 'extent')::numeric)::text, 'extent_unit', d ->> 'extent_unit');
      end if;
      if coalesce(d ->> 'structure', '') <> '' then
        if not ((d ->> 'structure') = any (structures)) then raise exception 'structure is needed'; end if;
        extra := extra || jsonb_build_object('structure', d ->> 'structure');
      end if;
    else
      if coalesce(d ->> 'area_sqft', '') <> '' then
        if (d ->> 'area_sqft') !~ '^[0-9]{1,8}$' or (d ->> 'area_sqft')::bigint <= 0 then raise exception 'area check failed'; end if;
        extra := extra || jsonb_build_object('area_sqft', ((d ->> 'area_sqft')::bigint)::text);
      end if;
      if coalesce(d ->> 'lease_type', '') <> '' then
        if not ((d ->> 'lease_type') = any (leases)) then raise exception 'lease type is needed'; end if;
        extra := extra || jsonb_build_object('lease_type', d ->> 'lease_type');
      end if;
      if coalesce(d ->> 'timeline', '') <> '' then
        if not ((d ->> 'timeline') = any (timelines)) then raise exception 'timeline is needed'; end if;
        extra := extra || jsonb_build_object('timeline', d ->> 'timeline');
      end if;
    end if;
  end if;
  for k in select jsonb_object_keys(d) loop
    if not service and k = any (array['budget', 'area', 'home', 'timeline', 'unit', 'visit_day', 'open_items', 'property_type', 'configuration'])
       and jsonb_typeof(d -> k) = 'string' and btrim(d ->> k) <> '' then
      extra := extra || jsonb_build_object(k, left(btrim(d ->> k), 200));
    end if;
  end loop;
  if not service and d ->> 'purpose' in ('self_use', 'investment') then extra := extra || jsonb_build_object('purpose', d ->> 'purpose'); end if;
  -- Sections 7 to 10: what the Homes visitor picked under "How can we help?", and the separate consent to share their
  -- details with a developer (false unless the box was ticked; it is never implied by the contact consent).
  if not service and d ->> 'help' in ('find', 'review', 'compare') then extra := extra || jsonb_build_object('help', d ->> 'help'); end if;
  if not service then
    extra := extra || jsonb_build_object('developer_share', jsonb_typeof(d -> 'developer_share') = 'boolean' and (d ->> 'developer_share')::boolean);
  end if;
  if not named then extra := extra || jsonb_build_object('name_given', false); end if;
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
  values (uid, 'general_enquiry', case when service then null else nullif(project, '') end, pl,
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
      -- Sections 7 to 10: how the visitor asked for help, and whether they agreed to developer sharing
      'help', pl ->> 'help', 'developer_share', case when jsonb_typeof(pl -> 'developer_share') = 'boolean' then pl -> 'developer_share' end,
      'name_given', case when pl ->> 'name_given' = 'false' then false end,
      'call_opt_in', case when jsonb_typeof(pl -> 'call_opt_in') = 'boolean' then pl -> 'call_opt_in' end)) end;
  perform public.enqueue_crm_lead('briefs', new.id, new.user_id,
    coalesce(pl ->> 'intent', new.kind::text), new.project_id,
    new.contact_channel::text, 'Brickloop ref ' || new.ref ||
    case when new.confidential then ' (confidential brief, open in the Brickloop console)'
         else ': ' || coalesce(pl ->> 'message', '') end ||
    case when summary <> '' then ' · ' || summary else '' end ||
    case when pl ->> 'call_opt_in' = 'true' then ' · Calls allowed'
         when pl ->> 'call_opt_in' = 'false' and new.contact_channel = 'email' then ' · No calls: email only'
         when pl ->> 'call_opt_in' = 'false' then ' · No calls: WhatsApp only'
         else '' end ||
    case when pl ->> 'developer_share' = 'true' then ' · Agreed to developer sharing'
         when pl ->> 'developer_share' = 'false' then ' · No developer sharing'
         else '' end,
    new.contact_name, new.contact_phone,
    case when new.confidential then null else pl ->> 'email' end,
    case when new.confidential then jsonb_build_object('context', ctx)
         else jsonb_build_object('requirement', req, 'attribution', coalesce(pl -> 'attribution', '{}'::jsonb), 'context', ctx) end);
  return new;
end $function$;


/* ===================== Section 9 A and B: people and cases ===================== */
create table if not exists public.editorial_entries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('team_profile', 'decision_case')),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  -- A profile: the person's name and a short line. A case: its heading and where it sits (e.g. beside the second opinion).
  title text not null check (char_length(btrim(title)) between 2 and 120),
  subtitle text check (char_length(subtitle) <= 160),
  body text not null check (char_length(btrim(body)) between 20 and 2000),
  -- Profiles link to LinkedIn only, and only to a profile address.
  link_url text check (link_url is null or link_url ~ '^https://(www\.)?linkedin\.com/in/[A-Za-z0-9_-]{2,100}/?$'),
  -- A case: the dated source note shown apart from the account, and the channel relationship disclosed with it.
  source_note text check (char_length(source_note) <= 1200),
  source_checked_on date,
  disclosure text check (char_length(disclosure) <= 400),
  -- When the person approved the public wording (the team member for a profile, the buyer for a case, including how they are named).
  subject_approved_on date,
  identify boolean not null default false,
  -- A photo or an ink portrait needs its own approval date before it can be published.
  image_path text check (image_path is null or image_path ~ '^editorial/[0-9a-f-]{36}\.(webp|jpg)$'),
  image_kind text not null default 'none' check (image_kind in ('none', 'photo', 'ink')),
  image_approved_on date,
  -- Profiles: when the experience line is next reviewed (yearly).
  review_due date,
  position integer not null default 1 check (position between 1 and 99),
  state text not null default 'draft' check (state in ('draft', 'published', 'archived')),
  edited_by uuid default auth.uid(),
  published_by uuid,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint editorial_image_kind check ((image_path is null) = (image_kind = 'none')),
  constraint editorial_ready check (state <> 'published' or (
    subject_approved_on is not null
    and (image_path is null or image_approved_on is not null)
    and (kind <> 'decision_case' or (source_checked_on is not null and btrim(coalesce(source_note, '')) <> '' and btrim(coalesce(disclosure, '')) <> ''))
    and (kind <> 'team_profile' or review_due is not null)))
);
create index if not exists editorial_entries_public on public.editorial_entries (kind, position) where state = 'published';

create or replace function private.guard_editorial() returns trigger
language plpgsql set search_path = '' as $$
declare
  actor uuid := auth.uid();
  boss boolean := private.has_role('admin');
begin
  if actor is null or not private.can_manage_media() then raise exception 'Only a Content Manager or Super Admin can edit people and cases'; end if;
  new.updated_at := clock_timestamp();
  if tg_op = 'INSERT' then
    if new.state <> 'draft' then raise exception 'Save a draft first'; end if;
    new.edited_by := actor; new.published_by := null; new.published_at := null;
    if new.kind = 'team_profile' and new.review_due is null and new.subject_approved_on is not null then new.review_due := new.subject_approved_on + 365; end if;
    return new;
  end if;
  new.id := old.id; new.kind := old.kind; new.created_at := old.created_at;
  new.published_by := old.published_by; new.published_at := old.published_at;
  if old.state = 'published' and new.state = 'published' then
    -- Published wording does not change in place: unpublish, edit, and publish again.
    if (new.title, new.subtitle, new.body, new.link_url, new.source_note, new.source_checked_on, new.disclosure, new.subject_approved_on,
        new.identify, new.image_path, new.image_kind, new.image_approved_on, new.slug)
       is distinct from (old.title, old.subtitle, old.body, old.link_url, old.source_note, old.source_checked_on, old.disclosure,
        old.subject_approved_on, old.identify, old.image_path, old.image_kind, old.image_approved_on, old.slug)
      then raise exception 'Unpublish before changing published wording'; end if;
    if not boss then raise exception 'Only a Super Admin can change a published entry'; end if;
    return new;
  end if;
  if new.state = 'published' then
    if not boss then raise exception 'Only a Super Admin can publish'; end if;
    new.published_by := actor; new.published_at := clock_timestamp();
  elsif old.state = 'published' and not boss then
    raise exception 'Only a Super Admin can unpublish';
  else
    new.edited_by := actor;
  end if;
  if new.kind = 'team_profile' and new.review_due is null and new.subject_approved_on is not null then new.review_due := new.subject_approved_on + 365; end if;
  return new;
end $$;
drop trigger if exists editorial_guard on public.editorial_entries;
create trigger editorial_guard before insert or update on public.editorial_entries
  for each row execute function private.guard_editorial();
drop trigger if exists editorial_audit on public.editorial_entries;
create trigger editorial_audit after insert or update or delete on public.editorial_entries
  for each row execute function public.audit_row('id', 'kind', 'slug', 'state', 'published_by', 'published_at');

alter table public.editorial_entries enable row level security;
revoke all on public.editorial_entries from public, anon, authenticated;
-- Visitors: published entries only, and none of the staff fields.
grant select (id, kind, slug, title, subtitle, body, link_url, source_note, source_checked_on, disclosure, identify, image_path, image_kind,
              position, state, published_at) on public.editorial_entries to anon, authenticated;
grant select, insert, update, delete on public.editorial_entries to authenticated;
drop policy if exists editorial_public on public.editorial_entries;
create policy editorial_public on public.editorial_entries for select to anon, authenticated using (state = 'published');
drop policy if exists editorial_manage on public.editorial_entries;
create policy editorial_manage on public.editorial_entries for all to authenticated
  using (private.can_manage_media()) with check (private.can_manage_media());
drop policy if exists editorial_delete on public.editorial_entries;
create policy editorial_delete on public.editorial_entries as restrictive for delete to authenticated
  using (state <> 'published' and private.has_role('admin'));

notify pgrst, 'reload schema';
