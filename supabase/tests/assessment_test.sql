-- Security and acceptance tests for the homebuyer assessment: 20261217134548_homebuyer_assessments.sql
-- and 20261217160000_bangalore_assessment.sql (32 checks, colours, the Brickloop Score and the Growth outlook).
-- Run on a scratch Postgres with the Supabase stub, the earlier migrations and this one applied.
-- Every check raises on failure; the script ends with ALL PASSED.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

create schema t;
create function t.act(uid uuid) returns void language plpgsql as $$
begin
  execute 'reset role';
  if uid is null then
    perform set_config('request.jwt.claim.sub', '', false);
    perform set_config('request.jwt.claim.role', 'anon', false);
    execute 'set role anon';
  else
    perform set_config('request.jwt.claim.sub', uid::text, false);
    perform set_config('request.jwt.claim.role', 'authenticated', false);
    execute 'set role authenticated';
  end if;
end $$;
create function t.fails(q text, label text) returns void language plpgsql as $$
begin
  begin
    execute q;
  exception when others then
    return;
  end;
  raise exception 'FAIL (should have been refused): %', label;
end $$;
create function t.ok(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', label; end if;
end $$;
-- A write that is refused or silently filtered by row-level security: either way nothing may change.
create function t.blocked(q text, still_true text, label text) returns void language plpgsql as $$
declare ok boolean;
begin
  begin execute q; exception when others then null; end;
  execute 'select (' || still_true || ')' into ok;
  if ok is not true then raise exception 'FAIL (write went through): %', label; end if;
end $$;
grant usage on schema t to anon, authenticated;
grant execute on all functions in schema t to anon, authenticated;
create table t.ids (k text primary key, v uuid);
grant all on t.ids to anon, authenticated;
create function t.id(key text) returns uuid language sql as $$ select v from t.ids where k = key $$;
create function t.put(key text, val uuid) returns void language sql as $$
  insert into t.ids values (key, val) on conflict (k) do update set v = excluded.v $$;
grant execute on function t.id(text), t.put(text, uuid) to anon, authenticated;

-- People: a = admin, b = advisor, c = listings editor, d = approver, 1 and 2 = buyers
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'advisor@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'editor@example.test'),
  ('00000000-0000-0000-0000-00000000000d', 'approver@example.test'),
  ('00000000-0000-0000-0000-000000000001', 'buyer1@example.test'),
  ('00000000-0000-0000-0000-000000000002', 'buyer2@example.test');
insert into public.user_roles (user_id, role) values
  ('00000000-0000-0000-0000-00000000000a', 'admin'),
  ('00000000-0000-0000-0000-00000000000b', 'advisor'),
  ('00000000-0000-0000-0000-00000000000c', 'listings_editor'),
  ('00000000-0000-0000-0000-00000000000d', 'approver');

-- Two QA projects (published so the property page can be checked) and one draft project
insert into public.projects (id, name, developer, locality, micro_market, home_type, listing_state, sources, checked_on, sales_stage, is_sample)
values ('qa-uc', 'QA Under Construction', 'QA Developer', 'Hebbal', 'North Bengaluru', 'apartment', 'published', '["qa"]', '2026-12-17', 'under_construction', true),
       ('qa-ready', 'QA Ready Homes', 'QA Developer', 'Whitefield', 'East Bengaluru', 'apartment', 'published', '["qa"]', '2026-12-17', 'ready_to_move', true),
       ('qa-draft', 'QA Draft Listing', 'QA Developer', 'Hebbal', 'North Bengaluru', 'plot', 'draft', '[]', null, 'under_construction', true);

-- Rate one phase-level check as whoever is acting. Fails the test if the write is refused.
create function t.rate(v uuid, n int, r text, ev text default 'observed_on_site', action text default null, owner text default null) returns void
language sql as $$
  update public.assessment_findings set rating = r::public.check_rating, evidence_status = ev::public.evidence_status,
    buyer_implication = 'QA implication ' || n, public_evidence = 'QA evidence ' || n, checked_on = '2026-12-16',
    open_action = coalesce(action, open_action), action_owner = coalesce(owner, action_owner)
   where version_id = v and check_no = n and scope_kind = 'phase';
$$;
create function t.unrate(v uuid, n int) returns void language sql as $$
  update public.assessment_findings set rating = null, evidence_status = 'awaiting' where version_id = v and check_no = n and scope_kind = 'phase';
$$;
create function t.res(v uuid, k text, scope public.scope_kind default 'phase', ref text default null) returns text language sql as $$
  select public.assessment_result(v, scope, ref) ->> k;
$$;
grant execute on all functions in schema t to anon, authenticated;

-- 1. The 32 checks: anyone reads them, only an admin changes them
select t.act(null);
select t.ok((select count(*) from public.assessment_checks) = 32, 'visitor reads the 32 checks');
select t.ok((select count(*) from public.assessment_checks where gate) = 9, 'nine gate checks');
select t.ok((select string_agg(n::text, ',' order by n) from public.assessment_checks where gate) = '1,2,3,4,6,7,9,11,12', 'the gates are 1,2,3,4,6,7,9,11,12');
select t.ok((select sum(weight) from public.assessment_checks where feeds = 'score') = 34, 'gate checks weigh double');
select t.act('00000000-0000-0000-0000-00000000000c');
select t.blocked($$update public.assessment_checks set green = 'x' where n = 1$$, $$(select green from public.assessment_checks where n = 1) <> 'x'$$, 'editor changes a check');
select t.fails($$insert into public.assessment_checks (n, area_no, area, title, short, what, apartment, villa, plot, feeds, green, yellow, red) values (32, 1, 'a', 'b', 'c', 'd', 'yes', 'yes', 'yes', 'score', 'g', 'y', 'r')$$, 'editor adds a check');

-- 2. Editor creates an assessment: all 32 checks preloaded, the ones that do not fit pre-set Not applicable
select t.act(null);
select t.fails($$select public.create_assessment('qa-uc', 'Phase 1', 'apartment')$$, 'anon creates an assessment');
select t.act('00000000-0000-0000-0000-000000000001');
select t.fails($$select public.create_assessment('qa-uc', 'Phase 1', 'apartment')$$, 'buyer creates an assessment');
select t.act('00000000-0000-0000-0000-00000000000c');
select t.put('uc1', public.create_assessment('qa-uc', 'Phase 1', 'apartment'));
select t.ok((select count(*) from public.assessment_findings where version_id = t.id('uc1')) = 32, '32 checks preloaded');
select t.ok((select string_agg(check_no::text, ',') from public.assessment_findings where version_id = t.id('uc1') and rating = 'not_applicable') = '9',
  'under construction: only the occupancy check starts Not applicable');
select t.ok((select count(*) from public.assessment_findings where version_id = t.id('uc1') and rating is null and evidence_status = 'awaiting') = 31,
  'the rest start not yet checked');
select t.put('pl1', public.create_assessment('qa-draft', 'Layout 1', 'plot'));
select t.ok((select string_agg(check_no::text, ',' order by check_no) from public.assessment_findings where version_id = t.id('pl1') and rating = 'not_applicable') = '8,9,31',
  'plots: clearances, occupancy and rent start Not applicable');
select t.put('rd1', public.create_assessment('qa-ready', 'Phase 2', 'apartment', true));
select t.ok((select string_agg(check_no::text, ',') from public.assessment_findings where version_id = t.id('rd1') and rating = 'not_applicable') = '17',
  'ready homes: construction progress starts Not applicable');
select t.fails($$delete from public.assessment_findings where version_id = t.id('uc1') and check_no = 3$$, 'remove a standard check');
select t.fails($$insert into public.assessment_findings (version_id, check_no) values (t.id('uc1'), 33)$$, 'a check 33');
select t.fails($$update public.assessment_versions set state = 'approved' where id = t.id('uc1')$$, 'editor sets approved directly');
select t.fails($$update public.assessment_versions set score = 100 where id = t.id('uc1')$$, 'editor types a score');
select t.fails($$update public.assessment_findings set finding = 'acceptable' where version_id = t.id('uc1') and check_no = 1$$, 'old finding column written');

-- 3. Combinations the database blocks
select t.fails($$update public.assessment_findings set rating = 'green' where version_id = t.id('uc1') and check_no = 1$$, 'Green while awaiting evidence');
select t.fails($$update public.assessment_findings set rating = 'yellow' where version_id = t.id('uc1') and check_no = 1$$, 'Yellow while awaiting evidence');
select t.fails($$select t.rate(t.id('uc1'), 10, 'green', 'stated_by_seller')$$, 'Green on the developer''s word alone');
select t.rate(t.id('uc1'), 10, 'yellow', 'stated_by_seller');
select t.ok((select rating from public.assessment_findings where version_id = t.id('uc1') and check_no = 10 and scope_kind = 'phase') = 'yellow', 'Yellow on the developer''s word is allowed');
select t.fails($$select t.rate(t.id('uc1'), 24, 'red', 'observed_on_site')$$, 'Red with no action or owner');
select t.fails($$update public.assessment_findings set rating = 'not_applicable' where version_id = t.id('uc1') and check_no = 25$$, 'Not applicable without a reason');
select t.fails($$select t.rate(t.id('uc1'), 2, 'green', 'source_document')$$, 'title Green without a lawyer''s opinion');
select t.fails($$update public.assessment_findings set evidence_status = 'market_data' where version_id = t.id('uc1') and check_no = 30$$, 'market data with no snapshot');
select t.fails($$update public.assessment_findings set evidence_status = 'market_data' where version_id = t.id('uc1') and check_no = 5$$, 'market data on a non-growth check');

-- Partial drafts are never public
select t.act(null);
select t.ok((select count(*) from public.assessment_versions) = 0, 'anon sees no draft');
select t.ok((select count(*) from public.assessment_findings) = 0, 'anon sees no draft findings');
select t.fails($$select * from public.assessment_finding_internal$$, 'anon reads internal references');
select t.fails($$select public.assessment_result(t.id('uc1'))$$, 'anon reads a draft score');
select t.act('00000000-0000-0000-0000-000000000001');
select t.ok((select count(*) from public.assessment_findings) = 0, 'buyer sees no draft findings');
select t.fails($$select public.assessment_result(t.id('uc1'))$$, 'buyer reads a draft score');

-- 4. The worked example: 8 gates Green, 9 others Green, 5 Yellow, 2 not yet checked = 85, Strong baseline, 22 of 24
select t.act('00000000-0000-0000-0000-00000000000c');
insert into public.assessment_finding_internal (finding_id, reviewer_name, reviewer_role, specialist_name, specialist_role, opinion_ref, opinion_scope, opinion_on)
select id, 'QA Reviewer', 'Approver', 'QA Lawyer', 'Advocate', 'QA-OP-1', 'Phase 1 land, 30 years', '2026-12-15'
  from public.assessment_findings where version_id = t.id('uc1') and check_no = 2;
select t.rate(t.id('uc1'), 2, 'green', 'source_document');
select t.fails($$update public.assessment_finding_internal set opinion_ref = null where finding_id = (select id from public.assessment_findings where version_id = t.id('uc1') and check_no = 2)$$,
  'lawyer''s opinion removed under a Green title');
select t.rate(t.id('uc1'), n, 'green', 'source_document') from unnest(array[1, 3, 4, 6, 7, 11, 12]) n;
insert into public.assessment_finding_internal (finding_id, reviewer_name)
select id, 'QA Reviewer' from public.assessment_findings where version_id = t.id('uc1') and check_no in (1, 3, 4, 6, 7, 11, 12);
select t.rate(t.id('uc1'), n, 'green') from unnest(array[5, 8, 15, 18, 20, 22, 23, 25]) n;
select t.rate(t.id('uc1'), 10, 'green', 'source_document');
select t.rate(t.id('uc1'), n, 'yellow') from unnest(array[14, 16, 21, 24]) n;
select t.rate(t.id('uc1'), 19, 'yellow', 'source_document');
-- Tower A's progress is checked; Tower B's is not. Flood history is not yet checked.
insert into public.assessment_findings (version_id, check_no, scope_kind, scope_ref, rating, evidence_status, buyer_implication, public_evidence, checked_on)
values (t.id('uc1'), 17, 'tower', 'Tower A', 'green', 'observed_on_site', 'Tower A is at the stage reported.', 'Site visit', '2026-12-16');
insert into public.assessment_findings (version_id, check_no, scope_kind, scope_ref, evidence_status, open_action, action_owner)
values (t.id('uc1'), 17, 'tower', 'Tower B', 'awaiting', 'See Tower B on the next visit.', 'Brickloop advisor');
select t.fails($$insert into public.assessment_findings (version_id, check_no, scope_kind, scope_ref) values (t.id('uc1'), 17, 'tower', 'tower a')$$, 'duplicate tower row');
select t.fails($$insert into public.assessment_findings (version_id, check_no, scope_kind) values (t.id('uc1'), 17, 'tower')$$, 'tower row without a tower name');
select t.ok(t.res(t.id('uc1'), 'score') = '85', 'worked example scores 85: ' || public.assessment_result(t.id('uc1'))::text);
select t.ok(t.res(t.id('uc1'), 'band') = 'strong', 'worked example band is Strong baseline');
select t.ok(t.res(t.id('uc1'), 'checked') = '22' and t.res(t.id('uc1'), 'applicable') = '24', '22 of 24 checked');
-- Tower switch: Tower A has its own Green; Tower B shows not yet checked, never Tower A's Green
select t.ok(t.res(t.id('uc1'), 'checked', 'tower', 'Tower A') = '23', 'Tower A counts its own Green');
select t.ok(t.res(t.id('uc1'), 'checked', 'tower', 'Tower B') = '22', 'Tower B gap counts as not yet checked');
-- A Red on a gate caps the score at 29: B-khata
select t.rate(t.id('uc1'), 1, 'red', 'source_document', 'Get the A-khata conversion in writing.', 'Brickloop advisor');
select t.ok(t.res(t.id('uc1'), 'score') = '29' and t.res(t.id('uc1'), 'raw') = '79', 'gate Red caps 79 at 29');
select t.ok(t.res(t.id('uc1'), 'band') = 'hold' and t.res(t.id('uc1'), 'gate_red_count') = '1', 'gate Red reads Hold');
select t.rate(t.id('uc1'), 1, 'green', 'source_document');
-- Any other Red caps it at 49: booking money asked to a personal account
select t.rate(t.id('uc1'), 22, 'red', 'source_document', 'Pay only to the developer''s account.', 'Brickloop advisor');
select t.ok(t.res(t.id('uc1'), 'score') = '49' and t.res(t.id('uc1'), 'raw') = '82', 'other Red caps 82 at 49');
select t.ok((public.assessment_result(t.id('uc1')) -> 'red_checks') = '[22]'::jsonb, 'the capping Red is named');
select t.rate(t.id('uc1'), 22, 'green');
-- A Red on one tower caps the whole phase
update public.assessment_findings set rating = 'red', evidence_status = 'observed_on_site', buyer_implication = 'Work stopped on Tower B.', public_evidence = 'Site visit', checked_on = '2026-12-16'
 where version_id = t.id('uc1') and check_no = 17 and scope_ref = 'Tower B';
select t.ok(t.res(t.id('uc1'), 'score') = '49', 'a Red on Tower B caps the phase');
select t.ok(t.res(t.id('uc1'), 'score', 'tower', 'Tower A') = '89', 'Tower A keeps its own score');
update public.assessment_findings set rating = null, evidence_status = 'awaiting', public_evidence = null, checked_on = null
 where version_id = t.id('uc1') and check_no = 17 and scope_ref = 'Tower B';
-- Coverage: every gate rated and at least 80% of the others, or Score pending
select t.unrate(t.id('uc1'), n) from unnest(array[5, 8, 15]) n;
select t.ok(t.res(t.id('uc1'), 'score') is null and t.res(t.id('uc1'), 'raw') is not null, 'below 80% of other checks: Score pending');
select t.rate(t.id('uc1'), n, 'green') from unnest(array[5, 8, 15]) n;
select t.unrate(t.id('uc1'), 11);
select t.ok(t.res(t.id('uc1'), 'score') is null, 'a gate not yet checked: Score pending');
select t.rate(t.id('uc1'), 11, 'green', 'source_document');
-- Not applicable is left out of the sum
update public.assessment_findings set rating = 'not_applicable', na_reason = 'QA: no fire clearance needed below 21 m.' where version_id = t.id('uc1') and check_no = 8 and scope_kind = 'phase';
select t.ok(t.res(t.id('uc1'), 'applicable') = '23' and t.res(t.id('uc1'), 'checked') = '21', 'Not applicable leaves the count');
select t.rate(t.id('uc1'), 8, 'green');
select t.ok(t.res(t.id('uc1'), 'score') = '85', 'back to 85');

-- 5. Corridor data: drafted by an editor, approved by a second person, shown only when approved and fresh
insert into public.market_areas (id, name, localities) values ('qa-hebbal', 'QA Hebbal corridor', '{"Hebbal"}');
insert into public.market_areas (id, name, is_qa) values ('qa-hidden', 'QA hidden corridor', true);
insert into public.project_markets values ('qa-uc', 'qa-hebbal');
select t.fails($$insert into public.market_snapshots (market_area_id, as_of, state) values ('qa-hebbal', '2026-12-01', 'approved')$$, 'snapshot inserted as approved');
insert into public.market_snapshots (market_area_id, as_of, months_to_sell, city_months_to_sell, sources)
values ('qa-hebbal', '2026-12-01', 38, 17, '[{"name":"QA source","dated":"2026-12-01"}]');
select t.put('snap', (select id from public.market_snapshots where market_area_id = 'qa-hebbal'));
select t.fails($$select public.approve_market_snapshot(t.id('snap'))$$, 'editor approves a snapshot');
select t.fails($$select public.attach_corridor_data(t.id('uc1'))$$, 'attach before any snapshot is approved');
insert into public.infra_projects (name, kind, status, official_source, last_checked) values ('QA metro line', 'metro', 'under_construction', 'BMRCL', '2026-12-15');
insert into public.infra_projects (name, kind, status, official_source, last_checked, is_qa) values ('QA hidden road', 'road', 'proposed', 'BDA', '2026-12-15', true);
select t.act(null);
select t.ok((select count(*) from public.market_snapshots) = 0, 'anon sees no draft snapshot');
select t.ok((select count(*) from public.market_areas) = 1, 'anon sees no QA corridor');
select t.ok((select count(*) from public.infra_projects) = 1, 'anon sees no QA infrastructure');
select t.fails($$insert into public.infra_projects (name, kind, status, official_source, last_checked) values ('x', 'road', 'operating', 'x', '2026-12-01')$$, 'anon adds infrastructure');
select t.act('00000000-0000-0000-0000-000000000001');
select t.fails($$insert into public.market_areas (id, name) values ('buyer-area', 'Buyer area')$$, 'buyer adds a corridor');
select t.act('00000000-0000-0000-0000-00000000000d');
select public.approve_market_snapshot(t.id('snap'));
select t.blocked($$update public.market_snapshots set months_to_sell = 1 where id = t.id('snap')$$,
  $$(select months_to_sell from public.market_snapshots where id = t.id('snap')) = 38$$, 'approved snapshot edited in place');
insert into public.market_snapshots (market_area_id, as_of, sources) values ('qa-hebbal', '2026-12-10', '[{"name":"QA"}]');
select t.fails($$select public.approve_market_snapshot((select id from public.market_snapshots where as_of = '2026-12-10'))$$, 'approver approves their own snapshot');
select t.act(null);
select t.ok((select count(*) from public.market_snapshots) = 1, 'anon sees the approved snapshot only');
select t.act('00000000-0000-0000-0000-00000000000c');
select t.ok(public.attach_corridor_data(t.id('uc1')) = 7, 'corridor data reaches the seven growth checks');
select t.rate(t.id('uc1'), n, r, 'market_data') from (values (26, 'yellow'), (27, 'green'), (28, 'green'), (30, 'green'), (31, 'yellow'), (32, 'yellow')) x(n, r);
select t.fails($$select t.rate(t.id('uc1'), 29, 'red', 'market_data')$$, 'supply Red with no action');
select t.rate(t.id('uc1'), 29, 'red', 'market_data', 'Ask how many units are unsold.', 'Brickloop advisor');
select t.ok(t.res(t.id('uc1'), 'growth_raw') = '64' and t.res(t.id('uc1'), 'growth_score') = '49', 'growth example: 64 capped at 49 by supply');
select t.ok(t.res(t.id('uc1'), 'growth_band') = 'weak' and t.res(t.id('uc1'), 'growth_data_on') = '2026-12-01', 'Weak signals, with the data date');
select t.ok(t.res(t.id('uc1'), 'score') = '85', 'the Growth outlook never changes the Brickloop Score');
reset role;
select t.ok(private.version_result(t.id('uc1'), 'phase', null, '2027-07-01') ->> 'growth_score' is null, 'data older than six months: Growth outlook pending');
select t.ok(private.version_result(t.id('uc1'), 'phase', null, '2027-07-01') ->> 'score' = '85', 'stale market data does not touch the score');
select t.act('00000000-0000-0000-0000-00000000000c');
select t.unrate(t.id('uc1'), 31);
select t.unrate(t.id('uc1'), 32);
select t.ok(t.res(t.id('uc1'), 'growth_score') is null, 'two growth checks unrated: Growth outlook pending');
select t.rate(t.id('uc1'), 31, 'yellow', 'market_data');
select t.rate(t.id('uc1'), 32, 'yellow', 'market_data');
update public.assessment_findings set snapshot_id = t.id('snap') where version_id = t.id('uc1') and check_no in (31, 32);

-- 6. Submit, then a second person approves; the score is stored at approval
update public.assessment_versions set summary = 'Phase 1: land, approvals and costs checked; Tower B progress not yet seen.' where id = t.id('uc1');
insert into public.assessment_costs (version_id, label, kind, amount_inr, quoted_on) values
  (t.id('uc1'), 'Base price, 2 BHK', 'base_price', 12000000, '2026-12-10'),
  (t.id('uc1'), 'Car park', 'parking', 400000, '2026-12-10');
insert into public.assessment_costs (version_id, label, kind, amount_inr, payable_at, quoted_on) values
  (t.id('uc1'), 'Clubhouse charge', 'mandatory_charge', null, 'At possession', '2026-12-10');
select t.fails($$insert into public.assessment_costs (version_id, label, kind, amount_inr) values (t.id('uc1'), 'Bad', 'tax', -1)$$, 'negative amount');
select t.rate(t.id('uc1'), 19, 'green', 'source_document');
select t.ok(exists (select 1 from unnest(public.assessment_problems(t.id('uc1'))) p where p like 'Check 19%cannot be Green%'), 'all-in cost Green with an unpriced charge');
select t.rate(t.id('uc1'), 19, 'yellow', 'source_document');
select t.fails($$insert into public.assessment_recommendations (version_id, kind, action, reason) values (t.id('uc1'), 'remove_from_shortlist', 'x', 'y')$$,
  'remove from shortlist on a public assessment');
insert into public.assessment_recommendations (version_id, kind, action, reason, conditions, evidence, changes_if, position) values
  (t.id('uc1'), 'shortlist_visit', 'Visit Tower A.', 'Land and approvals check out.', null, null, 'A problem found on site would change this.', 1),
  (t.id('uc1'), 'negotiate', 'Ask the developer to price or waive the clubhouse charge.', 'The quote leaves it unpriced.', 'The clubhouse charge.', 'Quote of 10 Dec 2026.', 'A revised quote.', 2);
-- Stale or unapproved corridor data blocks publishing a growth rating
insert into public.market_areas (id, name) values ('qa-old', 'QA old corridor');
insert into public.market_snapshots (market_area_id, as_of, sources) values ('qa-old', '2026-03-01', '[{"name":"QA"}]');
select t.act('00000000-0000-0000-0000-00000000000d');
select public.approve_market_snapshot((select id from public.market_snapshots where market_area_id = 'qa-old'));
select t.act('00000000-0000-0000-0000-00000000000c');
update public.assessment_findings set snapshot_id = (select id from public.market_snapshots where market_area_id = 'qa-old') where version_id = t.id('uc1') and check_no = 32;
select t.ok(exists (select 1 from unnest(public.assessment_problems(t.id('uc1'))) p where p like 'Check 32%more than six months%'), 'stale market data flagged');
select t.ok(t.res(t.id('uc1'), 'growth_checked') = '6', 'stale market data counts as not yet checked');
update public.assessment_findings set snapshot_id = t.id('snap') where version_id = t.id('uc1') and check_no = 32;
select t.ok(cardinality(public.assessment_problems(t.id('uc1'))) = 0, 'complete draft has no problems: ' || array_to_string(public.assessment_problems(t.id('uc1')), ' | '));
select public.submit_assessment(t.id('uc1'));
select t.blocked($$update public.assessment_findings set buyer_implication = 'changed' where version_id = t.id('uc1') and check_no = 1$$,
  $$not exists (select 1 from public.assessment_findings where buyer_implication = 'changed')$$, 'edit a submitted version');
select t.blocked($$update public.assessment_findings set rating = 'red' where version_id = t.id('uc1') and check_no = 23$$,
  $$not exists (select 1 from public.assessment_findings where version_id = t.id('uc1') and check_no = 23 and rating = 'red')$$, 'recolour a submitted version');
select t.fails($$select public.approve_assessment(t.id('uc1'))$$, 'editor approves');
select t.act('00000000-0000-0000-0000-00000000000b');
select t.fails($$select public.approve_assessment(t.id('uc1'))$$, 'advisor approves');
select t.act(null);
select t.ok((select count(*) from public.assessment_versions) = 0, 'submitted version not public');
select t.act('00000000-0000-0000-0000-00000000000d');
select public.approve_assessment(t.id('uc1'), 'QA approval');

-- 7. Public sees the stored score with its coverage, and approved findings without internal references
select t.act(null);
select t.ok((select count(*) from public.assessment_versions) = 1, 'anon sees the approved version');
select t.ok((select score from public.assessment_versions) = 85 and (select band from public.assessment_versions) = 'strong', 'stored score 85, Strong baseline');
select t.ok((select checked_count from public.assessment_versions) = 22 and (select applicable_count from public.assessment_versions) = 24, 'stored coverage 22 of 24');
select t.ok((select growth_score from public.assessment_versions) = 49 and (select growth_red_checks from public.assessment_versions) = '{29}', 'stored Growth outlook 49, capped by supply');
select t.ok((select jsonb_array_length(scope_scores) from public.assessment_versions) = 2, 'Tower A and Tower B have their own stored results');
select t.ok((select count(*) from public.assessment_findings) = 34, 'anon sees 32 checks and two tower rows');
select t.ok((select amount_inr from public.assessment_costs where label = 'Clubhouse charge') is null, 'unknown charge stays unknown, not zero');
select t.fails($$select * from public.assessment_finding_internal$$, 'anon reads internal references after approval');
select t.fails($$select public.assessment_problems(t.id('uc1'))$$, 'anon calls the staff check');
select t.ok((select count(*) from public.project_markets) = 1, 'anon sees a published project''s corridor');
select t.act('00000000-0000-0000-0000-000000000002');
select t.ok((select count(*) from public.assessment_finding_internal) = 0, 'buyer reads no internal references');

-- 8. A revision keeps the approved one public; the approver must not be the one who submitted
select t.act('00000000-0000-0000-0000-00000000000c');
select t.put('uc2', public.start_assessment_revision((select assessment_id from public.assessment_versions where id = t.id('uc1'))));
select t.ok((select count(*) from public.assessment_findings where version_id = t.id('uc2')) = 34, 'revision copies the findings');
select t.ok((select rating from public.assessment_findings where version_id = t.id('uc2') and check_no = 2) = 'green', 'revision keeps the Green title with its lawyer''s opinion');
select t.ok((select count(*) from public.assessment_findings where version_id = t.id('uc2') and rating is not null) =
            (select count(*) from public.assessment_findings where version_id = t.id('uc1') and rating is not null), 'revision copies every colour');
select t.rate(t.id('uc2'), 13, 'green');
select t.act(null);
select t.ok((select rating from public.assessment_findings where check_no = 13) is null, 'public keeps the approved colours during the revision');
-- The approver works on the revision and submits it: someone else must approve
select t.act('00000000-0000-0000-0000-00000000000d');
select public.submit_assessment(t.id('uc2'));
select t.fails($$select public.approve_assessment(t.id('uc2'))$$, 'approver approves what they submitted');
select public.return_assessment(t.id('uc2'), 'Another approver needed.');
select t.act('00000000-0000-0000-0000-00000000000c');
select public.submit_assessment(t.id('uc2'));
select t.act('00000000-0000-0000-0000-00000000000d');
select public.approve_assessment(t.id('uc2'));
select t.act(null);
select t.ok((select count(*) from public.assessment_versions) = 1, 'one public version after re-approval');
select t.ok((select score from public.assessment_versions) = 89 and (select checked_count from public.assessment_versions) = 23, 'new score stored: 89, 23 of 24');

-- 9. Ready homes: occupancy recorded per building
select t.act('00000000-0000-0000-0000-00000000000c');
update public.assessment_findings set rating = 'not_applicable', na_reason = 'QA: trying to skip it.' where version_id = t.id('rd1') and check_no = 9;
select t.ok(exists (select 1 from unnest(public.assessment_problems(t.id('rd1'))) p where p like 'Check 9%needs its occupancy certificate%'), 'ready home cannot skip the OC');
select t.rate(t.id('rd1'), 9, 'green', 'source_document');
select t.ok(exists (select 1 from unnest(public.assessment_problems(t.id('rd1'))) p where p like 'Check 9%each tower or building%'),
  'ready home needs a building-specific occupancy finding');
select t.ok(exists (select 1 from unnest(public.assessment_problems(t.id('rd1'))) p where p like 'Check 9%name the reviewer%'), 'gate document needs a named reviewer');

-- QA assessments never go public, even when approved
select t.act(null);
select t.ok(not exists (select 1 from public.assessments where project_id = 'qa-ready'), 'QA assessment hidden');
select t.ok(not exists (select 1 from public.project_markets where project_id = 'qa-draft'), 'draft project''s corridor hidden');

-- Second opinion: private to the buyer, advisor and approver
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into public.briefs (id, user_id, kind, payload, contact_channel, assigned_advisor)
values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-000000000001', 'second_opinion',
        '{"projects":["qa-uc"]}', 'phone', '00000000-0000-0000-0000-00000000000b'),
       ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-000000000002', 'general_enquiry',
        '{"message":"hi","intent":"price"}', 'phone', '00000000-0000-0000-0000-00000000000b');
