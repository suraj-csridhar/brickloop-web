-- Life Profile analytics (BL-003 revision): anonymous discovery events.
-- One row per event: its name, the step, timings, a result position, a results count, the client version and
-- a random id for one browser tab's visit. It never holds answers, budgets, places, listing ids, contact
-- details, account ids or IP addresses. Anyone can add a row; only admins can read them.

create table public.discovery_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  session_id uuid not null,
  event text not null check (event in (
    'life_profile_viewed', 'discovery_started', 'priority_completed', 'context_completed', 'budget_selected',
    'discovery_skipped', 'discovery_completed', 'results_viewed', 'property_opened', 'preferences_refined',
    'enquiry_initiated')),
  step smallint check (step between 1 and 3),
  elapsed_ms integer check (elapsed_ms between 0 and 86400000),
  result_rank smallint check (result_rank between 1 and 100),
  results_count smallint check (results_count between 0 and 500),
  client_version text check (char_length(client_version) between 1 and 20)
);
comment on table public.discovery_events is
  'Anonymous Life Profile events (BL-003 revision). No answers, budgets, places, listings, contact details or account ids.';
create index discovery_events_created_at_idx on public.discovery_events (created_at);
create index discovery_events_session_idx on public.discovery_events (session_id);

alter table public.discovery_events enable row level security;
revoke all on public.discovery_events from anon, authenticated;
-- The website may add rows, naming only these columns. It cannot read, change or delete any.
grant insert (session_id, event, step, elapsed_ms, result_rank, results_count, client_version)
  on public.discovery_events to anon, authenticated;
grant select on public.discovery_events to authenticated;
create policy "Anyone can record a discovery event" on public.discovery_events
  for insert to anon, authenticated with check (session_id is not null);
create policy "Admins read discovery events" on public.discovery_events
  for select to authenticated using ((select private.has_role('admin')));

-- Funnel for the admin console: completion time, where people stop, results engagement and enquiries.
-- A skipped question counts as passing that step, because the buyer carried on.
create or replace function public.discovery_summary(p_days integer default 30)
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
  ), s as (
    select session_id,
      bool_or(event = 'life_profile_viewed') as viewed,
      bool_or(event = 'discovery_started') as started,
      bool_or(event = 'priority_completed') as s1,
      bool_or(event = 'context_completed' or (event = 'discovery_skipped' and step = 2)) as s2,
      bool_or(event = 'discovery_completed') as completed,
      bool_or(event = 'discovery_skipped' and step = 1) as skipped_start,
      bool_or(event = 'results_viewed') as results,
      bool_or(event = 'property_opened') as opened,
      bool_or(event = 'preferences_refined') as refined,
      bool_or(event = 'enquiry_initiated') as enquired,
      min(elapsed_ms) filter (where event = 'discovery_completed') as done_ms
    from ev group by session_id
  )
  select jsonb_build_object(
    'days', d,
    'visits', count(*),
    'viewed', count(*) filter (where viewed),
    'started', count(*) filter (where started),
    'skipped_at_start', count(*) filter (where skipped_start and not started),
    'stopped_at_step_1', count(*) filter (where started and not s1 and not completed),
    'stopped_at_step_2', count(*) filter (where s1 and not s2 and not completed),
    'stopped_at_step_3', count(*) filter (where s1 and s2 and not completed),
    'completed', count(*) filter (where completed),
    'completed_within_15s', count(*) filter (where done_ms <= 15000),
    'median_seconds', round((percentile_cont(0.5) within group (order by done_ms) / 1000.0)::numeric, 1),
    'p75_seconds', round((percentile_cont(0.75) within group (order by done_ms) / 1000.0)::numeric, 1),
    'saw_results', count(*) filter (where results),
    'opened_a_home', count(*) filter (where results and opened),
    'refined', count(*) filter (where results and refined),
    'enquired_after_completing', count(*) filter (where completed and enquired)
  ) into r from s;
  return r;
end $$;
revoke execute on function public.discovery_summary(integer) from public, anon;
grant execute on function public.discovery_summary(integer) to authenticated;
