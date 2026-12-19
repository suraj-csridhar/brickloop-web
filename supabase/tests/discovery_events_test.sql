-- Security and acceptance tests for 20261218182655_discovery_events.sql (BL-003 revision analytics).
-- Run on a scratch Postgres: discovery_stub.sql, then the migration, then this file.
-- Every check raises on failure; the script ends with ALL PASSED.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\pset tuples_only on
\o /dev/null

create schema t;
create function t.act(uid uuid) returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), false);
  execute case when uid is null then 'set role anon' else 'set role authenticated' end;
end $$;
create function t.fails(q text, label text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then return; end;
  raise exception 'FAIL (should have been refused): %', label;
end $$;
create function t.ok(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', label; end if;
end $$;
grant usage on schema t to anon, authenticated;
grant execute on all functions in schema t to anon, authenticated;

insert into public.user_roles values ('00000000-0000-0000-0000-0000000000a1', 'admin'), ('00000000-0000-0000-0000-0000000000b2', 'advisor');

-- 1. A visitor with no account can record each of the eleven events, with no answers attached
select t.act(null);
insert into public.discovery_events (session_id, event, step, elapsed_ms, client_version) values
  ('11111111-1111-1111-1111-111111111111', 'life_profile_viewed', 1, null, 'bl003r1'),
  ('11111111-1111-1111-1111-111111111111', 'discovery_started', 1, 0, 'bl003r1'),
  ('11111111-1111-1111-1111-111111111111', 'priority_completed', 1, 4200, 'bl003r1'),
  ('11111111-1111-1111-1111-111111111111', 'context_completed', 2, 7100, 'bl003r1'),
  ('11111111-1111-1111-1111-111111111111', 'budget_selected', 3, 10400, 'bl003r1'),
  ('11111111-1111-1111-1111-111111111111', 'discovery_completed', null, 12000, 'bl003r1');
insert into public.discovery_events (session_id, event, results_count, result_rank, elapsed_ms, step) values
  ('11111111-1111-1111-1111-111111111111', 'results_viewed', 5, null, 12100, null),
  ('11111111-1111-1111-1111-111111111111', 'property_opened', null, 2, 20000, null),
  ('11111111-1111-1111-1111-111111111111', 'preferences_refined', null, null, 30000, null),
  ('11111111-1111-1111-1111-111111111111', 'enquiry_initiated', null, null, 40000, null),
  ('22222222-2222-2222-2222-222222222222', 'discovery_skipped', null, null, 900, 1);

-- 2. Nothing else gets in: no unknown events, no columns beyond the allowed ones, no out-of-range values
select t.fails($q$insert into public.discovery_events (session_id, event) values ('11111111-1111-1111-1111-111111111111', 'budget_was_2cr')$q$, 'unknown event name');
select t.fails($q$insert into public.discovery_events (session_id, event, created_at) values ('11111111-1111-1111-1111-111111111111', 'results_viewed', now() - interval '1 year')$q$, 'setting created_at');
select t.fails($q$insert into public.discovery_events (session_id, event, step) values ('11111111-1111-1111-1111-111111111111', 'results_viewed', 4)$q$, 'step out of range');
select t.fails($q$insert into public.discovery_events (session_id, event, elapsed_ms) values ('11111111-1111-1111-1111-111111111111', 'results_viewed', -1)$q$, 'negative time');
select t.fails($q$insert into public.discovery_events (session_id, event, client_version) values ('11111111-1111-1111-1111-111111111111', 'results_viewed', repeat('x', 21))$q$, 'long client version');
select t.fails($q$insert into public.discovery_events (event) values ('results_viewed')$q$, 'missing session id');
do $$ begin
  perform t.ok(not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'discovery_events'
    and column_name not in ('id','created_at','session_id','event','step','elapsed_ms','result_rank','results_count','client_version','story')), 'no column can hold answers (story holds only a fixed story name, BL-005)');
end $$;

-- 3. Visitors and staff below admin cannot read, change or delete events
select t.act(null);
select t.fails('select count(*) from public.discovery_events', 'anon read');
select t.fails('update public.discovery_events set step = 1', 'anon update');
select t.fails('delete from public.discovery_events', 'anon delete');
select t.fails('select public.discovery_summary(30)', 'anon summary');
select t.act('00000000-0000-0000-0000-0000000000b2');
do $$ begin perform t.ok((select count(*) from public.discovery_events) = 0, 'advisor sees no events'); end $$;
select t.fails('select public.discovery_summary(30)', 'advisor summary');
select t.fails('delete from public.discovery_events', 'advisor delete');

-- 4. An admin reads the funnel
select t.act('00000000-0000-0000-0000-0000000000a1');
do $$
declare s jsonb := public.discovery_summary(30);
begin
  perform t.ok((select count(*) from public.discovery_events) = 11, 'admin sees every event');
  perform t.ok((s->>'visits')::int = 2, 'two visits');
  perform t.ok((s->>'started')::int = 1 and (s->>'completed')::int = 1, 'one started and completed');
  perform t.ok((s->>'skipped_at_start')::int = 1, 'one skipped at the start');
  perform t.ok((s->>'completed_within_15s')::int = 1, 'completed within 15 seconds');
  perform t.ok((s->>'median_seconds')::numeric = 12.0, 'median completion time');
  perform t.ok((s->>'opened_a_home')::int = 1 and (s->>'refined')::int = 1 and (s->>'enquired_after_completing')::int = 1, 'engagement and conversion');
  perform t.ok((s->>'stopped_at_step_1')::int = 0 and (s->>'stopped_at_step_2')::int = 0 and (s->>'stopped_at_step_3')::int = 0, 'no drop-offs');
end $$;
select t.fails('delete from public.discovery_events', 'admin delete through the API');

reset role;
\o
\echo ALL PASSED
