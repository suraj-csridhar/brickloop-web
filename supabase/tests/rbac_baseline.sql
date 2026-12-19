-- Test fixture for BL-017. Not a migration: never apply this file to Supabase.
-- A small stand-in for the Supabase auth schema, plus the role, people and enquiry objects exactly as they
-- were live in the Brickloop project on 19 Dec 2026 (copied with pg_get_functiondef and pg_policies).
-- The early migrations (phase1_core, phase1_queue_and_rls, phase1_actions, admin_panel) are only in the
-- live database, so this file is the reviewable copy of the parts BL-017 changes.

create schema if not exists auth;
create schema if not exists private;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;
grant usage on schema auth, private, public to anon, authenticated;

-- Supabase auth stand-in: auth.uid() reads the signed-in user from the request, as in Supabase.
create table auth.users (
  id uuid primary key default gen_random_uuid(), email text, email_confirmed_at timestamptz,
  banned_until timestamptz, created_at timestamptz not null default now(), last_sign_in_at timestamptz);
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade);
create table auth.refresh_tokens (id bigserial primary key, token text, user_id varchar(255), revoked boolean default false,
  session_id uuid references auth.sessions(id) on delete cascade);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated;

create type public.app_role as enum ('member', 'partner', 'advisor', 'listings_editor', 'approver', 'admin');
create type public.brief_status as enum ('received', 'in_review', 'needs_info', 'matched', 'closed', 'withdrawn');
create type public.eoi_status as enum ('registered', 'sent_to_developer', 'verified', 'receipt_confirmed', 'readiness_call_done', 'launch_day', 'closed', 'not_interested', 'withdrawn');

create table public.profiles (id uuid primary key references auth.users(id) on delete cascade, full_name text check (char_length(full_name) <= 120),
  phone text check (phone ~ '^\+?[0-9 ]{8,16}$'), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.user_roles (user_id uuid not null references auth.users(id) on delete cascade, role public.app_role not null,
  granted_by uuid references auth.users(id), granted_at timestamptz not null default now(), primary key (user_id, role));
create table public.pending_roles (email text not null, role public.app_role not null, added_by uuid default auth.uid() references auth.users(id) on delete set null,
  added_at timestamptz not null default now(), primary key (email, role), check (role <> 'member'),
  check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254));
create table public.audit_log (id bigint generated always as identity primary key, at timestamptz not null default now(), actor uuid,
  action text not null, table_name text not null, row_id text, before jsonb, after jsonb);
-- Enquiry tables trimmed to the columns the access rules use.
create table public.briefs (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id), assigned_advisor uuid references auth.users(id),
  status public.brief_status not null default 'received', updated_at timestamptz not null default now());
create table public.eois (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id), assigned_advisor uuid references auth.users(id),
  status public.eoi_status not null default 'registered', developer_receipt text, withdrawn_at timestamptz, updated_at timestamptz not null default now());
create table public.enquiry_events (id bigint generated always as identity primary key, brief_id uuid references public.briefs(id), eoi_id uuid references public.eois(id),
  kind text not null, detail text, visible_to_client boolean not null default false, at timestamptz not null default now());

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.pending_roles enable row level security;
alter table public.audit_log enable row level security;
alter table public.briefs enable row level security;
alter table public.eois enable row level security;
alter table public.enquiry_events enable row level security;
grant select on public.profiles, public.user_roles, public.pending_roles, public.audit_log, public.briefs, public.eois, public.enquiry_events to authenticated;
grant update (full_name, phone, updated_at) on public.profiles to authenticated;

-- ===== Live definitions, 19 Dec 2026 =====
CREATE OR REPLACE FUNCTION private.has_role(r app_role)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and (role = r or role = 'admin'));
$function$;

CREATE OR REPLACE FUNCTION private.is_staff()
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role in ('advisor', 'listings_editor', 'approver', 'admin'));
$function$;

