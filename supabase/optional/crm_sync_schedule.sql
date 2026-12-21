-- BL-025, optional: run the CRM sync every 5 minutes as well as after each enquiry, so retries and a backlog after
-- CRM downtime go out without waiting for the next enquiry. Not a migration: run it once, only after "crm-sync" is
-- deployed and its two secrets are set. It turns on the pg_cron and pg_net extensions in the Brickloop project.
-- The call carries no data and no key: the function reads the queue itself.
-- To stop it later: select cron.unschedule('brickloop-crm-sync');
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('brickloop-crm-sync', '*/5 * * * *', $$
  select net.http_post(url := 'https://ddgjrgcjdhcnwpkpmsrf.supabase.co/functions/v1/crm-sync',
                       headers := '{"Content-Type": "application/json"}'::jsonb, body := '{}'::jsonb, timeout_milliseconds := 60000);
$$);
