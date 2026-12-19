-- Tests for 20261219090000_lifestyle_stories.sql (BL-005 + BL-006 measurement).
-- Run on a scratch Postgres: discovery_stub.sql, 20261218182655_discovery_events.sql, then the BL-005 migration,
-- then this file. Every check raises on failure; the script ends with ALL PASSED.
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

-- 1. A visitor can record every new event with a story name, and the old events still work without one
select t.act(null);
insert into public.discovery_events (session_id, event, story, client_version) values
  ('22222222-2222-2222-2222-222222222222', 'lifestyle_viewed', 'time', 'bl005r1'),
  ('22222222-2222-2222-2222-222222222222', 'story_viewed', 'time', 'bl005r1'),
  ('22222222-2222-2222-2222-222222222222', 'story_navigated', 'space', 'bl005r1'),
  ('22222222-2222-2222-2222-222222222222', 'story_viewed', 'space', 'bl005r1'),
  ('22222222-2222-2222-2222-222222222222', 'story_navigated', 'time', 'bl005r1'),
  ('22222222-2222-2222-2222-222222222222', 'story_cta_selected', 'time', 'bl005r1'),
  ('22222222-2222-2222-2222-222222222222', 'calculator_opened', 'time', 'bl005r1'),
  ('22222222-2222-2222-2222-222222222222', 'calculator_adjusted', 'time', 'bl005r1'),
  ('22222222-2222-2222-2222-222222222222', 'calculator_completed', 'time', 'bl005r1');
insert into public.discovery_events (session_id, event, story, results_count) values
  ('22222222-2222-2222-2222-222222222222', 'story_matches_viewed', 'time', 0);
insert into public.discovery_events (session_id, event, results_count) values
  ('22222222-2222-2222-2222-222222222222', 'results_viewed', 0);
insert into public.discovery_events (session_id, event, story) values
  ('22222222-2222-2222-2222-222222222222', 'sourcing_initiated', 'time');
insert into public.discovery_events (session_id, event) values
  ('22222222-2222-2222-2222-222222222222', 'enquiry_initiated');
insert into public.discovery_events (session_id, event, step, elapsed_ms, client_version) values
  ('33333333-3333-3333-3333-333333333333', 'discovery_started', 1, 0, 'bl004r1');

-- 2. Nothing but a fixed story name fits in the story column; no new free-text column exists
select t.fails($q$insert into public.discovery_events (session_id, event, story) values ('22222222-2222-2222-2222-222222222222', 'story_viewed', 'Manyata Tech Park')$q$, 'free text as a story');
select t.fails($q$insert into public.discovery_events (session_id, event) values ('22222222-2222-2222-2222-222222222222', 'calculator_120_minutes')$q$, 'unknown event');
reset role;
select t.ok((select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'discovery_events') = 10, 'only the story column was added');
select t.ok((select data_type from information_schema.columns where table_schema = 'public' and table_name = 'discovery_events' and column_name = 'story') = 'text', 'story is text with a fixed list');

-- 3. Visitors and non-admin staff cannot read events or the report
select t.act(null);
select t.fails($q$select * from public.discovery_events$q$, 'visitor read');
select t.fails($q$select public.lifestyle_summary(30)$q$, 'visitor report');
select t.act('00000000-0000-0000-0000-0000000000b2');
select t.fails($q$select public.lifestyle_summary(30)$q$, 'advisor report');

-- 4. The admin report counts engagement, calculator use and conversion after a story
select t.act('00000000-0000-0000-0000-0000000000a1');
select t.ok((public.lifestyle_summary(30)->>'saw_section')::int = 1, 'one visit saw the section');
select t.ok((public.lifestyle_summary(30)->>'interacted')::int = 1, 'that visit interacted');
select t.ok((public.lifestyle_summary(30)->>'calculator_completed')::int = 1, 'calculator completed counted');
select t.ok(jsonb_array_length(public.lifestyle_summary(30)->'stories') = 5, 'five stories reported');
select t.ok((public.lifestyle_summary(30)->'stories'->0->>'story') = 'time', 'Time listed first');
select t.ok((public.lifestyle_summary(30)->'stories'->0->>'viewed')::int = 1, 'Time viewed once');
select t.ok((public.lifestyle_summary(30)->'stories'->0->>'chose')::int = 1, 'Time chosen once');
select t.ok((public.lifestyle_summary(30)->'stories'->0->>'enquired')::int = 1, 'enquiry after the Time story');
select t.ok((public.lifestyle_summary(30)->'stories'->0->>'sourcing')::int = 1, 'sourcing after the Time story');
select t.ok((public.lifestyle_summary(30)->'stories'->1->>'chose')::int = 0, 'Space never chosen');
-- 5. The Life Profile report is unchanged
select t.ok((public.discovery_summary(30)->>'started')::int = 1, 'discovery summary still works');

reset role;
\o
select 'ALL PASSED';
