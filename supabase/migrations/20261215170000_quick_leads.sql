-- Quick leads: a visitor can ask for a site visit, a call back, price details or a shortlist
-- with only a name and a mobile number. No account and no email step.
-- The lead is a brief with no user; the team console shows it like any other enquiry.

alter table public.briefs alter column user_id drop not null;
alter table public.briefs
  add column contact_name text check (char_length(contact_name) between 2 and 120),
  add column contact_phone text check (contact_phone ~ '^\+[0-9]{11,15}$'),
  add column consent_wording text check (char_length(consent_wording) between 10 and 1000),
  add column consent_version text check (char_length(consent_version) <= 20),
  add constraint briefs_has_person check (
    user_id is not null or (contact_name is not null and contact_phone is not null and consent_wording is not null));
create index briefs_contact_phone_idx on public.briefs (contact_phone, created_at desc) where contact_phone is not null;

-- The CRM queue takes the name and number from the lead when there is no account behind it.
drop function public.enqueue_crm_lead(text, uuid, uuid, text, text, text, text);
create function public.enqueue_crm_lead(src text, src_id uuid, uid uuid, lead_kind text,
                                        proj text, channel text, notes text,
                                        lead_name text default null, lead_phone text default null) returns void
language plpgsql security definer set search_path = '' as $$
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
  -- A repeat from the same person about the same thing within a day is held as a duplicate,
  -- so the advisor sees one lead, not two.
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
end $$;
revoke all on function public.enqueue_crm_lead(text, uuid, uuid, text, text, text, text, text, text) from public, anon, authenticated;

create or replace function public.briefs_enqueue() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Only the ref and kind go to the CRM; confidential answers stay in Brickloop's database.
  perform public.enqueue_crm_lead('briefs', new.id, new.user_id,
    coalesce(new.payload ->> 'intent', new.kind::text), new.project_id,
    new.contact_channel::text, 'Brickloop ref ' || new.ref ||
    case when new.confidential then ' (confidential brief, open in the Brickloop console)'
         else ': ' || coalesce(new.payload ->> 'message', '') end,
    new.contact_name, new.contact_phone);
  return new;
end $$;

-- The one way a visitor sends a quick lead. Checks everything itself; the table stays closed to direct inserts.
create function public.submit_lead(full_name text, phone text, intent text, consent boolean, consent_wording text,
                                   project text default null, preferred_time text default null, message text default null,
                                   details jsonb default '{}'::jsonb, page text default null) returns text
language plpgsql security definer set search_path = '' as $$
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
begin
  if not coalesce(consent, false) then raise exception 'consent is needed'; end if;
  if char_length(nm) < 2 or char_length(nm) > 120 then raise exception 'name is needed'; end if;
  if intent is null or not (intent = any (intents)) then raise exception 'unknown request'; end if;
  -- Indian mobiles: 10 digits starting 6 to 9, with or without 91 or 0 in front. Others: + and 11 to 15 digits.
  if digits ~ '^(91|0)?[6-9][0-9]{9}$' then ph := '+91' || right(digits, 10);
  elsif btrim(coalesce(phone, '')) like '+%' and digits ~ '^[1-9][0-9]{10,14}$' then ph := '+' || digits;
  else raise exception 'phone check failed'; end if;
  -- Keep out floods: a few a number every ten minutes, and a ceiling for everyone.
  if (select count(*) from public.briefs b where b.contact_phone = ph and b.created_at > now() - interval '10 minutes') >= 3
     or (select count(*) from public.briefs b where b.contact_phone is not null and b.created_at > now() - interval '5 minutes') >= 60 then
    raise exception 'too many requests';
  end if;
  -- Only short known answers are kept from the form's extra questions.
  for k in select jsonb_object_keys(coalesce(details, '{}'::jsonb)) loop
    if k = any (array['budget', 'area', 'home', 'timeline', 'unit', 'visit_day', 'open_items']) and jsonb_typeof(details -> k) = 'string' then
      extra := extra || jsonb_build_object(k, left(details ->> k, 200));
    end if;
  end loop;
  insert into public.briefs (user_id, kind, project_id, payload, contact_channel, contact_time, source,
                             contact_name, contact_phone, consent_wording, consent_version, confidential)
  values (auth.uid(), 'general_enquiry', nullif(project, ''),
          extra || jsonb_build_object('intent', intent,
                                      'message', left(coalesce(nullif(btrim(message), ''), default_msg ->> intent), 1000),
                                      'page', left(coalesce(page, ''), 120)),
          'phone', left(nullif(btrim(preferred_time), ''), 80), 'website: ' || intent,
          nm, ph, left(consent_wording, 1000), 'draft-1', false)
  returning ref into r;
  return r;
end $$;
revoke all on function public.submit_lead(text, text, text, boolean, text, text, text, text, jsonb, text) from public;
grant execute on function public.submit_lead(text, text, text, boolean, text, text, text, text, jsonb, text) to anon, authenticated;

-- The console shows the lead's own name and number when there is no account behind it.
create or replace view public.advisor_inbox with (security_invoker = true) as
  select b.id, b.ref, 'brief'::text as item, b.kind::text as kind, b.project_id, pr.name as project_name,
         b.source, b.status::text as status, b.contact_channel::text as contact_channel, b.contact_time,
         b.assigned_advisor, b.user_id, coalesce(p.full_name, b.contact_name) as full_name,
         coalesce(p.phone, b.contact_phone) as phone, null::text as eoi_type,
         null::text as developer_receipt, b.payload, b.created_at, b.updated_at
    from public.briefs b
    left join public.profiles p on p.id = b.user_id
    left join public.projects pr on pr.id = b.project_id
  union all
  select e.id, e.ref, 'eoi', 'eoi', e.project_id, pr.name, 'website', e.status::text,
         e.contact_channel::text, null, e.assigned_advisor, e.user_id, p.full_name, p.phone,
         e.eoi_type, e.developer_receipt, '{}'::jsonb, e.created_at, e.updated_at
    from public.eois e
    left join public.profiles p on p.id = e.user_id
    left join public.projects pr on pr.id = e.project_id;
