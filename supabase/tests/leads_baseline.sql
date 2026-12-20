-- Test fixture for BL-024. Not a migration: never apply this file to Supabase.
-- A small stand-in for Supabase auth, plus briefs, the CRM outbox, settings and the website enquiry functions
-- (submit_lead, briefs_before_insert, briefs_enqueue, enqueue_crm_lead, brief_is_valid), the briefs read policy and
-- the console's advisor_inbox view (briefs half), as they were live in the Brickloop project on 20 Dec 2026
-- (copied with pg_get_functiondef, pg_get_constraintdef and pg_policies). eois keeps only what its CRM trigger reads.
-- Run supabase/migrations/20261220180000_requirement_capture.sql after this file.

create schema if not exists auth;
create schema if not exists private;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;
grant usage on schema auth, private, public to anon, authenticated;

create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated;

create type public.app_role as enum ('member', 'partner', 'advisor', 'listings_editor', 'approver', 'admin');
create type public.brief_kind as enum ('general_enquiry', 'second_opinion', 'requirements', 'hni_bulk', 'landowner', 'developer_mandate',
  'broker_referral', 'commercial_owner', 'tenant_requirement', 'virtual_tour', 'interior_advisory');
create type public.brief_status as enum ('received', 'in_review', 'needs_info', 'matched', 'closed', 'withdrawn');
create type public.contact_channel as enum ('phone', 'whatsapp', 'email');
create type public.outbox_state as enum ('held', 'pending', 'sending', 'delivered', 'failed', 'uncertain', 'duplicate');

create table public.user_roles (user_id uuid not null references auth.users(id) on delete cascade, role public.app_role not null,
  primary key (user_id, role));
create table public.user_deactivations (user_id uuid primary key references auth.users(id) on delete cascade);
create table public.profiles (id uuid primary key references auth.users(id) on delete cascade, full_name text, phone text);
create table public.projects (id text primary key, name text, listing_state text default 'published', accepts_enquiries boolean default true);
create table public.settings (key text primary key, value jsonb not null, updated_by uuid, updated_at timestamptz not null default now());
insert into public.settings values ('crm_delivery', '"held"');
create table public.outbox (id bigint generated always as identity primary key, topic text not null default 'crm.lead',
  source_table text not null, source_id uuid not null, idempotency_key text not null unique, payload jsonb not null,
  state public.outbox_state not null default 'held', duplicate_of bigint references public.outbox(id), attempts int not null default 0,
  next_attempt_at timestamptz not null default now(), last_error text, delivered_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());

-- ===== Live definitions, 20 Dec 2026 =====
CREATE OR REPLACE FUNCTION private.is_active(uid uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$ select not exists (select 1 from public.user_deactivations where user_id = uid) $function$;
CREATE OR REPLACE FUNCTION private.has_role(r app_role)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.user_roles
     where user_id = auth.uid()
       and (role = 'admin'
            or (role = r and r <> 'approver')
            or (r in ('advisor', 'listings_editor') and role in ('advisor', 'listings_editor'))))
     and private.is_active(auth.uid());
$function$;
CREATE OR REPLACE FUNCTION private.is_staff()
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select exists (select 1 from public.user_roles
                  where user_id = auth.uid() and role in ('advisor', 'listings_editor', 'admin'))
     and private.is_active(auth.uid());
