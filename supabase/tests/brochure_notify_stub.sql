-- Test fixture for 20261231040000_brochure_notify.sql. Not a migration: never apply this file to Supabase.
-- Stand-ins for pg_cron (cron.job, cron.schedule, cron.unschedule by id) and pg_net (net.http_post, which records calls).
create schema if not exists cron;
create schema if not exists net;
create table if not exists cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text);
create or replace function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $$
  insert into cron.job (jobname, schedule, command) values (job_name, schedule, command)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
create or replace function cron.unschedule(job_id bigint) returns boolean language sql as $$ delete from cron.job where jobid = job_id returning true $$;
create table if not exists net.calls (id bigserial primary key, url text, at timestamptz default now());
create or replace function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb,
  headers jsonb default '{}'::jsonb, timeout_milliseconds integer default 5000) returns bigint language sql as $$
  insert into net.calls (url) values (url) returning id $$;
grant usage on schema net to anon, authenticated, service_role;
