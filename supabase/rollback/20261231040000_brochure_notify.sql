-- Undoes supabase/migrations/20261231040000_brochure_notify.sql. Brochure requests keep reaching the CRM as before.
select cron.unschedule(jobid) from cron.job where jobname = 'brickloop-brochure-notify';
drop trigger if exists briefs_brochure_email on public.briefs;
drop function if exists private.queue_brochure_email();
drop function if exists public.claim_brochure_emails(integer);
drop function if exists public.finish_brochure_email(bigint, text, text);
drop table if exists public.email_notifications;
delete from public.settings where key = 'brochure_notify_email';
