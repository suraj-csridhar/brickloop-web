-- BL-024: requirement-based lead capture. Reuses public.briefs, submit_lead and the CRM outbox; no new table.
-- 1. submit_lead (same arguments, so pages already open keep working) now also accepts, inside details:
--    email (optional, checked), purpose (self_use or investment), locations (a list of up to 8 areas),
--    property_type and configuration (short texts), and attribution (the campaign a visit came from:
--    utm_source, utm_medium, utm_campaign, utm_term, utm_content, gclid, fbclid, referrer, landing_page).
--    Anything else in details is still dropped.
-- 2. The same request sent again from the same mobile within 24 hours (same kind, home, answers and way to reach)
--    is not saved twice: the first request's reference comes back instead. Checked before the rate limit, so
--    a second tap on Send never reads as "too many requests".
-- 3. The CRM outbox entry (for BL-025) gets the email, a structured "requirement" and the "attribution",
--    and the CRM notes get a one-line summary of the requirement. Confidential briefs still send no detail.
-- Access is unchanged: briefs stay readable by the client who sent them, the Sales person assigned and Super Admin.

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

-- The CRM outbox entry. Two new optional arguments, so the function is replaced, not overloaded.
drop function if exists public.enqueue_crm_lead(text, uuid, uuid, text, text, text, text, text, text);
create function public.enqueue_crm_lead(src text, src_id uuid, uid uuid, lead_kind text, proj text, channel text, notes text,
  lead_name text default null::text, lead_phone text default null::text, lead_email text default null::text,
  lead_extra jsonb default null::jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  p public.profiles;
  u_email text;
  dup bigint;
  ikey text := src || ':' || src_id;
  mode text;
  nm text;
  ph text;
  x jsonb := case when jsonb_typeof(lead_extra) = 'object' then lead_extra else '{}'::jsonb end;
begin
  select * into p from public.profiles where id = uid;
  select email into u_email from auth.users where id = uid;
  nm := coalesce(nullif(p.full_name, ''), lead_name, '');
  ph := coalesce(nullif(p.phone, ''), lead_phone, '');
  select s.value #>> '{}' into mode from public.settings s where s.key = 'crm_delivery';
  select o.id into dup from public.outbox o
   where o.state <> 'duplicate'
     and o.created_at > now() - interval '24 hours'
     and (case when uid is not null then o.payload ->> 'brickloop_user' = uid::text
               else o.payload ->> 'phone' = ph end)
     and o.payload ->> 'property_interest' = lead_kind
     and coalesce(o.payload ->> 'project', '') = coalesce(proj, '')
   order by o.id limit 1;
  insert into public.outbox (source_table, source_id, idempotency_key, payload, state, duplicate_of)
  values (src, src_id, ikey,
    jsonb_build_object(
      'lead_name', nm,
      'phone', ph,
      'email', coalesce(u_email, nullif(lead_email, ''), ''),
      'property_interest', lead_kind,
      'project', coalesce(proj, ''),
      'preferred_contact', channel,
      'notes', left(coalesce(notes, ''), 1500),
      'lead_source', 'Brickloop Website',
      'brickloop_user', uid)
    || case when jsonb_typeof(x -> 'requirement') = 'object' and x -> 'requirement' <> '{}'::jsonb
            then jsonb_build_object('requirement', x -> 'requirement') else '{}'::jsonb end
    || case when jsonb_typeof(x -> 'attribution') = 'object' and x -> 'attribution' <> '{}'::jsonb
            then jsonb_build_object('attribution', x -> 'attribution') else '{}'::jsonb end,
    case when dup is not null then 'duplicate'::public.outbox_state
         when mode = 'on' then 'pending'::public.outbox_state
         else 'held'::public.outbox_state end,
    dup)
  on conflict (idempotency_key) do nothing;
end $function$;
revoke all on function public.enqueue_crm_lead(text, uuid, uuid, text, text, text, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.enqueue_crm_lead(text, uuid, uuid, text, text, text, text, text, text, text, jsonb) to service_role;

-- New briefs: the requirement as a short line in the CRM notes and as structured fields in the outbox.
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
begin
  if not new.confidential then
    req := jsonb_strip_nulls(jsonb_build_object(
      'purpose', pl -> 'purpose', 'locations', pl -> 'locations', 'area', pl -> 'area',
      'property_type', pl -> 'property_type', 'configuration', pl -> 'configuration', 'home', pl -> 'home',
      'budget', pl -> 'budget', 'timeline', pl -> 'timeline'));
    summary := concat_ws(' · ',
      case pl ->> 'purpose' when 'self_use' then 'Buying to live in' when 'investment' then 'Buying as an investment' end,
      'Budget: ' || (pl ->> 'budget'),
      'Areas: ' || nullif(concat_ws(', ', (select string_agg(x, ', ') from jsonb_array_elements_text(
                      case when jsonb_typeof(pl -> 'locations') = 'array' then pl -> 'locations' else '[]' end) as t(x)), pl ->> 'area'), ''),
      'Type: ' || (pl ->> 'property_type'),
      'Size: ' || (pl ->> 'configuration'),
      'Home: ' || (pl ->> 'home'),
      'Buying: ' || (pl ->> 'timeline'));
  end if;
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
    case when new.confidential then null
         else jsonb_build_object('requirement', req, 'attribution', coalesce(pl -> 'attribution', '{}'::jsonb)) end);
  return new;
end $function$;

-- The duplicate check looks up recent requests by mobile; briefs_contact_phone_idx already covers it.
notify pgrst, 'reload schema';
