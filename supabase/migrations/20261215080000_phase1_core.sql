-- Brickloop phase 1: accounts, roles, listings, briefs, EOIs, consent, CRM outbox, audit.
-- Security model: row-level security on every table. Members change their own records only
-- through the functions at the bottom of this file, so staff-only columns can never be set
-- from the browser. Roles live in user_roles and are granted only by an admin.

set check_function_bodies = off;

-- Helper functions used by the security rules live here, out of reach of the public API.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------- types
create type public.app_role as enum ('member', 'partner', 'advisor', 'listings_editor', 'approver', 'admin');
create type public.listing_state as enum ('draft', 'in_review', 'published', 'delisted');
create type public.brief_kind as enum (
  'general_enquiry', 'second_opinion', 'requirements', 'hni_bulk', 'landowner',
  'developer_mandate', 'broker_referral', 'commercial_owner', 'tenant_requirement',
  'virtual_tour', 'interior_advisory');
create type public.brief_status as enum ('received', 'in_review', 'needs_info', 'matched', 'closed', 'withdrawn');
create type public.eoi_status as enum ('registered', 'sent_to_developer', 'receipt_confirmed', 'closed', 'withdrawn');
create type public.contact_channel as enum ('phone', 'whatsapp', 'email');
create type public.consent_purpose as enum ('contact_phone', 'contact_whatsapp', 'contact_email', 'share_with_developer', 'updates');
create type public.change_state as enum ('submitted', 'approved', 'rejected');
create type public.outbox_state as enum ('held', 'pending', 'sending', 'delivered', 'failed', 'uncertain', 'duplicate');

-- ---------------------------------------------------------------- people and roles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text check (char_length(full_name) <= 120),
  phone text check (phone ~ '^\+?[0-9 ]{8,16}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.app_role not null,
  granted_by uuid references auth.users (id),
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

-- True when the signed-in user holds the role. Admin holds every role.
create function private.has_role(r public.app_role) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and (role = r or role = 'admin'));
$$;

create function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role in ('advisor', 'listings_editor', 'approver', 'admin'));
$$;

-- New sign-ups get a profile and the member role.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  insert into public.user_roles (user_id, role) values (new.id, 'member') on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- audit log
create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  action text not null,
  table_name text not null,
  row_id text,
  before jsonb,
  after jsonb
);

-- Generic audit trigger. Optional trigger arguments list the only columns to keep,
-- so confidential brief contents never land in the log.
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
  if tg_op = 'UPDATE' and b is not distinct from a then
    return new;
  end if;
  insert into public.audit_log (actor, action, table_name, row_id, before, after)
  values (auth.uid(), lower(tg_op), tg_table_name,
          coalesce(a ->> 'id', b ->> 'id', a ->> 'user_id', b ->> 'user_id'), b, a);
  return coalesce(new, old);
end $$;

