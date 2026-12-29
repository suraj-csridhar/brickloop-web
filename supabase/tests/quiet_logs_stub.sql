-- Test fixture for 20261229120000_quiet_logs.sql. Not a migration: never apply this file to Supabase.
-- The settings table, its audit trigger and note_crm_sync_run as live on 29 Dec 2026, and a stand-in for pg_cron
-- (cron.job, cron.job_run_details, cron.schedule and cron.unschedule with the same signatures as pg_cron 1.6).
create schema if not exists private;
create schema if not exists cron;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table public.audit_log (id bigint generated always as identity primary key, at timestamptz not null default now(), actor uuid,
  action text not null, table_name text not null, row_id text, before jsonb, after jsonb);
create table public.settings (key text primary key, value jsonb not null, updated_by uuid, updated_at timestamptz not null default now());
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
CREATE TRIGGER settings_audit AFTER INSERT OR UPDATE ON public.settings FOR EACH ROW EXECUTE FUNCTION audit_row();
insert into public.settings (key, value) values ('crm_delivery', '"on"'), ('crm_sync_last_run', '{}');
CREATE OR REPLACE FUNCTION public.note_crm_sync_run(configured boolean, counts jsonb DEFAULT '{}'::jsonb)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  update public.settings
     set value = jsonb_build_object('at', now(), 'configured', coalesce(configured, false),
                                    'counts', case when jsonb_typeof(counts) = 'object' then counts else '{}'::jsonb end),
         updated_at = now()
   where key = 'crm_sync_last_run';
end $function$;
create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text);
create table cron.job_run_details (runid bigserial primary key, jobid bigint, status text, start_time timestamptz, end_time timestamptz);
create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $$
  insert into cron.job (jobname, schedule, command) values (job_name, schedule, command)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
create function cron.unschedule(job_name text) returns boolean language sql as $$ delete from cron.job where jobname = job_name returning true $$;
insert into cron.job (jobname, schedule, command) values ('brickloop-crm-sync', '*/5 * * * *', 'select 1');
-- History from before the change: kept whatever its status
insert into cron.job_run_details (jobid, status, start_time) values (1, 'succeeded', now() - interval '3 days'), (1, 'failed', now() - interval '3 days');
