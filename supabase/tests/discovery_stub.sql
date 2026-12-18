-- Minimal stand-in for the parts of the live Brickloop database that discovery_events_test.sql relies on.
-- For a scratch Postgres only. Never run it against the real project.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema if not exists auth;
create schema if not exists private;
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create type public.app_role as enum ('member', 'partner', 'advisor', 'listings_editor', 'approver', 'admin');
create table public.user_roles (user_id uuid not null, role public.app_role not null, primary key (user_id, role));
create or replace function private.has_role(r public.app_role) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and (role = r or role = 'admin'));
$$;
grant usage on schema public, auth, private to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant execute on function private.has_role(public.app_role) to anon, authenticated;
