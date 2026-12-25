-- Test fixture for BL-030. Not a migration: never apply this file to Supabase.
-- A small stand-in for Supabase auth and storage, with the parts of projects, project_changes, listing_media, briefs and the
-- CRM queue that the BL-030 migration touches. briefs_before_insert, briefs_has_person and review_project_change are copied
-- from the live Brickloop project as read on 25 Dec 2026 (pg_get_functiondef). briefs_enqueue is a stand-in that writes one
-- queue row per brief, as the live one does through enqueue_crm_lead.

create schema if not exists auth;
create schema if not exists private;
create schema if not exists storage;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;
grant usage on schema auth, private, public, storage to anon, authenticated, service_role;

create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon') $$;
grant execute on function auth.uid(), auth.role() to anon, authenticated, service_role;

create type public.app_role as enum ('member', 'partner', 'advisor', 'listings_editor', 'approver', 'admin');
create type public.listing_state as enum ('draft', 'in_review', 'published', 'delisted');
create type public.sales_stage as enum ('pre_launch', 'new_launch', 'under_construction', 'ready_to_move');
create type public.change_state as enum ('submitted', 'approved', 'rejected');
create type public.media_kind as enum ('photo', 'brochure', 'render', 'floor_plan');
create type public.brief_kind as enum ('general_enquiry', 'second_opinion', 'requirements');
create type public.brief_status as enum ('received', 'in_review', 'needs_info', 'matched', 'closed');
create type public.contact_channel as enum ('whatsapp', 'phone', 'email');

create table public.user_roles (user_id uuid not null references auth.users (id) on delete cascade, role public.app_role not null,
  primary key (user_id, role));
create function private.is_active(u uuid) returns boolean language sql stable as $$ select u is not null $$;
create function private.has_role(r public.app_role) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid()
    and (role = 'admin' or (role = r and r <> 'approver') or (r in ('advisor', 'listings_editor') and role in ('advisor', 'listings_editor'))))
$$;
create function private.is_staff() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role in ('advisor', 'listings_editor', 'approver', 'admin')) $$;
grant execute on all functions in schema private to anon, authenticated, service_role;

create table public.projects (
  id text primary key, name text not null, home_type text not null default 'apartment',
  listing_state public.listing_state not null default 'draft', accepts_enquiries boolean not null default true,
  is_sample boolean not null default false, sales_stage public.sales_stage not null default 'under_construction',
  price_label text, price_from_inr bigint, all_in_from_inr bigint, all_in_note text, availability text,
  construction_status text, possession text, checked_on date, sources jsonb not null default '[]',
  updated_at timestamptz not null default now());
grant select, update on public.projects to authenticated;

create table public.project_changes (id uuid primary key default gen_random_uuid(), project_id text references public.projects (id),
  proposed jsonb not null, reason text, state public.change_state not null default 'submitted',
  reviewed_by uuid, reviewed_at timestamptz, review_note text);

create table public.listing_media (id uuid primary key default gen_random_uuid(), project_id text not null references public.projects (id),
  kind public.media_kind not null, path text not null, file_name text, bytes bigint, position int not null default 0,
  review_state text not null default 'pending', updated_at timestamptz not null default now());

create table public.briefs (
  id uuid primary key default gen_random_uuid(),
  ref text not null default ('BL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  user_id uuid default auth.uid(), kind public.brief_kind not null, project_id text, payload jsonb not null default '{}',
  contact_channel public.contact_channel not null, contact_time text, source text not null default 'website',
  status public.brief_status not null default 'received', assigned_advisor uuid, confidential boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  contact_name text, contact_phone text, consent_wording text, consent_version text);
alter table public.briefs add constraint briefs_has_person check (
  user_id is not null
  or (consent_wording is not null
      and (contact_name is not null or payload ->> 'intent' = 'second_opinion')
      and (contact_phone is not null or nullif(btrim(payload ->> 'email'), '') is not null)));

create table public.outbox (id bigint generated always as identity primary key, source_table text, source_id uuid, idempotency_key text unique);

create function public.briefs_before_insert() returns trigger language plpgsql security definer set search_path to '' as $function$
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

-- Stand-in for the live briefs_enqueue: one CRM queue row per brief
create function public.briefs_enqueue() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  insert into public.outbox (source_table, source_id, idempotency_key) values ('briefs', new.id, 'briefs:' || new.id);
  return new;
end $$;
create trigger briefs_enqueue after insert on public.briefs for each row execute function public.briefs_enqueue();

create table storage.buckets (id text primary key, public boolean not null default false);
insert into storage.buckets values ('listing-images', true), ('listing-brochures', true), ('brief-files', false);

-- The live review_project_change before BL-030
create function public.review_project_change(change uuid, approve boolean, note text default null::text)
 returns void language plpgsql security definer set search_path to '' as $function$
declare c public.project_changes; why text := left(nullif(btrim(coalesce(note, '')), ''), 500);
begin
  if not private.has_role('approver') then raise exception 'only an approver or admin can review'; end if;
  select * into c from public.project_changes where id = change and state = 'submitted' for update;
  if not found then raise exception 'nothing to review'; end if;
  if not approve and why is null then raise exception 'Say why the change is not approved.'; end if;
  if approve then
    update public.projects set
      possession         = coalesce(c.proposed ->> 'possession', possession),
      checked_on         = coalesce((c.proposed ->> 'checked_on')::date, checked_on)
    where id = c.project_id;
  end if;
  update public.project_changes set state = case when approve then 'approved'::public.change_state else 'rejected'::public.change_state end,
         reviewed_by = auth.uid(), reviewed_at = now(), review_note = why
   where id = change;
end $function$;

-- The live listings as read on 25 Dec 2026, plus a few edge cases
insert into public.projects (id, name, home_type, listing_state, sales_stage, possession, is_sample) values
  ('p01', 'Raintree Court', 'apartment', 'published', 'under_construction', 'Possession Dec 2028', true),
  ('p02', 'Cubbon Row', 'rowvilla', 'published', 'ready_to_move', 'Occupancy certificate received', true),
  ('p04', 'Gulmohar Plots', 'plot', 'published', 'ready_to_move', '', true),
  ('p07', 'Basavanagudi Lane', 'apartment', 'published', 'new_launch', 'Possession Dec 2029', true),
  ('qa', 'QA draft', 'apartment', 'draft', 'under_construction', null, true),
  ('odd1', 'Odd text one', 'apartment', 'draft', 'under_construction', 'Possession December 2028', false),
  ('odd2', 'Odd text two', 'apartment', 'draft', 'under_construction', 'Possession by Q3 2029', false),
  ('odd3', 'Odd text three', 'villa', 'draft', 'ready_to_move', 'Ready', false),
  ('plot2', 'Plot with text', 'plot', 'draft', 'under_construction', 'Possession Mar 2027', false),
  ('shut', 'Not taking enquiries', 'apartment', 'published', 'under_construction', 'Possession Jan 2030', false);
update public.projects set accepts_enquiries = false where id = 'shut';

-- As on Supabase: the service role reads and writes every table and is not held by row rules
alter role service_role bypassrls;
grant all on all tables in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
