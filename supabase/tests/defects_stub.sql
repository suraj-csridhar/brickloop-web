-- Test fixture for 20270101170000_defect_resolution.sql. Not a migration: never apply this file to Supabase.
-- A stand-in for Supabase auth, and the parts of projects, listing_media, briefs and eois the migration reads, with
-- private.has_role, private.is_staff, public.audit_row and the projects guard and listing media guard as live on
-- 1 Jan 2027 (copied with pg_get_functiondef; the guards keep only the branches these tests reach).
create schema if not exists auth;
create schema if not exists private;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
end $$;
grant usage on schema auth, private, public to anon, authenticated;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select case when auth.uid() is null then 'anon' else 'authenticated' end $$;
grant execute on function auth.uid(), auth.role() to anon, authenticated;
create type public.app_role as enum ('member', 'partner', 'advisor', 'listings_editor', 'approver', 'admin');
create type public.listing_state as enum ('draft', 'in_review', 'published', 'delisted');
create type public.sales_stage as enum ('pre_launch', 'new_launch', 'under_construction', 'ready_to_move');
create type public.media_kind as enum ('photo', 'brochure', 'render', 'floor_plan', 'brickloop_render');
create type public.eoi_status as enum ('registered', 'sent_to_developer', 'verified', 'receipt_confirmed', 'readiness_call_done', 'launch_day', 'closed', 'not_interested', 'withdrawn');
create type public.contact_channel as enum ('phone', 'whatsapp', 'email');
create table public.user_roles (user_id uuid not null references auth.users(id) on delete cascade, role public.app_role not null, primary key (user_id, role));
create function private.is_active(u uuid) returns boolean language sql stable as $$ select u is not null $$;
create or replace function private.has_role(r public.app_role) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid()
       and (role = 'admin' or (role = r and r <> 'approver') or (r in ('advisor', 'listings_editor') and role in ('advisor', 'listings_editor'))))
     and private.is_active(auth.uid()); $$;
create or replace function private.is_staff() returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role in ('advisor', 'listings_editor', 'admin'))
     and private.is_active(auth.uid()); $$;
create table public.audit_log (id bigint generated always as identity primary key, at timestamptz not null default now(), actor uuid,
  action text, table_name text, row_id text, before jsonb, after jsonb);
create or replace function public.audit_row() returns trigger language plpgsql security definer set search_path to '' as $$
declare b jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end; a jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' and b is not distinct from a then return new; end if;
  insert into public.audit_log (actor, action, table_name, row_id, before, after)
  values (auth.uid(), lower(tg_op), tg_table_name, coalesce(a ->> 'id', b ->> 'id'), b, a);
  return coalesce(new, old);
end $$;
create table public.projects (id text primary key, name text not null, developer text, locality text, micro_market text,
  home_type text not null default 'apartment', configuration text, price_label text, construction_status text, possession text,
  rera_number text, checked_on date, sources jsonb not null default '[]', is_sample boolean not null default false,
  listing_state public.listing_state not null default 'draft', accepts_enquiries boolean not null default true,
  eoi_open boolean not null default false, eoi_route text, sales_stage public.sales_stage,
  created_by uuid, updated_by uuid, published_by uuid, published_at timestamptz, updated_at timestamptz);
create table public.listing_media (id uuid primary key default gen_random_uuid(), project_id text not null references public.projects(id) on delete cascade,
  kind public.media_kind not null, path text not null, position integer not null default 0, created_by uuid,
  review_state text not null default 'pending', reviewed_by uuid, reviewed_at timestamptz, updated_at timestamptz not null default now());
create table public.briefs (id uuid primary key default gen_random_uuid(), ref text, project_id text, payload jsonb not null default '{}',
  created_at timestamptz not null default now());
create table public.eois (id uuid primary key default gen_random_uuid(), ref text not null default 'EOI-1', user_id uuid, project_id text references public.projects(id),
  eoi_type text, contact_channel public.contact_channel, status public.eoi_status not null default 'registered', developer_receipt text,
  assigned_advisor uuid, withdrawn_at timestamptz, created_at timestamptz, updated_at timestamptz);
