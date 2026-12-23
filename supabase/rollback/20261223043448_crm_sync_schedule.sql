-- Rollback for 20261223043448_crm_sync_schedule: stops the 5-minute CRM sync. The extensions stay on (harmless).
select cron.unschedule(jobid) from cron.job where jobname = 'brickloop-crm-sync';
