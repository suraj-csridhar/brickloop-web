-- Test fixture for the 23 Dec QA fixes. Not a migration: never apply this file to Supabase.
-- Run after leads_baseline.sql and 20261221025224_requirement_capture.sql: adds what BL-025 and the QA fixes read
-- (consents, audit log, outbox read policy, the projects developer column, audit_row and private.is_active as live).

alter table public.eois add column created_at timestamptz not null default now();
grant usage on schema public, private, auth to service_role;
create type public.consent_purpose as enum ('contact_phone', 'contact_whatsapp', 'contact_email', 'share_with_developer', 'updates');
create table public.consents (id bigint generated always as identity primary key, user_id uuid default auth.uid(), purpose public.consent_purpose not null,
  granted boolean not null, wording text, wording_version text, created_at timestamptz not null default now());
create table public.audit_log (id bigint generated always as identity primary key, at timestamptz not null default now(), actor uuid,
  action text, table_name text, row_id text, before jsonb, after jsonb);
alter table public.outbox enable row level security;
create policy outbox_admin on public.outbox for select to authenticated using (private.has_role('admin'::app_role));
grant select on public.outbox to authenticated;
create or replace function public.set_crm_delivery(mode text) returns void language plpgsql security definer set search_path to '' as $f$
begin
  if not private.has_role('admin') then raise exception 'only an admin can change delivery'; end if;
  update public.settings set value = to_jsonb(mode) where key = 'crm_delivery';
end $f$;
create or replace function public.claim_outbox(batch integer default 10) returns setof public.outbox language sql security definer set search_path to '' as $f$
  update public.outbox o set state = 'sending', attempts = o.attempts + 1, updated_at = now()
   where o.id in (select id from public.outbox where state = 'pending' and next_attempt_at <= now() order by id limit greatest(1, least(batch, 50)) for update skip locked)
  returning o.*; $f$;
create function public.finish_outbox(item bigint, outcome text, err text default null) returns void language plpgsql security definer set search_path to '' as $f$
begin update public.outbox set state = 'failed' where id = item; end $f$;
create or replace function public.retry_delivery(item bigint) returns void language plpgsql security definer set search_path to '' as $f$
begin if not private.has_role('admin') then raise exception 'only an admin can retry'; end if; end $f$;
grant execute on function public.retry_delivery(bigint), public.set_crm_delivery(text) to authenticated;
alter table public.projects add column developer text, add column updated_at timestamptz;
grant select (id, name, developer, listing_state) on public.projects to anon;
grant insert (id, name, developer, listing_state), update (name, developer) on public.projects to authenticated;
alter table public.projects enable row level security;
create policy projects_read on public.projects for select using (true);
create policy projects_create on public.projects for insert to authenticated with check (private.has_role('listings_editor'::app_role));
create policy projects_edit on public.projects for update to authenticated using (private.has_role('listings_editor'::app_role)) with check (true);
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
create trigger projects_audit after insert or update or delete on public.projects for each row execute function public.audit_row();