select t.act('00000000-0000-0000-0000-00000000000c');
select t.fails($$select public.create_second_opinion('00000000-0000-0000-0000-0000000000f1')$$, 'listings editor starts a buyer''s second opinion');
select t.act('00000000-0000-0000-0000-00000000000b');
select t.fails($$select public.create_second_opinion('00000000-0000-0000-0000-0000000000f2')$$, 'second opinion from a price request');
select t.put('so', public.create_second_opinion('00000000-0000-0000-0000-0000000000f1'));
update public.second_opinions set inputs = '{"budget_ceiling_inr":13000000,"commute":[{"to":"Workplace","time":"9 am"}]}' where id = t.id('so');
select t.put('h1', public.add_opinion_home(t.id('so'), 'qa-uc', null, 'B-1204', 'tower', 'Tower B'));
select t.ok((select assessment_version_id from public.second_opinion_homes where id = t.id('h1')) = t.id('uc2'), 'approved assessment attached');
select t.ok((select count(*) from public.second_opinion_checks where home_id = t.id('h1')) = 5, 'five private checks preloaded');
select t.put('h2', public.add_opinion_home(t.id('so'), 'qa-ready'));
select t.ok((select assessment_version_id from public.second_opinion_homes where id = t.id('h2')) is null, 'unapproved assessment is not attached');
update public.second_opinion_checks set basis = 'stated_by_buyer', finding = 'requires_resolution', output = 'Known cash required is within budget; clubhouse charge unknown.',
  implication = 'The buyer cannot confirm the full cost yet.', next_action = 'Wait for the revised quote.' where home_id = t.id('h1') and check_key = 'budget';
