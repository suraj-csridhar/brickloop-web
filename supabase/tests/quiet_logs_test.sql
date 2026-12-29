-- Tests for 20261229120000_quiet_logs.sql (run by tests/quiet-logs-db.sh). Each passing check prints a NOTICE "ok ...".
\set ON_ERROR_STOP on
do $$ declare before_n int; tidy text; begin
  delete from public.audit_log;
  -- Routine successful runs: the note is updated, nothing is written to the audit log
  perform public.note_crm_sync_run(true, '{"delivered":3,"retry":0,"failed":0,"uncertain":0}');
  perform public.note_crm_sync_run(true, '{"delivered":0,"retry":0,"failed":0,"uncertain":0}');
  perform public.note_crm_sync_run(true, '{}');
  if (select value -> 'counts' from public.settings where key = 'crm_sync_last_run') <> '{}'::jsonb then raise exception 'the note was not updated'; end if;
  if exists (select 1 from public.audit_log) then raise exception 'a successful run was logged'; end if;
  raise notice 'ok a successful CRM sync run still updates its last-run note but writes no audit line';
  -- Runs with a problem are logged, each kind
  perform public.note_crm_sync_run(true, '{"delivered":1,"failed":1}');
  perform public.note_crm_sync_run(true, '{"retry":2}');
  perform public.note_crm_sync_run(true, '{"uncertain":1}');
  perform public.note_crm_sync_run(true, '{"delivered":0,"auth_failed":1}');
  perform public.note_crm_sync_run(false, '{}');
  if (select count(*) from public.audit_log where row_id is null and table_name = 'settings') <> 5 then raise exception 'problem runs not all logged: %', (select count(*) from public.audit_log); end if;
  raise notice 'ok a run with a failure, a retry, an entry to reconcile, a refused login or no CRM login is logged';
  -- A person's change to a setting is always logged
  delete from public.audit_log;
  update public.settings set value = '"held"' where key = 'crm_delivery';
  update public.settings set value = '"on"' where key = 'crm_delivery';
  if (select count(*) from public.audit_log where after ->> 'key' = 'crm_delivery') <> 2 then raise exception 'setting changes not logged'; end if;
  raise notice 'ok turning CRM sending on or off is still logged every time';
  -- Odd values count as a problem rather than being hidden
  if not private.sync_run_has_problem('{"configured":true,"counts":{"failed":"x"}}') or not private.sync_run_has_problem(null)
     or not private.sync_run_has_problem('"text"') or private.sync_run_has_problem('{"configured":true,"counts":{"delivered":9}}') then raise exception 'problem check wrong'; end if;
  raise notice 'ok anything unexpected in a run note is logged, not hidden';
  -- The tidy job: successful runs since the change go an hour after they ran; failed runs and older history stay
  select command into tidy from cron.job where jobname = 'brickloop-log-tidy';
  if tidy is null or (select schedule from cron.job where jobname = 'brickloop-log-tidy') <> '17 * * * *' then raise exception 'tidy job missing'; end if;
  insert into cron.job_run_details (jobid, status, start_time) values
    (1, 'succeeded', now() - interval '2 hours'), (1, 'failed', now() - interval '2 hours'), (1, 'succeeded', now() - interval '10 minutes');
  update public.settings set value = to_jsonb(now() - interval '1 day') where key = 'quiet_logs_since';  -- as if applied yesterday
  execute replace(tidy, (regexp_match(tidy, '''([^'']+)''::timestamptz'))[1], (select value #>> '{}' from public.settings where key = 'quiet_logs_since'));
  if (select count(*) from cron.job_run_details where status = 'succeeded') <> 2 then raise exception 'tidy removed the wrong runs: %', (select count(*) from cron.job_run_details where status = 'succeeded'); end if;
  if (select count(*) from cron.job_run_details where status = 'failed') <> 2 then raise exception 'a failed run was removed'; end if;
  if not exists (select 1 from cron.job_run_details where start_time < now() - interval '2 days' and status = 'succeeded') then raise exception 'history from before the change was removed'; end if;
  raise notice 'ok the tidy job removes successful runs after an hour, keeps every failed run and leaves history from before the change';
  raise notice 'ALL PASSED';
end $$;