CREATE OR REPLACE FUNCTION private.can_see_user(uid uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select uid = auth.uid()
      or private.has_role('admin')
      or exists (select 1 from public.briefs where user_id = uid and assigned_advisor = auth.uid())
      or exists (select 1 from public.eois where user_id = uid and assigned_advisor = auth.uid());
$function$;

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

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  insert into public.user_roles (user_id, role) values (new.id, 'member') on conflict do nothing;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.apply_pending_roles()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if new.email_confirmed_at is not null and new.email is not null then
    insert into public.user_roles (user_id, role, granted_by)
      select new.id, p.role, p.added_by from public.pending_roles p where p.email = lower(new.email)
      on conflict do nothing;
    delete from public.pending_roles where email = lower(new.email);
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.grant_role(target uuid, r app_role)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if not private.has_role('admin') then raise exception 'only an admin can change roles'; end if;
  insert into public.user_roles (user_id, role, granted_by) values (target, r, auth.uid())
  on conflict do nothing;
end $function$;

CREATE OR REPLACE FUNCTION public.revoke_role(target uuid, r app_role)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if not private.has_role('admin') then raise exception 'only an admin can change roles'; end if;
  if r = 'member' then raise exception 'everyone keeps the member role'; end if;
  if r = 'admin' and target = auth.uid() then raise exception 'you cannot remove your own admin role'; end if;
  if r = 'admin' and (select count(*) from public.user_roles where role = 'admin') <= 1 then
    raise exception 'Brickloop needs at least one admin';
  end if;
  delete from public.user_roles where user_id = target and role = r;
end $function$;

CREATE OR REPLACE FUNCTION public.admin_add_person(person_email text, r app_role)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare
  em text := lower(btrim(coalesce(person_email, '')));
  uid uuid;
begin
  if not private.has_role('admin') then raise exception 'only an admin can change roles'; end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(em) > 254 then raise exception 'email check failed'; end if;
  if r = 'member' then raise exception 'everyone is a member already'; end if;
  select u.id into uid from auth.users u where lower(u.email) = em and u.email_confirmed_at is not null limit 1;
  if uid is not null then
    insert into public.user_roles (user_id, role, granted_by) values (uid, r, auth.uid()) on conflict do nothing;
    return 'granted';
  end if;
  insert into public.pending_roles (email, role) values (em, r) on conflict do nothing;
  return 'waiting';
end $function$;

CREATE OR REPLACE FUNCTION public.admin_cancel_pending(person_email text, r app_role)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if not private.has_role('admin') then raise exception 'only an admin can change roles'; end if;
  delete from public.pending_roles where email = lower(btrim(person_email)) and role = r;
end $function$;

CREATE OR REPLACE FUNCTION public.admin_users()
 RETURNS TABLE(id uuid, email text, full_name text, phone text, created_at timestamp with time zone, last_sign_in_at timestamp with time zone, roles text[])
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if not private.has_role('admin') then raise exception 'only an admin can see this'; end if;
  return query
    select u.id, u.email::text, p.full_name, p.phone, u.created_at, u.last_sign_in_at,
           coalesce((select array_agg(r.role::text order by r.role) from public.user_roles r where r.user_id = u.id), '{}')
    from auth.users u left join public.profiles p on p.id = u.id
    order by u.created_at desc
    limit 2000;
end $function$;

CREATE OR REPLACE FUNCTION public.assign_enquiry(item uuid, advisor uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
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
end $function$;

CREATE OR REPLACE FUNCTION public.log_enquiry_event(item uuid, event_kind text, note text, tell_client boolean DEFAULT false)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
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
end $function$;

CREATE OR REPLACE FUNCTION public.set_brief_status(brief uuid, new_status brief_status, note text DEFAULT NULL::text, tell_client boolean DEFAULT false)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  update public.briefs set status = new_status, updated_at = now()
   where id = brief and (assigned_advisor = auth.uid() or private.has_role('admin'));
  if not found then raise exception 'not allowed'; end if;
  insert into public.enquiry_events (brief_id, kind, detail, visible_to_client)
  values (brief, 'status', new_status::text || coalesce(': ' || left(note, 1500), ''), tell_client);
end $function$;

CREATE OR REPLACE FUNCTION public.set_eoi_status(eoi uuid, new_status eoi_status, receipt text DEFAULT NULL::text, note text DEFAULT NULL::text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  update public.eois set status = new_status,
         developer_receipt = coalesce(receipt, developer_receipt),
         withdrawn_at = case when new_status in ('withdrawn', 'not_interested') then now() else withdrawn_at end,
         updated_at = now()
   where id = eoi and (assigned_advisor = auth.uid() or private.has_role('admin'));
  if not found then raise exception 'not allowed'; end if;
  insert into public.enquiry_events (eoi_id, kind, detail, visible_to_client)
  values (eoi, 'status',
          new_status::text || case when new_status = 'not_interested'
            then ': We have closed this EOI and will not contact you about it again.'
            else coalesce(': ' || left(note, 1500), '') end,
          true);
end $function$;

-- Function grants as live: authenticated only.
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('public', 'private') and p.prorettype <> 'trigger'::regtype loop
    execute format('revoke execute on function %s from public', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;

create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
create trigger on_auth_user_confirmed after insert or update on auth.users for each row execute function public.apply_pending_roles();
create trigger user_roles_audit after insert or delete on public.user_roles for each row execute function public.audit_row();
create trigger pending_roles_audit after insert or delete on public.pending_roles for each row execute function public.audit_row();

create policy roles_read on public.user_roles for select to authenticated using ((user_id = (select auth.uid())) or private.has_role('admin'));
create policy pending_roles_admin on public.pending_roles for select to authenticated using (private.has_role('admin'));
create policy audit_read on public.audit_log for select to authenticated using (private.has_role('admin'));
create policy profiles_read on public.profiles for select to authenticated using (private.can_see_user(id));
create policy profiles_update_own on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy briefs_read on public.briefs for select to authenticated using
  ((user_id = (select auth.uid())) or (assigned_advisor = (select auth.uid())) or private.has_role('admin'));
create policy eois_read on public.eois for select to authenticated using
  ((user_id = (select auth.uid())) or (assigned_advisor = (select auth.uid())) or private.has_role('admin'));
create policy events_read on public.enquiry_events for select to authenticated using
  (private.has_role('admin')
   or exists (select 1 from public.briefs b where b.id = enquiry_events.brief_id
              and (b.assigned_advisor = (select auth.uid()) or (b.user_id = (select auth.uid()) and enquiry_events.visible_to_client)))
   or exists (select 1 from public.eois e where e.id = enquiry_events.eoi_id
              and (e.assigned_advisor = (select auth.uid()) or (e.user_id = (select auth.uid()) and enquiry_events.visible_to_client))));
