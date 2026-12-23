-- QA 23 Dec 2026 (BL-QA-003): run the CRM sync every 5 minutes, as well as right after each enquiry, so automatic retries
-- and a backlog after CRM downtime go out without waiting for the next enquiry. Replaces supabase/optional/crm_sync_schedule.sql.
-- Turns on pg_cron and pg_net. The call carries no data and no key: crm-sync takes no input and reads the queue itself.
-- While CRM sending is held, or the CRM login secrets are not set, a run sends nothing; each run is noted in
-- settings.crm_sync_last_run, which the console shows. Rollback: supabase/rollback/20261223043448_crm_sync_schedule.sql.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule(jobid) from cron.job where jobname = 'brickloop-crm-sync';
select cron.schedule('brickloop-crm-sync', '*/5 * * * *', $job$
  select net.http_post(url := 'https://ddgjrgcjdhcnwpkpmsrf.supabase.co/functions/v1/crm-sync',
                       headers := '{"Content-Type": "application/json"}'::jsonb, body := '{}'::jsonb, timeout_milliseconds := 60000);
$job$);