CREATE OR REPLACE FUNCTION public.projects_guard()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if auth.uid() is null and auth.role() <> 'service_role' and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'sign in required';
  end if;
  if tg_op = 'INSERT' then
    if auth.uid() is not null and not private.has_role('listings_editor') then
      raise exception 'not allowed to create listings';
    end if;
    new.created_by := coalesce(new.created_by, auth.uid());
  end if;
  if new.listing_state in ('published', 'delisted')
     and (tg_op = 'INSERT' or old.listing_state is distinct from new.listing_state)
     and auth.uid() is not null and not private.has_role('approver') then
    raise exception 'only an approver or admin can publish or delist';
  end if;
  if new.listing_state = 'published' and (tg_op = 'INSERT' or old.listing_state <> 'published') then
    if not new.is_sample and (new.checked_on is null or jsonb_array_length(new.sources) = 0) then
      raise exception 'a listing needs sources and a checked-on date before it is published';
    end if;
    new.published_by := auth.uid();
    new.published_at := now();
  end if;
  if new.listing_state = 'delisted' then new.eoi_open := false; end if;
  if new.eoi_open and new.sales_stage not in ('pre_launch', 'new_launch') then
    if tg_op = 'UPDATE' and old.eoi_open and old.sales_stage in ('pre_launch', 'new_launch')
       and old.sales_stage is distinct from new.sales_stage then
      new.eoi_open := false;
    else
      raise exception 'EOIs are only for pre-launch and new-launch projects';
    end if;
  end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.listing_media_guard()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare boss constant boolean := private.has_role('admin');
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    if boss then new.review_state := 'approved'; new.reviewed_by := auth.uid(); new.reviewed_at := now();
    else new.review_state := 'pending'; new.reviewed_by := null; new.reviewed_at := null; end if;
  else
    if (new.review_state, new.reviewed_by, new.reviewed_at) is distinct from (old.review_state, old.reviewed_by, old.reviewed_at) then
      if not boss then raise exception 'only a Super Admin can approve or reject media'; end if;
      new.reviewed_by := auth.uid(); new.reviewed_at := now();
    end if;
  end if;
  new.updated_at := now();
  return new;
end $function$;

create trigger projects_guard before insert or update on public.projects for each row execute function public.projects_guard();
create trigger projects_audit after insert or update or delete on public.projects for each row execute function public.audit_row();
create trigger listing_media_guard before insert or update on public.listing_media for each row execute function public.listing_media_guard();
create or replace function public.eois_before_insert() returns trigger language plpgsql security definer set search_path to '' as $$
declare route text;
begin
  select eoi_route into route from public.projects where id = new.project_id and listing_state = 'published' and eoi_open and accepts_enquiries;
  if not found then raise exception 'this project is not taking EOIs'; end if;
  new.eoi_type := coalesce(nullif(new.eoi_type, ''), route, 'Standard');
  return new;
end $$;
create trigger eois_before_insert before insert on public.eois for each row execute function public.eois_before_insert();
alter table public.projects enable row level security;
create policy projects_read on public.projects for select using (listing_state = 'published' or private.has_role('listings_editor'));
create policy projects_edit on public.projects for update using (private.has_role('listings_editor') or private.has_role('approver')) with check (true);
create policy projects_add on public.projects for insert with check (private.has_role('listings_editor'));
revoke all on public.projects from anon, authenticated;
grant select (id, name, listing_state, possession, sales_stage, is_sample, home_type, eoi_open) on public.projects to anon, authenticated;
grant insert (id, name, home_type, sales_stage, possession, rera_number, checked_on, sources, is_sample, listing_state),
      update (name, listing_state, sales_stage, possession, rera_number, home_type) on public.projects to authenticated;
grant select, insert, update on public.listing_media, public.audit_log to authenticated;
grant usage on sequence public.audit_log_id_seq to authenticated;
