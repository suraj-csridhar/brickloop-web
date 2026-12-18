-- Undo 20261218190000_discovery_events.sql. Deletes every recorded discovery event.
drop function if exists public.discovery_summary(integer);
drop table if exists public.discovery_events;
