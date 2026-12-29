-- Rollback for 20261229120000_quiet_logs.sql: every CRM sync run is recorded in the audit log again and pg_cron keeps
-- every run. Lines and runs already removed are not brought back.
do $$ begin
  if exists (select 1 from cron.job where jobname = 'brickloop-log-tidy') then perform cron.unschedule('brickloop-log-tidy'); end if;
end $$;
drop trigger if exists settings_audit on public.settings;
create trigger settings_audit after insert or update on public.settings for each row execute function public.audit_row();
drop function if exists private.sync_run_has_problem(jsonb);
delete from public.settings where key = 'quiet_logs_since';