$function$;
CREATE OR REPLACE FUNCTION private.advises(assignee uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$ select coalesce(assignee = auth.uid(), false) and private.has_role('advisor'); $function$;
grant execute on function private.has_role(public.app_role), private.is_staff(), private.is_active(uuid), private.advises(uuid) to anon, authenticated;

CREATE OR REPLACE FUNCTION public.brief_required_keys(k brief_kind)
 RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path TO ''
AS $function$
  select case k
    when 'general_enquiry'    then array['message']
    when 'second_opinion'     then array['projects']
    when 'requirements'       then array['budget', 'localities', 'configuration', 'possession_by']
    else array[]::text[]
  end;
$function$;
CREATE OR REPLACE FUNCTION public.brief_is_valid(k brief_kind, p jsonb)
 RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO ''
AS $function$
  select jsonb_typeof(p) = 'object'
     and octet_length(p::text) < 12000
     and not exists (
       select 1 from unnest(public.brief_required_keys(k)) as req(key)
       where p -> req.key is null
          or jsonb_typeof(p -> req.key) = 'null'
          or (jsonb_typeof(p -> req.key) = 'string' and btrim(p ->> req.key) = '')
          or p -> req.key = '[]'::jsonb);
$function$;

create table public.briefs (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique default ('BL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  user_id uuid default auth.uid() references auth.users(id) on delete cascade,
  kind public.brief_kind not null,
  project_id text references public.projects(id),
  payload jsonb not null default '{}'::jsonb,
  contact_channel public.contact_channel not null,
  contact_time text check (char_length(contact_time) <= 80),
  source text not null default 'website' check (char_length(source) <= 60),
  status public.brief_status not null default 'received',
  assigned_advisor uuid references auth.users(id),
  confidential boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  contact_name text check (char_length(contact_name) >= 2 and char_length(contact_name) <= 120),
  contact_phone text check (contact_phone ~ '^\+[0-9]{11,15}$'),
  consent_wording text check (char_length(consent_wording) >= 10 and char_length(consent_wording) <= 1000),
  consent_version text check (char_length(consent_version) <= 20),
  constraint brief_payload_valid check (public.brief_is_valid(kind, payload)),
  constraint briefs_has_person check (user_id is not null or (contact_name is not null and contact_phone is not null and consent_wording is not null)));
create index briefs_contact_phone_idx on public.briefs (contact_phone, created_at desc) where contact_phone is not null;
alter table public.briefs enable row level security;
create policy briefs_create on public.briefs for insert to authenticated with check (true);
create policy briefs_read on public.briefs for select using (
  (user_id = (select auth.uid())) or private.advises(assigned_advisor) or private.has_role('admin'::app_role));
grant select, insert on public.briefs to authenticated;

create table public.eois (id uuid primary key default gen_random_uuid(), ref text not null default 'EOI-1', user_id uuid,
  project_id text, eoi_type text, contact_channel public.contact_channel not null default 'phone');

CREATE OR REPLACE FUNCTION public.briefs_before_insert()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if auth.uid() is not null and not private.is_staff() then
    if new.user_id is distinct from auth.uid() then raise exception 'records can only be created for yourself'; end if;
    new.status := 'received';
    new.assigned_advisor := null;
    new.source := left(coalesce(nullif(new.source, ''), 'website'), 60);
  end if;
  if new.project_id is not null and not exists (
      select 1 from public.projects
      where id = new.project_id and listing_state = 'published' and accepts_enquiries) then
    raise exception 'this project is not taking enquiries';
  end if;
  new.created_at := now();
  new.updated_at := now();
  return new;
end $function$;
create trigger briefs_before_insert before insert on public.briefs for each row execute function public.briefs_before_insert();

CREATE OR REPLACE FUNCTION public.enqueue_crm_lead(src text, src_id uuid, uid uuid, lead_kind text, proj text, channel text, notes text, lead_name text DEFAULT NULL::text, lead_phone text DEFAULT NULL::text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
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
      'lead_name', nm, 'phone', ph, 'email', coalesce(u_email, ''), 'property_interest', lead_kind,
      'project', coalesce(proj, ''), 'preferred_contact', channel, 'notes', left(coalesce(notes, ''), 1500),
      'lead_source', 'Brickloop Website', 'brickloop_user', uid),
    case when dup is not null then 'duplicate'::public.outbox_state
         when mode = 'on' then 'pending'::public.outbox_state
         else 'held'::public.outbox_state end,
    dup)
  on conflict (idempotency_key) do nothing;
end $function$;
revoke all on function public.enqueue_crm_lead(text, uuid, uuid, text, text, text, text, text, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.briefs_enqueue()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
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
create trigger briefs_enqueue after insert on public.briefs for each row execute function public.briefs_enqueue();

CREATE OR REPLACE FUNCTION public.eois_enqueue()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  perform public.enqueue_crm_lead('eois', new.id, new.user_id, 'eoi', new.project_id,
    new.contact_channel::text, 'Brickloop ref ' || new.ref || ', EOI type ' || new.eoi_type);
  return new;
end $function$;
create trigger eois_enqueue after insert on public.eois for each row execute function public.eois_enqueue();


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
grant execute on function public.submit_lead(text, text, text, boolean, text, text, text, text, jsonb, text) to anon, authenticated;

create view public.advisor_inbox with (security_invoker = true) as
 select b.id, b.ref, 'brief'::text as item, b.kind::text as kind, b.project_id, pr.name as project_name, b.source, b.status::text as status,
    b.contact_channel::text as contact_channel, b.contact_time, b.assigned_advisor, b.user_id,
    coalesce(p.full_name, b.contact_name) as full_name, coalesce(p.phone, b.contact_phone) as phone,
    null::text as eoi_type, null::text as developer_receipt, b.payload, b.created_at, b.updated_at
   from public.briefs b left join public.profiles p on p.id = b.user_id left join public.projects pr on pr.id = b.project_id;
grant select on public.advisor_inbox, public.profiles, public.projects to authenticated;
