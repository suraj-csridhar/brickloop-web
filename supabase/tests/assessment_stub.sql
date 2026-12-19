-- A small stand-in for the Supabase platform and the earlier Brickloop migrations, so the assessment
-- migrations and their tests can run on a scratch Postgres 16. It copies only what the assessment
-- migrations rely on: roles, auth.uid(), user roles, projects, briefs, enquiry events and the audit log.
-- Never run this on the live database.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;

create schema private;
grant usage on schema private to authenticated;

create type public.app_role as enum ('member', 'partner', 'advisor', 'listings_editor', 'approver', 'admin');
create type public.listing_state as enum ('draft', 'in_review', 'published', 'delisted');
create type public.sales_stage as enum ('pre_launch', 'new_launch', 'under_construction', 'ready_to_move');
create type public.brief_kind as enum ('general_enquiry', 'second_opinion', 'requirements', 'hni_bulk', 'landowner', 'developer_mandate',
  'broker_referral', 'commercial_owner', 'tenant_requirement', 'virtual_tour', 'interior_advisory');
create type public.brief_status as enum ('received', 'in_review', 'needs_info', 'matched', 'closed', 'withdrawn');
create type public.contact_channel as enum ('phone', 'whatsapp', 'email');

create table public.user_roles (user_id uuid not null references auth.users (id) on delete cascade, role public.app_role not null,
  granted_by uuid, granted_at timestamptz not null default now(), primary key (user_id, role));
create table public.profiles (id uuid primary key references auth.users (id) on delete cascade, full_name text, phone text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.projects (
  id text primary key, name text not null, developer text not null default 'Example', locality text not null default 'Example',
  micro_market text not null default 'Example', home_type text not null default 'apartment', is_sample boolean not null default false,
  listing_state public.listing_state not null default 'draft', sales_stage public.sales_stage not null default 'under_construction',
  sources jsonb not null default '[]', checked_on date, rera_number text);
create table public.briefs (
  id uuid primary key default gen_random_uuid(), ref text not null default 'BR-' || substr(md5(random()::text), 1, 6),
  user_id uuid references auth.users (id), kind public.brief_kind not null default 'general_enquiry', project_id text,
  payload jsonb not null default '{}', contact_channel public.contact_channel not null default 'phone', source text not null default 'web',
  status public.brief_status not null default 'received', assigned_advisor uuid, confidential boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.enquiry_events (id bigserial primary key, brief_id uuid, eoi_id uuid, actor uuid, kind text not null, detail text,
  visible_to_client boolean not null default false, at timestamptz not null default now());
create table public.audit_log (id bigserial primary key, at timestamptz not null default now(), actor uuid, action text not null,
  table_name text not null, row_id text, before jsonb, after jsonb);

-- Copied from the live definitions
create function private.has_role(r public.app_role) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and (role = r or role = 'admin'));
$$;
create function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role in ('advisor', 'listings_editor', 'approver', 'admin'));
$$;
grant execute on function private.has_role(public.app_role), private.is_staff() to authenticated;
create function public.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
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
  if tg_op = 'UPDATE' and b is not distinct from a then return new; end if;
  insert into public.audit_log (actor, action, table_name, row_id, before, after)
  values (auth.uid(), lower(tg_op), tg_table_name, coalesce(a ->> 'id', b ->> 'id', a ->> 'user_id', b ->> 'user_id'), b, a);
  return coalesce(new, old);
end $$;

alter table public.projects enable row level security;
create policy projects_read on public.projects for select to anon, authenticated using (listing_state = 'published' or private.is_staff());
grant select on public.projects to anon, authenticated;
alter table public.briefs enable row level security;
create policy briefs_read on public.briefs for select to authenticated using (user_id = auth.uid() or private.is_staff());
grant select on public.briefs to authenticated;
grant select on public.user_roles, public.profiles to authenticated;
alter table public.enquiry_events enable row level security;
create policy events_read on public.enquiry_events for select to authenticated using (
  private.is_staff() or (visible_to_client and exists (select 1 from public.briefs b where b.id = brief_id and b.user_id = auth.uid())));
grant select on public.enquiry_events to authenticated;