-- ---------------------------------------------------------------- listings
create table public.projects (
  id text primary key check (id ~ '^[a-z0-9-]{2,60}$'),
  name text not null check (char_length(name) between 2 and 120),
  developer text not null,
  locality text not null,
  micro_market text not null,
  home_type text not null,
  configuration text,
  price_label text,
  price_from_inr bigint check (price_from_inr > 0),
  all_in_from_inr bigint check (all_in_from_inr > 0),
  all_in_note text,
  carpet_sqft_min integer check (carpet_sqft_min > 0),
  carpet_sqft_max integer check (carpet_sqft_max >= carpet_sqft_min),
  construction_status text,
  possession text,
  availability text,
  suits text,
  caution text,
  sources jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array'),
  images jsonb not null default '[]'::jsonb check (jsonb_typeof(images) = 'array'),
  checked_on date,
  rera_number text,
  is_sample boolean not null default false,
  listing_state public.listing_state not null default 'draft',
  accepts_enquiries boolean not null default true,
  eoi_open boolean not null default false,
  eoi_route text,
  delist_reason text,
  created_by uuid default auth.uid(),
  updated_by uuid,
  published_by uuid,
  published_at timestamptz,
  delisted_by uuid,
  delisted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Who may move a listing between states. Admins can list (create and publish) and delist
-- directly; approvers can publish and delist; listings editors work on drafts only.
create function public.projects_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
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
    -- Delisting removes the project from discovery and stops new enquiries and EOIs.
    -- Existing briefs and EOIs are kept untouched.
    new.accepts_enquiries := false;
    new.eoi_open := false;
    new.delisted_by := auth.uid();
    new.delisted_at := now();
  end if;

  if new.listing_state <> 'published' then
    new.eoi_open := false;
  end if;

  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
create trigger projects_guard before insert or update on public.projects
  for each row execute function public.projects_guard();
create trigger projects_audit after insert or update or delete on public.projects
  for each row execute function public.audit_row();

-- Price or availability changes proposed by listings staff, applied by an approver or admin.
create table public.project_changes (
  id uuid primary key default gen_random_uuid(),
  project_id text not null references public.projects (id) on delete cascade,
  proposed jsonb not null check (jsonb_typeof(proposed) = 'object' and octet_length(proposed::text) < 8000),
  reason text check (char_length(reason) <= 1000),
  state public.change_state not null default 'submitted',
  submitted_by uuid not null default auth.uid(),
  submitted_at timestamptz not null default now(),
  reviewed_by uuid,
  reviewed_at timestamptz
);
create trigger project_changes_audit after insert or update on public.project_changes
  for each row execute function public.audit_row();

-- ---------------------------------------------------------------- shortlist
create table public.shortlist_items (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id text not null references public.projects (id) on delete cascade,
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  primary key (user_id, project_id)
);

-- ---------------------------------------------------------------- briefs (every persona form)
-- Required answers for each kind of brief. Kept in one place so a new persona is one line.
create function public.brief_required_keys(k public.brief_kind) returns text[]
language sql immutable set search_path = '' as $$
  select case k
    when 'general_enquiry'    then array['message']
    when 'second_opinion'     then array['projects']
    when 'requirements'       then array['budget', 'localities', 'configuration', 'possession_by']
    when 'hni_bulk'           then array['capital_range', 'locations', 'unit_mix']
    when 'landowner'          then array['relationship', 'locality', 'extent', 'objective']
    when 'developer_mandate'  then array['locations', 'acreage', 'asset_type', 'deal_structure']
    when 'broker_referral'    then array['referral_type', 'summary']
    when 'commercial_owner'   then array['location', 'area', 'frontage', 'access', 'delivery_status']
    when 'tenant_requirement' then array['catchment', 'area', 'frontage', 'parking', 'budget', 'handover_by']
    when 'virtual_tour'       then array['project_name', 'spaces', 'launch_date']
    when 'interior_advisory'  then array['home_type', 'possession_date', 'budget', 'priorities']
  end;
$$;

create function public.brief_is_valid(k public.brief_kind, p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'object'
     and octet_length(p::text) < 12000
     and not exists (
       select 1 from unnest(public.brief_required_keys(k)) as req(key)
       where p -> req.key is null
          or jsonb_typeof(p -> req.key) = 'null'
          or (jsonb_typeof(p -> req.key) = 'string' and btrim(p ->> req.key) = '')
          or p -> req.key = '[]'::jsonb);
$$;

create table public.briefs (
  id uuid primary key default gen_random_uuid(),
  ref text unique not null default ('BL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind public.brief_kind not null,
  project_id text references public.projects (id),
  payload jsonb not null default '{}'::jsonb,
  contact_channel public.contact_channel not null,
  contact_time text check (char_length(contact_time) <= 80),
  source text not null default 'website' check (char_length(source) <= 60),
  status public.brief_status not null default 'received',
  assigned_advisor uuid references auth.users (id),
  confidential boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint brief_payload_valid check (public.brief_is_valid(kind, payload))
);
create index briefs_user_idx on public.briefs (user_id, created_at desc);
create index briefs_advisor_idx on public.briefs (assigned_advisor, status);

-- Members can only create a fresh brief. Staff fields are always reset on insert.
create function public.briefs_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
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
end $$;
create trigger briefs_before_insert before insert on public.briefs
  for each row execute function public.briefs_before_insert();
create trigger briefs_audit after insert or update on public.briefs
  for each row execute function public.audit_row('id', 'kind', 'project_id', 'status', 'assigned_advisor', 'source');

-- ---------------------------------------------------------------- EOIs
create table public.eois (
  id uuid primary key default gen_random_uuid(),
  ref text unique not null default ('EOI-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id text not null references public.projects (id),
  eoi_type text not null check (char_length(eoi_type) <= 80),
  contact_channel public.contact_channel not null,
  status public.eoi_status not null default 'registered',
  developer_receipt text not null default 'not_sent'
    check (developer_receipt in ('not_sent', 'sent', 'received', 'declined')),
  assigned_advisor uuid references auth.users (id),
  withdrawn_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index eois_one_active on public.eois (user_id, project_id)
  where status not in ('withdrawn', 'closed');

create function public.eois_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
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
end $$;
create trigger eois_before_insert before insert on public.eois
  for each row execute function public.eois_before_insert();
create trigger eois_audit after insert or update on public.eois
  for each row execute function public.audit_row('id', 'project_id', 'eoi_type', 'status', 'developer_receipt', 'assigned_advisor');

-- ---------------------------------------------------------------- consent (append only)
create table public.consents (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  purpose public.consent_purpose not null,
  granted boolean not null,
  wording text not null check (char_length(wording) between 10 and 1000),
  wording_version text not null check (char_length(wording_version) <= 20),
  created_at timestamptz not null default now()
);
create index consents_user_idx on public.consents (user_id, purpose, created_at desc);

create function public.consents_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and new.user_id is distinct from auth.uid() then
    raise exception 'records can only be created for yourself';
  end if;
  new.created_at := now();
  return new;
end $$;
create trigger consents_before_insert before insert on public.consents
  for each row execute function public.consents_before_insert();

create view public.current_consents with (security_invoker = true) as
  select distinct on (user_id, purpose) user_id, purpose, granted, wording_version, created_at
  from public.consents order by user_id, purpose, created_at desc;

-- ---------------------------------------------------------------- status timeline
create table public.enquiry_events (
  id bigint generated always as identity primary key,
  brief_id uuid references public.briefs (id) on delete cascade,
  eoi_id uuid references public.eois (id) on delete cascade,
  actor uuid default auth.uid(),
  kind text not null check (kind in ('status', 'note', 'visit', 'follow_up', 'withdrawal', 'assignment')),
  detail text check (char_length(detail) <= 2000),
  visible_to_client boolean not null default false,
  at timestamptz not null default now(),
  check ((brief_id is null) <> (eoi_id is null))
);
create index enquiry_events_brief_idx on public.enquiry_events (brief_id, at);
create index enquiry_events_eoi_idx on public.enquiry_events (eoi_id, at);

-- ---------------------------------------------------------------- CRM delivery queue
create table public.outbox (
  id bigint generated always as identity primary key,
  topic text not null default 'crm.lead',
  source_table text not null,
  source_id uuid not null,
  idempotency_key text not null unique,
  payload jsonb not null,
  state public.outbox_state not null default 'held',
  duplicate_of bigint references public.outbox (id),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index outbox_due_idx on public.outbox (state, next_attempt_at);

-- Queue switch. While 'held', leads wait in the queue and nothing is sent to the CRM.
create table public.settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
insert into public.settings (key, value) values ('crm_delivery', '"held"');

create function public.enqueue_crm_lead(src text, src_id uuid, uid uuid, lead_kind text,
                                        proj text, channel text, notes text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles;
  u_email text;
  dup bigint;
  ikey text := src || ':' || src_id;
  mode text;
begin
  select * into p from public.profiles where id = uid;
  select email into u_email from auth.users where id = uid;
  select s.value #>> '{}' into mode from public.settings s where s.key = 'crm_delivery';
  -- A repeat from the same person about the same thing within a day is held as a duplicate,
  -- so the advisor sees one lead, not two.
  select o.id into dup from public.outbox o
   where o.state <> 'duplicate'
     and o.created_at > now() - interval '24 hours'
     and o.payload ->> 'brickloop_user' = uid::text
     and o.payload ->> 'property_interest' = lead_kind
     and coalesce(o.payload ->> 'project', '') = coalesce(proj, '')
   order by o.id limit 1;
  insert into public.outbox (source_table, source_id, idempotency_key, payload, state, duplicate_of)
  values (src, src_id, ikey,
    jsonb_build_object(
      'lead_name', coalesce(p.full_name, ''),
      'phone', coalesce(p.phone, ''),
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

create function public.briefs_enqueue() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Only the ref and kind go to the CRM; confidential answers stay in Brickloop's database.
  perform public.enqueue_crm_lead('briefs', new.id, new.user_id, new.kind::text, new.project_id,
    new.contact_channel::text, 'Brickloop ref ' || new.ref ||
    case when new.confidential then ' (confidential brief, open in the Brickloop console)'
         else ': ' || coalesce(new.payload ->> 'message', '') end);
  return new;
end $$;
create trigger briefs_enqueue after insert on public.briefs
  for each row execute function public.briefs_enqueue();

create function public.eois_enqueue() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.enqueue_crm_lead('eois', new.id, new.user_id, 'eoi', new.project_id,
    new.contact_channel::text, 'Brickloop ref ' || new.ref || ', EOI type ' || new.eoi_type);
  return new;
end $$;
create trigger eois_enqueue after insert on public.eois
  for each row execute function public.eois_enqueue();

-- ---------------------------------------------------------------- views for the team console
create view public.advisor_inbox with (security_invoker = true) as
  select b.id, b.ref, 'brief'::text as item, b.kind::text as kind, b.project_id, pr.name as project_name,
         b.source, b.status::text as status, b.contact_channel::text as contact_channel, b.contact_time,
         b.assigned_advisor, b.user_id, p.full_name, p.phone, null::text as eoi_type,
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

-- ---------------------------------------------------------------- indexes on foreign keys
create index user_roles_granted_by_idx on public.user_roles (granted_by);
create index project_changes_project_idx on public.project_changes (project_id);
create index shortlist_items_project_idx on public.shortlist_items (project_id);
create index briefs_project_idx on public.briefs (project_id);
create index eois_user_idx on public.eois (user_id, created_at desc);
create index eois_project_idx on public.eois (project_id);
create index eois_advisor_idx on public.eois (assigned_advisor, status);
create index outbox_duplicate_idx on public.outbox (duplicate_of);

-- ---------------------------------------------------------------- row-level security
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.audit_log enable row level security;
alter table public.projects enable row level security;
alter table public.project_changes enable row level security;
alter table public.shortlist_items enable row level security;
alter table public.briefs enable row level security;
alter table public.eois enable row level security;
alter table public.consents enable row level security;
alter table public.enquiry_events enable row level security;
alter table public.outbox enable row level security;
alter table public.settings enable row level security;

-- An advisor may see a person's details only while that person has an enquiry assigned to them.
create function private.can_see_user(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select uid = auth.uid()
      or private.has_role('admin')
      or exists (select 1 from public.briefs where user_id = uid and assigned_advisor = auth.uid())
      or exists (select 1 from public.eois where user_id = uid and assigned_advisor = auth.uid());
$$;

create policy profiles_read on public.profiles for select to authenticated using (private.can_see_user(id));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy roles_read on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or private.has_role('admin'));

create policy audit_read on public.audit_log for select to authenticated using (private.has_role('admin'));

create policy projects_public on public.projects for select to anon, authenticated
  using (listing_state = 'published');
create policy projects_staff_read on public.projects for select to authenticated
  using (private.has_role('listings_editor') or private.has_role('approver') or private.has_role('advisor'));
create policy projects_create on public.projects for insert to authenticated
  with check (private.has_role('listings_editor'));
create policy projects_edit_drafts on public.projects for update to authenticated
  using (private.has_role('listings_editor') and listing_state in ('draft', 'in_review'))
  with check (private.has_role('listings_editor'));
create policy projects_edit_any on public.projects for update to authenticated
  using (private.has_role('approver')) with check (private.has_role('approver'));

create policy changes_read on public.project_changes for select to authenticated
  using (private.has_role('listings_editor') or private.has_role('approver'));
create policy changes_submit on public.project_changes for insert to authenticated
  with check (private.has_role('listings_editor') and submitted_by = (select auth.uid()) and state = 'submitted');

create policy shortlist_read on public.shortlist_items for select to authenticated using (user_id = (select auth.uid()));
create policy shortlist_add on public.shortlist_items for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.projects p where p.id = project_id and p.listing_state = 'published'));
create policy shortlist_note on public.shortlist_items for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy shortlist_remove on public.shortlist_items for delete to authenticated using (user_id = (select auth.uid()));

create policy briefs_read on public.briefs for select to authenticated
  using (user_id = (select auth.uid()) or assigned_advisor = (select auth.uid()) or private.has_role('admin'));
create policy briefs_create on public.briefs for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy eois_read on public.eois for select to authenticated
  using (user_id = (select auth.uid()) or assigned_advisor = (select auth.uid()) or private.has_role('admin'));
create policy eois_create on public.eois for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy consents_read on public.consents for select to authenticated using (private.can_see_user(user_id));
create policy consents_create on public.consents for insert to authenticated with check (user_id = (select auth.uid()));

create policy events_read on public.enquiry_events for select to authenticated using (
  private.has_role('admin')
  or exists (select 1 from public.briefs b where b.id = brief_id
             and (b.assigned_advisor = (select auth.uid()) or (b.user_id = (select auth.uid()) and visible_to_client)))
  or exists (select 1 from public.eois e where e.id = eoi_id
             and (e.assigned_advisor = (select auth.uid()) or (e.user_id = (select auth.uid()) and visible_to_client))));

create policy outbox_admin on public.outbox for select to authenticated using (private.has_role('admin'));
create policy settings_admin on public.settings for select to authenticated using (private.has_role('admin'));

-- Table privileges: nothing beyond what the policies above need.
revoke all on all tables in schema public from anon, authenticated;
grant select on public.projects to anon, authenticated;
grant insert, update on public.projects to authenticated;
grant select, update (full_name, phone, updated_at) on public.profiles to authenticated;
grant select on public.user_roles, public.audit_log, public.outbox, public.settings to authenticated;
grant select, insert on public.project_changes to authenticated;
grant select, insert, delete, update (note) on public.shortlist_items to authenticated;
grant select, insert on public.briefs, public.eois, public.consents to authenticated;
grant select on public.enquiry_events, public.current_consents, public.advisor_inbox to authenticated;

-- ---------------------------------------------------------------- actions (called from the site)
-- Each action checks who is calling, records an event and leaves an audit trail.

create function public.withdraw_brief(brief uuid, reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.briefs set status = 'withdrawn', updated_at = now()
   where id = brief and user_id = auth.uid() and status not in ('withdrawn', 'closed');
  if not found then raise exception 'nothing to withdraw'; end if;
  insert into public.enquiry_events (brief_id, kind, detail, visible_to_client)
  values (brief, 'withdrawal', left(reason, 500), true);
end $$;

create function public.withdraw_eoi(eoi uuid, reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.eois set status = 'withdrawn', withdrawn_at = now(), updated_at = now()
   where id = eoi and user_id = auth.uid() and status not in ('withdrawn', 'closed');
  if not found then raise exception 'nothing to withdraw'; end if;
  insert into public.enquiry_events (eoi_id, kind, detail, visible_to_client)
  values (eoi, 'withdrawal', left(reason, 500), true);
end $$;

create function public.set_brief_status(brief uuid, new_status public.brief_status,
                                        note text default null, tell_client boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.briefs set status = new_status, updated_at = now()
   where id = brief and (assigned_advisor = auth.uid() or private.has_role('admin'));
  if not found then raise exception 'not allowed'; end if;
  insert into public.enquiry_events (brief_id, kind, detail, visible_to_client)
  values (brief, 'status', new_status::text || coalesce(': ' || left(note, 1500), ''), tell_client);
end $$;

create function public.log_enquiry_event(item uuid, event_kind text, note text,
                                         tell_client boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare is_brief boolean;
begin
  if event_kind not in ('note', 'visit', 'follow_up') then raise exception 'unknown event'; end if;
  select true into is_brief from public.briefs
   where id = item and (assigned_advisor = auth.uid() or private.has_role('admin'));
  if found then
    insert into public.enquiry_events (brief_id, kind, detail, visible_to_client)
    values (item, event_kind, left(note, 2000), tell_client);
    return;
  end if;
  perform 1 from public.eois where id = item and (assigned_advisor = auth.uid() or private.has_role('admin'));
  if not found then raise exception 'not allowed'; end if;
  insert into public.enquiry_events (eoi_id, kind, detail, visible_to_client)
  values (item, event_kind, left(note, 2000), tell_client);
end $$;

create function public.set_eoi_status(eoi uuid, new_status public.eoi_status,
                                      receipt text default null, note text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.eois set status = new_status,
         developer_receipt = coalesce(receipt, developer_receipt),
         withdrawn_at = case when new_status = 'withdrawn' then now() else withdrawn_at end,
         updated_at = now()
   where id = eoi and (assigned_advisor = auth.uid() or private.has_role('admin'));
  if not found then raise exception 'not allowed'; end if;
  insert into public.enquiry_events (eoi_id, kind, detail, visible_to_client)
  values (eoi, 'status', new_status::text || coalesce(': ' || left(note, 1500), ''), true);
end $$;

create function public.assign_enquiry(item uuid, advisor uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_role('admin') then raise exception 'only an admin can assign'; end if;
  if not exists (select 1 from public.user_roles where user_id = advisor and role in ('advisor', 'admin')) then
    raise exception 'that person is not an advisor';
  end if;
  update public.briefs set assigned_advisor = advisor, updated_at = now() where id = item;
  if found then
    insert into public.enquiry_events (brief_id, kind, detail) values (item, 'assignment', advisor::text);
    return;
  end if;
  update public.eois set assigned_advisor = advisor, updated_at = now() where id = item;
  if not found then raise exception 'no such enquiry'; end if;
  insert into public.enquiry_events (eoi_id, kind, detail) values (item, 'assignment', advisor::text);
end $$;

create function public.grant_role(target uuid, r public.app_role) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_role('admin') then raise exception 'only an admin can change roles'; end if;
  insert into public.user_roles (user_id, role, granted_by) values (target, r, auth.uid())
  on conflict do nothing;
end $$;

create function public.revoke_role(target uuid, r public.app_role) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_role('admin') then raise exception 'only an admin can change roles'; end if;
  if r = 'admin' and (select count(*) from public.user_roles where role = 'admin') <= 1 then
    raise exception 'Brickloop needs at least one admin';
  end if;
  delete from public.user_roles where user_id = target and role = r;
end $$;

create function public.set_listing_state(project text, new_state public.listing_state,
                                         reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if new_state in ('published', 'delisted') and not private.has_role('approver') then
    raise exception 'only an approver or admin can publish or delist';
  end if;
  if not private.has_role('listings_editor') then raise exception 'not allowed'; end if;
  update public.projects set listing_state = new_state,
         delist_reason = case when new_state = 'delisted' then left(reason, 500) else delist_reason end
   where id = project;
  if not found then raise exception 'no such project'; end if;
end $$;

create function public.review_project_change(change uuid, approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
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
      possession         = coalesce(c.proposed ->> 'possession', possession),
      checked_on         = coalesce((c.proposed ->> 'checked_on')::date, checked_on),
      sources            = coalesce(c.proposed -> 'sources', sources)
    where id = c.project_id;
  end if;
  update public.project_changes set state = case when approve then 'approved'::public.change_state
                                                  else 'rejected'::public.change_state end,
         reviewed_by = auth.uid(), reviewed_at = now()
   where id = change;
end $$;

create function public.retry_delivery(item bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_role('admin') then raise exception 'only an admin can retry'; end if;
  update public.outbox set state = 'pending', next_attempt_at = now(), last_error = null,
         duplicate_of = null, updated_at = now()
   where id = item and state in ('failed', 'uncertain', 'duplicate', 'held');
  if not found then raise exception 'nothing to retry'; end if;
end $$;

create function public.set_crm_delivery(mode text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_role('admin') then raise exception 'only an admin can change delivery'; end if;
  if mode not in ('held', 'on') then raise exception 'mode is held or on'; end if;
  update public.settings set value = to_jsonb(mode), updated_by = auth.uid(), updated_at = now()
   where key = 'crm_delivery';
  insert into public.audit_log (actor, action, table_name, row_id, after)
  values (auth.uid(), 'update', 'settings', 'crm_delivery', to_jsonb(mode));
end $$;

-- Used only by the delivery function, which runs with the service role.
create function public.claim_outbox(batch integer default 10) returns setof public.outbox
language sql security definer set search_path = '' as $$
  update public.outbox o set state = 'sending', attempts = o.attempts + 1, updated_at = now()
   where o.id in (select id from public.outbox
                   where state = 'pending' and next_attempt_at <= now()
                   order by id limit greatest(1, least(batch, 50))
                   for update skip locked)
  returning o.*;
$$;

create function public.finish_outbox(item bigint, outcome text, err text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.outbox set
    state = case outcome
      when 'delivered' then 'delivered'::public.outbox_state
      when 'uncertain' then 'uncertain'::public.outbox_state  -- a timeout may have created the lead; an admin checks before retrying
      when 'retry' then case when attempts >= 6 then 'failed'::public.outbox_state else 'pending'::public.outbox_state end
      else 'failed'::public.outbox_state end,
    next_attempt_at = now() + least(interval '6 hours', interval '1 minute' * power(2, attempts)),
    delivered_at = case when outcome = 'delivered' then now() end,
    last_error = left(err, 300),
    updated_at = now()
  where id = item and state = 'sending';
end $$;

-- Functions: nobody may call any of them unless granted below.
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.has_role(public.app_role), private.is_staff(), private.can_see_user(uuid)
  to authenticated, service_role;
grant execute on function
  public.withdraw_brief(uuid, text), public.withdraw_eoi(uuid, text),
  public.set_brief_status(uuid, public.brief_status, text, boolean),
  public.log_enquiry_event(uuid, text, text, boolean),
  public.set_eoi_status(uuid, public.eoi_status, text, text),
  public.assign_enquiry(uuid, uuid), public.grant_role(uuid, public.app_role),
  public.revoke_role(uuid, public.app_role), public.set_listing_state(text, public.listing_state, text),
  public.review_project_change(uuid, boolean), public.retry_delivery(bigint),
  public.set_crm_delivery(text), public.brief_required_keys(public.brief_kind),
  public.brief_is_valid(public.brief_kind, jsonb)
  to authenticated;
grant execute on function public.claim_outbox(integer), public.finish_outbox(bigint, text, text) to service_role;
