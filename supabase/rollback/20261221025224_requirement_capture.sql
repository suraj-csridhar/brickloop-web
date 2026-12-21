-- Undo BL-024: put submit_lead, enqueue_crm_lead and briefs_enqueue back as they were on 20 Dec 2026 (copied from the live project).
-- Requests already saved keep their email, purpose, areas and campaign fields inside the payload; the console still shows them.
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
  extra jsonb := '{}'::jsonb;
  k text;
  r text;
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
  if (select count(*) from public.briefs b where b.contact_phone = ph and b.created_at > now() - interval '10 minutes') >= 3
     or (select count(*) from public.briefs b where b.contact_phone is not null and b.created_at > now() - interval '5 minutes') >= 60 then
    raise exception 'too many requests';
  end if;
  ch := case when intent = 'callback' then 'phone'
             when d ->> 'contact_channel' = 'whatsapp' then 'whatsapp'
             else 'phone' end::public.contact_channel;
  calls := ch = 'phone' or (jsonb_typeof(d -> 'call_opt_in') = 'boolean' and (d ->> 'call_opt_in')::boolean);
  ver := case when coalesce(d ->> 'consent_version', '') ~ '^[A-Za-z0-9._-]{1,20}$' then d ->> 'consent_version' else 'draft-1' end;
  for k in select jsonb_object_keys(d) loop
    if k = any (array['budget', 'area', 'home', 'timeline', 'unit', 'visit_day', 'open_items']) and jsonb_typeof(d -> k) = 'string' then
      extra := extra || jsonb_build_object(k, left(d ->> k, 200));
    end if;
  end loop;
  insert into public.briefs (user_id, kind, project_id, payload, contact_channel, contact_time, source,
                             contact_name, contact_phone, consent_wording, consent_version, confidential)
  values (auth.uid(), 'general_enquiry', nullif(project, ''),
          extra || jsonb_build_object('intent', intent,
                                      'message', left(coalesce(nullif(btrim(message), ''), default_msg ->> intent), 1000),
                                      'page', left(coalesce(page, ''), 120),
                                      'call_opt_in', calls),
          ch, left(nullif(btrim(preferred_time), ''), 80), 'website: ' || intent,
          nm, ph, left(consent_wording, 1000), ver, false)
  returning ref into r;
  return r;
end $function$;

-- briefs_enqueue first, so nothing calls the 11-argument version once it is gone.
create or replace function public.briefs_enqueue()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  perform public.enqueue_crm_lead('briefs', new.id, new.user_id,
    coalesce(new.payload ->> 'intent', new.kind::text), new.project_id,
    new.contact_channel::text, 'Brickloop ref ' || new.ref ||
    case when new.confidential then ' (confidential brief, open in the Brickloop console)'
         else ': ' || coalesce(new.payload ->> 'message', '') end ||
    case when new.payload ->> 'call_opt_in' = 'true' then ' · Calls allowed'
         when new.payload ->> 'call_opt_in' = 'false' then ' · No calls: WhatsApp only'
         else '' end,
    new.contact_name, new.contact_phone);
  return new;
end $function$;

drop function if exists public.enqueue_crm_lead(text, uuid, uuid, text, text, text, text, text, text, text, jsonb);
create function public.enqueue_crm_lead(src text, src_id uuid, uid uuid, lead_kind text, proj text, channel text, notes text,
  lead_name text default null::text, lead_phone text default null::text)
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
      'email', coalesce(u_email, ''),
      'property_interest', lead_kind,
      'project', coalesce(proj, ''),
      'preferred_contact', channel,
      'notes', left(coalesce(notes, ''), 1500),
      'lead_source', 'Brickloop Website',
      'brickloop_user', uid),
    case when dup is not null then 'duplicate'::public.outbox_state
         when mode = 'on' then 'pending'::public.outbox_state
         else 'held'::public.outbox_state end,
    dup)
  on conflict (idempotency_key) do nothing;
end $function$;
revoke all on function public.enqueue_crm_lead(text, uuid, uuid, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.enqueue_crm_lead(text, uuid, uuid, text, text, text, text, text, text) to service_role;
notify pgrst, 'reload schema';
