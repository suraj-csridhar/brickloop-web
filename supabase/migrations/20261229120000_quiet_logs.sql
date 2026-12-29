-- 29 Dec 2026: keep a log line only when something went wrong (Suraj: "Add logs only when there is an error or warning,
-- not for every success"). Changes by people stay in the audit log exactly as before.
--
-- 1. The CRM sync's 5-minute "last run" note (settings.crm_sync_last_run) is still updated every run, so the CRM queue tab
--    can show when it last ran and warn if the schedule stops. It is written to the audit log only when that run had a
--    problem: the CRM login not set, an entry failed, to retry or to reconcile, or the CRM refused the login. Every other
--    setting (CRM sending on or held, and any new one) is still recorded on every change.
-- 2. pg_cron records every run of every scheduled job and cannot be told to skip successes, so a tidy job removes the
--    successful runs an hour after they finish. Failed runs are kept. Only runs from the moment this change is applied
--    are removed: history from before stays as it is (settings.quiet_logs_since holds that moment).
-- Not changed here: pg_net's own record of each call clears itself after 6 hours; the Edge Function's own log lines live
-- in Supabase's log service, not the database (crm-sync now writes none for an entry that was delivered).
-- Rollback: supabase/rollback/20261229120000_quiet_logs.sql.

create or replace function private.sync_run_has_problem(v jsonb)
 returns boolean
 language plpgsql
 immutable
 set search_path to ''
as $$
declare k text; n numeric;
begin
  if v is null or jsonb_typeof(v) <> 'object' then return true; end if;
  if coalesce(v ->> 'configured', 'false') <> 'true' then return true; end if;
  foreach k in array array['failed', 'retry', 'uncertain', 'auth_failed'] loop
    if jsonb_typeof(v -> 'counts' -> k) = 'number' then n := (v -> 'counts' ->> k)::numeric; if n > 0 then return true; end if;
    elsif v -> 'counts' -> k is not null then return true;  -- anything odd is worth a line
    end if;
  end loop;
  return false;
exception when others then return true;
end $$;
revoke all on function private.sync_run_has_problem(jsonb) from public, anon, authenticated;

drop trigger if exists settings_audit on public.settings;
create trigger settings_audit after insert or update on public.settings for each row
  when (new.key <> 'crm_sync_last_run' or private.sync_run_has_problem(new.value))
  execute function public.audit_row();

-- From when successful scheduled runs stop being kept. Set once; applying this again keeps the first moment.
insert into public.settings (key, value) values ('quiet_logs_since', to_jsonb(now())) on conflict (key) do nothing;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'brickloop-log-tidy') then perform cron.unschedule('brickloop-log-tidy'); end if;
  perform cron.schedule('brickloop-log-tidy', '17 * * * *', format(
    $c$delete from cron.job_run_details where status = 'succeeded' and start_time >= %L::timestamptz and start_time < now() - interval '1 hour'$c$,
    (select s.value #>> '{}' from public.settings s where s.key = 'quiet_logs_since')));
end $$;