select t.fails($$update public.second_opinion_checks set basis = 'awaiting', finding = 'acceptable' where home_id = t.id('h1') and check_key = 'commute'$$,
  'acceptable commute with no basis');
update public.second_opinion_checks set basis = 'estimated', finding = 'trade_off', output = 'About 50 minutes at 9 am, estimated from a map.',
  implication = 'Daily commute is long.' where home_id = t.id('h1') and check_key = 'commute';
insert into public.second_opinion_recs (home_id, kind, action, reason, changes_if) values
  (t.id('h2'), 'remove_from_shortlist', 'Drop this home.', 'It is over the buyer''s budget.', 'A price cut below the ceiling.');
insert into public.second_opinion_recs (home_id, kind, action, reason, conditions, changes_if) values
  (t.id('h1'), 'shortlist_visit', 'Visit unit B-1204 at 6 pm.', 'Noise is the deciding trade-off.', null, 'If traffic noise is too high.'),
  (t.id('h1'), 'hold_before_paying', 'Hold the booking amount.', 'Clubhouse charge unpriced.', 'Revised quote.', 'Quote within budget.');
update public.second_opinion_homes set next_verification = 'Hear the traffic at 6 pm from B-1204.' where id = t.id('h1');
update public.second_opinion_homes set next_verification = 'None needed.' where id = t.id('h2');
update public.second_opinions set summary = 'Tower B unit fits only if the clubhouse charge is small.' where id = t.id('so');
select t.fails($$update public.second_opinions set state = 'shared' where id = t.id('so')$$, 'advisor sets shared directly');
select public.submit_second_opinion(t.id('so'));
-- Buyer cannot see it before it is shared
select t.act('00000000-0000-0000-0000-000000000001');
select t.ok((select count(*) from public.second_opinions) = 0, 'buyer sees nothing before sharing');
select t.act('00000000-0000-0000-0000-00000000000b');
select t.fails($$select public.share_second_opinion(t.id('so'))$$, 'advisor shares');
select t.act('00000000-0000-0000-0000-00000000000d');
select public.share_second_opinion(t.id('so'), 'Approved');
select t.act('00000000-0000-0000-0000-000000000001');
select t.ok((select count(*) from public.second_opinions) = 1, 'buyer sees their shared opinion');
select t.ok((select count(*) from public.second_opinion_recs) = 3, 'buyer sees their private recommendations, remove included');
select t.ok((select count(*) from public.enquiry_events where visible_to_client) >= 1, 'buyer is told it is ready');
select t.blocked($$update public.second_opinions set summary = 'mine' where id = t.id('so')$$,
  $$not exists (select 1 from public.second_opinions where summary = 'mine')$$, 'buyer edits the opinion');
select t.act('00000000-0000-0000-0000-000000000002');
select t.ok((select count(*) from public.second_opinions) = 0, 'other buyer sees no opinion');
select t.ok((select count(*) from public.second_opinion_homes) = 0, 'other buyer sees no homes');
select t.ok((select count(*) from public.second_opinion_checks) = 0, 'other buyer sees no private checks');
select t.ok((select count(*) from public.second_opinion_recs) = 0, 'other buyer sees no private recommendations');
select t.act(null);
select t.fails($$select * from public.second_opinions$$, 'anon reads second opinions');
select t.fails($$select * from public.second_opinion_recs$$, 'anon reads private recommendations');
select t.act('00000000-0000-0000-0000-00000000000c');
select t.ok((select count(*) from public.second_opinions) = 0, 'listings editor sees no buyer opinion');

-- Audit keeps no buyer details
reset role;
select t.ok(not exists (select 1 from public.audit_log where table_name = 'second_opinions' and (after ? 'inputs' or after ? 'summary')),
  'audit log holds no buyer inputs');
select t.ok(exists (select 1 from public.audit_log where table_name = 'assessment_versions' and after ->> 'state' = 'approved'), 'approval audited');

select 'ALL PASSED';
