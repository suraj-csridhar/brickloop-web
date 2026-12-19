-- Different lives. Different homes. (BL-005 + BL-006): measurement for the lifestyle stories and the time calculator.
-- Extends the anonymous Life Profile events (20261218182655_discovery_events.sql). Adds event names and one column,
-- story, holding only the fixed name of one of the five stories. No calculator numbers, workplaces, preferences or
-- contact details are ever stored. Existing events, rows and discovery_summary keep working unchanged.
-- Independent of the BL-004 migration (20261219044412_life_profile.sql); either can be applied first.

alter table public.discovery_events drop constraint discovery_events_event_check;
alter table public.discovery_events add constraint discovery_events_event_check check (event in (
  'life_profile_viewed', 'discovery_started', 'priority_completed', 'context_completed', 'budget_selected',
  'discovery_skipped', 'discovery_completed', 'results_viewed', 'property_opened', 'preferences_refined',
  'enquiry_initiated',
  'lifestyle_viewed', 'story_viewed', 'story_navigated', 'story_cta_selected', 'calculator_opened',
  'calculator_adjusted', 'calculator_completed', 'story_matches_viewed', 'sourcing_initiated'));

alter table public.discovery_events add column story text
  check (story in ('time', 'space', 'family', 'quiet', 'freedom'));
comment on column public.discovery_events.story is 'Which lifestyle story (BL-005), by its fixed name. Never anything the visitor typed.';
grant insert (story) on public.discovery_events to anon, authenticated;

-- Admin report: engagement by story, calculator use and conversion after a story's call to action.
-- A conversion counts when the same visit opens a home or starts an enquiry after choosing that story.
create or replace function public.lifestyle_summary(p_days integer default 30)
returns jsonb
language plpgsql stable security invoker
set search_path = ''
as $$
declare
  d integer := greatest(1, least(coalesce(p_days, 30), 365));
  r jsonb;
begin
  if not private.has_role('admin') then raise exception 'not allowed'; end if;
  with ev as (
    select * from public.discovery_events where created_at >= now() - make_interval(days => d)
  ), visits as (
    select session_id,
      bool_or(event = 'lifestyle_viewed') as saw,
      bool_or(event in ('story_navigated', 'story_cta_selected', 'calculator_opened')) as interacted,
      bool_or(event = 'calculator_opened') as calc_open,
      bool_or(event = 'calculator_adjusted') as calc_adj,
      bool_or(event = 'calculator_completed') as calc_done
    from ev group by session_id
  ), cta as (
    select session_id, story, min(created_at) as at from ev where event = 'story_cta_selected' and story is not null group by 1, 2
  ), per_story as (
    select s.story,
      (select count(distinct e.session_id) from ev e where e.event = 'story_viewed' and e.story = s.story) as viewed,
      (select count(*) from cta c where c.story = s.story) as chose,
      (select count(distinct e.session_id) from ev e where e.event = 'story_matches_viewed' and e.story = s.story) as matches,
      (select count(*) from cta c where c.story = s.story and exists (select 1 from ev e where e.session_id = c.session_id and e.event = 'property_opened' and e.created_at >= c.at)) as opened_home,
      (select count(*) from cta c where c.story = s.story and exists (select 1 from ev e where e.session_id = c.session_id and e.event = 'enquiry_initiated' and e.created_at >= c.at)) as enquired,
      (select count(distinct e.session_id) from ev e where e.event = 'sourcing_initiated' and e.story = s.story) as sourcing
    from (values (1, 'time'), (2, 'space'), (3, 'family'), (4, 'quiet'), (5, 'freedom')) as s(n, story)
    order by s.n
  )
  select jsonb_build_object(
    'days', d,
    'saw_section', (select count(*) from visits where saw),
    'interacted', (select count(*) from visits where saw and interacted),
    'calculator_opened', (select count(*) from visits where calc_open),
    'calculator_adjusted', (select count(*) from visits where calc_adj),
    'calculator_completed', (select count(*) from visits where calc_done),
    'stories', (select coalesce(jsonb_agg(to_jsonb(p)), '[]'::jsonb) from per_story p)
  ) into r;
  return r;
end $$;
revoke execute on function public.lifestyle_summary(integer) from public, anon;
grant execute on function public.lifestyle_summary(integer) to authenticated;
notify pgrst, 'reload schema';
