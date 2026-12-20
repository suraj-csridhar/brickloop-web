-- Test fixture for BL-019. Not a migration: never apply this file to Supabase.
-- A small stand-in for Supabase auth, plus projects, project_changes, the enquiry and EOI insert checks,
-- their triggers, functions, grants and policies as they were live in the Brickloop project on 19 Dec 2026
-- (copied with pg_get_functiondef, pg_get_constraintdef and pg_policies). briefs and eois keep only the
-- columns their insert checks read. The Life Profile check trigger is left out; it does not touch listing state.
-- Run supabase/migrations/20261219065355_inventory_lifecycle.sql after this file, as the live database did.

create schema if not exists auth;
create schema if not exists private;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
end $$;
grant usage on schema auth, private, public to anon, authenticated;

create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$
  select case when auth.uid() is null then 'anon' else 'authenticated' end $$;
grant execute on function auth.uid(), auth.role() to anon, authenticated;

create type public.app_role as enum ('member', 'partner', 'advisor', 'listings_editor', 'approver', 'admin');
create type public.listing_state as enum ('draft', 'in_review', 'published', 'delisted');
create type public.sales_stage as enum ('pre_launch', 'new_launch', 'under_construction', 'ready_to_move');
create type public.change_state as enum ('submitted', 'approved', 'rejected');

create table public.user_roles (user_id uuid not null references auth.users(id) on delete cascade, role public.app_role not null,
  primary key (user_id, role));
create table public.user_deactivations (user_id uuid primary key references auth.users(id) on delete cascade);
create table public.audit_log (id bigint generated always as identity primary key, at timestamptz not null default now(), actor uuid,
  action text not null, table_name text not null, row_id text, before jsonb, after jsonb);
alter table public.audit_log enable row level security;
grant select on public.audit_log to authenticated;

create table public.projects (
  id text primary key check (id ~ '^[a-z0-9-]{2,60}$'),
  name text check (char_length(name) >= 2 and char_length(name) <= 120),
  developer text, locality text, micro_market text, home_type text, configuration text, price_label text,
  price_from_inr bigint check (price_from_inr > 0), all_in_from_inr bigint check (all_in_from_inr > 0), all_in_note text,
  carpet_sqft_min integer check (carpet_sqft_min > 0), carpet_sqft_max integer,
  construction_status text, possession text, availability text, suits text, caution text,
  sources jsonb default '[]'::jsonb check (jsonb_typeof(sources) = 'array'),
  images jsonb default '[]'::jsonb check (jsonb_typeof(images) = 'array'),
  checked_on date, rera_number text, is_sample boolean default false,
  listing_state public.listing_state default 'draft', accepts_enquiries boolean default true, eoi_open boolean default false,
  eoi_route text, delist_reason text, created_by uuid default auth.uid(), updated_by uuid, published_by uuid,
  published_at timestamptz, delisted_by uuid, delisted_at timestamptz, created_at timestamptz default now(),
  updated_at timestamptz default now(), sales_stage public.sales_stage default 'under_construction', life_profile jsonb,
  constraint projects_check check (carpet_sqft_max >= carpet_sqft_min),
  constraint projects_eoi_only_before_launch check ((not eoi_open) or (sales_stage = any (array['pre_launch'::public.sales_stage, 'new_launch'::public.sales_stage]))));
alter table public.projects enable row level security;
grant select on public.projects to anon;
grant select, insert, update on public.projects to authenticated;

create table public.project_changes (id uuid default gen_random_uuid() primary key,
  project_id text not null references public.projects(id) on delete cascade,
  proposed jsonb not null check (jsonb_typeof(proposed) = 'object' and octet_length(proposed::text) < 8000),
  reason text check (char_length(reason) <= 1000), state public.change_state default 'submitted' not null,
  submitted_by uuid default auth.uid() not null, submitted_at timestamptz default now() not null,
  reviewed_by uuid, reviewed_at timestamptz);
alter table public.project_changes enable row level security;
grant select, insert on public.project_changes to authenticated;

create table public.briefs (id uuid primary key default gen_random_uuid(), user_id uuid, kind text default 'general_enquiry',
  project_id text references public.projects(id), status text, assigned_advisor uuid, source text,
  created_at timestamptz, updated_at timestamptz);
create table public.eois (id uuid primary key default gen_random_uuid(), user_id uuid, project_id text references public.projects(id),
  eoi_type text, status text, developer_receipt text, assigned_advisor uuid, withdrawn_at timestamptz,
  created_at timestamptz, updated_at timestamptz);

