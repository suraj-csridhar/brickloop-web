-- Undo 20261219090000_lifestyle_stories.sql. Removes the lifestyle story events (their rows are deleted, because the
-- original event list does not allow them), the story column and the admin report. Export the rows first if needed.
drop function if exists public.lifestyle_summary(integer);
delete from public.discovery_events where event in ('lifestyle_viewed', 'story_viewed', 'story_navigated', 'story_cta_selected',
  'calculator_opened', 'calculator_adjusted', 'calculator_completed', 'story_matches_viewed', 'sourcing_initiated');
alter table public.discovery_events drop column if exists story;
alter table public.discovery_events drop constraint discovery_events_event_check;
alter table public.discovery_events add constraint discovery_events_event_check check (event in (
  'life_profile_viewed', 'discovery_started', 'priority_completed', 'context_completed', 'budget_selected',
  'discovery_skipped', 'discovery_completed', 'results_viewed', 'property_opened', 'preferences_refined',
  'enquiry_initiated'));
notify pgrst, 'reload schema';
