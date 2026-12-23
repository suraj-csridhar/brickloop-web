-- Rollback for 20261223043436_qa_fixes (QA register, 23 Dec 2026).
-- Puts back the BL-024 submit_lead (mobile required) and the old briefs check, removes the builder master and the sync run note.
-- Email-only enquiries saved after the fix would break the old check: they are kept, and the old check is added NOT VALID,
-- so existing rows stay and new rows must have a mobile again. Listings keep their developer text.
drop trigger if exists projects_builder on public.projects;
drop function if exists private.project_builder();
drop trigger if exists builders_renamed on public.builders;
drop function if exists private.builder_renamed();
alter table public.projects drop column if exists builder_id;
drop table if exists public.builders;
drop function if exists private.builders_before();

alter table public.briefs drop constraint if exists briefs_has_person;
alter table public.briefs add constraint briefs_has_person check (
  user_id is not null or (contact_name is not null and contact_phone is not null and consent_wording is not null)) not valid;
drop index if exists public.briefs_contact_email_idx;

drop function if exists public.note_crm_sync_run(boolean, jsonb);
delete from public.settings where key = 'crm_sync_last_run';

create or replace function public.submit_lead(full_name text, phone text, intent text, consent boolean, consent_wording text,
  project text default null::text, preferred_time text default null::text, message text default null::text,
  details jsonb default '{}'::jsonb, page text default null::text)
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  nm text := btrim(regexp_replace(coalesce(full_name, ''), '\s+', ' ', 'g'));
  digits text := regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g');
  ph text;
  intents constant text[] := array['site_visit', 'callback', 'price', 'shortlist', 'second_opinion'];
  default_msg constant jsonb := '{"site_visit":"Please arrange a site visit.","callback":"Please call me back.",
    "price":"Please send the price details.","shortlist":"Please send me a shortlist.",
    "second_opinion":"Please look at this home with me."}';
  attr_keys constant text[] := array['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
    'gclid', 'fbclid', 'referrer', 'landing_page'];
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
begin
  if not coalesce(consent, false) then raise exception 'consent is needed'; end if;
  if char_length(nm) < 2 or char_length(nm) > 120 then raise exception 'name is needed'; end if;
  if intent is null or not (intent = any (intents)) then raise exception 'unknown request'; end if;
  if digits ~ '^(91|0)?[6-9][0-9]{9}$' then ph := '+91' || right(digits, 10);
  elsif btrim(coalesce(phone, '')) like '+%' and digits ~ '^[1-9][0-9]{10,14}$' then ph := '+' || digits;
  else raise exception 'phone check failed'; end if;
  -- Email is optional. When given it must look like one address.
  if jsonb_typeof(d -> 'email') = 'string' and btrim(d ->> 'email') <> '' then
    em := lower(btrim(d ->> 'email'));
    if char_length(em) > 254 or em !~ '^[a-z0-9._%+''-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$' then
      raise exception 'email check failed';
    end if;
  end if;
  -- A call back is always a phone call. Otherwise WhatsApp or phone, as chosen; pages from before this change sent no choice.
  ch := case when intent = 'callback' then 'phone'
             when d ->> 'contact_channel' = 'whatsapp' then 'whatsapp'
             else 'phone' end::public.contact_channel;
  calls := ch = 'phone' or (jsonb_typeof(d -> 'call_opt_in') = 'boolean' and (d ->> 'call_opt_in')::boolean);
  ver := case when coalesce(d ->> 'consent_version', '') ~ '^[A-Za-z0-9._-]{1,20}$' then d ->> 'consent_version' else 'draft-1' end;
  for k in select jsonb_object_keys(d) loop
    if k = any (array['budget', 'area', 'home', 'timeline', 'unit', 'visit_day', 'open_items', 'property_type', 'configuration'])
       and jsonb_typeof(d -> k) = 'string' and btrim(d ->> k) <> '' then
      extra := extra || jsonb_build_object(k, left(btrim(d ->> k), 200));
    end if;
  end loop;
  if d ->> 'purpose' in ('self_use', 'investment') then extra := extra || jsonb_build_object('purpose', d ->> 'purpose'); end if;
  if jsonb_typeof(d -> 'locations') = 'array' then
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
  -- The same request again: hand back the first reference and save nothing new.
  select b.ref into r from public.briefs b
   where b.contact_phone = ph
     and b.created_at > now() - interval '24 hours'
     and b.status not in ('closed', 'withdrawn')
     and b.payload ->> 'intent' = intent
     and coalesce(b.project_id, '') = coalesce(nullif(project, ''), '')
     and b.contact_channel = ch
     and (b.payload - 'page' - 'attribution') = (pl - 'page' - 'attribution')
   order by b.created_at desc limit 1;
  if r is not null then return r; end if;
  if (select count(*) from public.briefs b where b.contact_phone = ph and b.created_at > now() - interval '10 minutes') >= 3
     or (select count(*) from public.briefs b where b.contact_phone is not null and b.created_at > now() - interval '5 minutes') >= 60 then
    raise exception 'too many requests';
  end if;
  insert into public.briefs (user_id, kind, project_id, payload, contact_channel, contact_time, source,
                             contact_name, contact_phone, consent_wording, consent_version, confidential)
  values (auth.uid(), 'general_enquiry', nullif(project, ''), pl,
          ch, left(nullif(btrim(preferred_time), ''), 80), 'website: ' || intent,
          nm, ph, left(consent_wording, 1000), ver, false)
  returning ref into r;
  return r;
end $function$;