-- ===== Live definitions, 19 Dec 2026 =====
CREATE OR REPLACE FUNCTION private.is_active(uid uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select uid is not null and not exists (select 1 from public.user_deactivations d where d.user_id = uid);
$function$;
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
grant execute on function private.has_role(public.app_role), private.is_staff(), private.is_active(uuid) to anon, authenticated;

CREATE OR REPLACE FUNCTION public.audit_row()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare
  b jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  a jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  keep text[];
begin
  if tg_nargs > 0 then
    keep := tg_argv;
    b := (select jsonb_object_agg(k, v) from jsonb_each(b) as e(k, v) where k = any (keep));
    a := (select jsonb_object_agg(k, v) from jsonb_each(a) as e(k, v) where k = any (keep));
  end if;
  if tg_op = 'UPDATE' and b is not distinct from a then
    return new;
  end if;
  insert into public.audit_log (actor, action, table_name, row_id, before, after)
  values (auth.uid(), lower(tg_op), tg_table_name,
          coalesce(a ->> 'id', b ->> 'id', a ->> 'user_id', b ->> 'user_id'), b, a);
  return coalesce(new, old);
end $function$;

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
    new.delisted_by := null; new.delisted_at := null; new.delist_reason := null;
  end if;

  if new.listing_state = 'delisted' and (tg_op = 'INSERT' or old.listing_state <> 'delisted') then
    new.accepts_enquiries := false;
    new.eoi_open := false;
    new.delisted_by := auth.uid();
    new.delisted_at := now();
  end if;

  if new.listing_state = 'delisted' then
    new.eoi_open := false;
  end if;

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
create trigger projects_guard before insert or update on public.projects for each row execute function public.projects_guard();
create trigger projects_audit after insert or update or delete on public.projects for each row execute function public.audit_row();
create trigger project_changes_audit after insert or update on public.project_changes for each row execute function public.audit_row();

CREATE OR REPLACE FUNCTION public.review_project_change(change uuid, approve boolean)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare c public.project_changes;
begin
  if not private.has_role('approver') then raise exception 'only an approver or admin can review'; end if;
  select * into c from public.project_changes where id = change and state = 'submitted' for update;
  if not found then raise exception 'nothing to review'; end if;
  if approve then
    update public.projects set
      price_label        = coalesce(c.proposed ->> 'price_label', price_label),
      price_from_inr     = coalesce((c.proposed ->> 'price_from_inr')::bigint, price_from_inr),
      all_in_from_inr    = coalesce((c.proposed ->> 'all_in_from_inr')::bigint, all_in_from_inr),
      all_in_note        = coalesce(c.proposed ->> 'all_in_note', all_in_note),
      availability       = coalesce(c.proposed ->> 'availability', availability),
      construction_status= coalesce(c.proposed ->> 'construction_status', construction_status),
      sales_stage        = coalesce((c.proposed ->> 'sales_stage')::public.sales_stage, sales_stage),
      possession         = coalesce(c.proposed ->> 'possession', possession),
      checked_on         = coalesce((c.proposed ->> 'checked_on')::date, checked_on),
      sources            = coalesce(c.proposed -> 'sources', sources)
    where id = c.project_id;
  end if;
  update public.project_changes set state = case when approve then 'approved'::public.change_state
                                                  else 'rejected'::public.change_state end,
         reviewed_by = auth.uid(), reviewed_at = now()
   where id = change;
end $function$;
grant execute on function public.review_project_change(uuid, boolean) to authenticated;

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

CREATE OR REPLACE FUNCTION public.eois_before_insert()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare route text;
begin
  select eoi_route into route from public.projects
   where id = new.project_id and listing_state = 'published' and eoi_open and accepts_enquiries;
  if not found then
    raise exception 'this project is not taking EOIs';
  end if;
  if auth.uid() is not null and not private.is_staff() then
    if new.user_id is distinct from auth.uid() then raise exception 'records can only be created for yourself'; end if;
    new.status := 'registered';
    new.developer_receipt := 'not_sent';
    new.assigned_advisor := null;
    new.withdrawn_at := null;
  end if;
  new.eoi_type := coalesce(nullif(new.eoi_type, ''), route, 'Standard');
  new.created_at := now();
  new.updated_at := now();
  return new;
end $function$;
create trigger eois_before_insert before insert on public.eois for each row execute function public.eois_before_insert();

-- Policies
create policy audit_read on public.audit_log for select to authenticated using (private.has_role('admin'::public.app_role));
create policy changes_read on public.project_changes for select to authenticated
  using (private.has_role('listings_editor'::public.app_role) or private.has_role('approver'::public.app_role));
create policy changes_submit on public.project_changes for insert to authenticated
  with check (private.has_role('listings_editor'::public.app_role) and submitted_by = (select auth.uid()) and state = 'submitted'::public.change_state);
create policy projects_create on public.projects for insert to authenticated with check (private.has_role('listings_editor'::public.app_role));
create policy projects_edit on public.projects for update to authenticated
  using ((private.has_role('listings_editor'::public.app_role) and listing_state = any (array['draft'::public.listing_state, 'in_review'::public.listing_state])) or private.has_role('approver'::public.app_role))
  with check (private.has_role('listings_editor'::public.app_role) or private.has_role('approver'::public.app_role));
create policy projects_read on public.projects for select to authenticated
  using (listing_state = 'published'::public.listing_state or private.has_role('listings_editor'::public.app_role) or private.has_role('approver'::public.app_role) or private.has_role('advisor'::public.app_role));
create policy projects_read_public on public.projects for select to anon using (listing_state = 'published'::public.listing_state);
