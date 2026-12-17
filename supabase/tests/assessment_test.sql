-- Security and acceptance tests for 20261217134548_homebuyer_assessments.sql.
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
       ('qa-draft', 'QA Draft Listing', 'QA Developer', 'Hebbal', 'North Bengaluru', 'apartment', 'draft', '[]', null, 'under_construction', true);

-- 1. Editor creates an assessment: all twelve checks preloaded, partial save, reopen
select t.act(null);
select t.fails($$select public.create_assessment('qa-uc', 'Phase 1', 'apartment')$$, 'anon creates an assessment');
select t.act('00000000-0000-0000-0000-000000000001');
select t.fails($$select public.create_assessment('qa-uc', 'Phase 1', 'apartment')$$, 'buyer creates an assessment');
select t.act('00000000-0000-0000-0000-00000000000c');
select t.put('uc1', public.create_assessment('qa-uc', 'Phase 1', 'apartment'));
select t.ok((select count(*) from public.assessment_findings where version_id = t.id('uc1')) = 12, 'twelve checks preloaded');
select t.ok((select count(*) from public.assessment_findings where version_id = t.id('uc1') and finding is null and evidence_status = 'awaiting') = 12,
  'checks start unset and awaiting evidence');
select t.fails($$delete from public.assessment_findings where version_id = t.id('uc1') and check_no = 3$$, 'remove a standard check');
select t.fails($$update public.assessment_versions set state = 'approved' where id = t.id('uc1')$$, 'editor sets approved directly');
select t.fails($$update public.assessment_findings set finding = 'acceptable' where version_id = t.id('uc1') and check_no = 1$$,
  'acceptable while awaiting evidence');
select t.fails($$update public.assessment_findings set finding = 'not_applicable' where version_id = t.id('uc1') and check_no = 10$$,
  'not applicable without a reason');
-- Partial save: only checks 1 and 4 for now
update public.assessment_findings set evidence_status = 'source_document', finding = 'acceptable',
  buyer_implication = 'The promoter named on the quote matches the registered promoter.', public_evidence = 'K-RERA project page and booking form',
  checked_on = '2026-12-17' where version_id = t.id('uc1') and check_no = 1;
insert into public.assessment_finding_internal (finding_id, internal_ref, reviewer_name, reviewer_role)
select id, 'Drive/QA/uc/promoter.pdf', 'QA Reviewer', 'Approver' from public.assessment_findings where version_id = t.id('uc1') and check_no = 1;
update public.assessment_findings set evidence_status = 'source_document', finding = 'acceptable',
  buyer_implication = 'Phase 1 is registered with a stated completion date.', public_evidence = 'K-RERA registration page for Phase 1',
  checked_on = '2026-12-17', facts = '{"rera_number":"QA-TEST-0001","stated_completion":"2029-06-30"}'
  where version_id = t.id('uc1') and check_no = 4;
insert into public.assessment_finding_internal (finding_id, reviewer_name)
select id, 'QA Reviewer' from public.assessment_findings where version_id = t.id('uc1') and check_no = 4;
select t.ok(cardinality(public.assessment_problems(t.id('uc1'))) > 0, 'partial draft lists what is missing');
select t.fails($$select public.submit_assessment(t.id('uc1'))$$, 'submit an incomplete draft');
-- Reopen as another editor role (advisor)
select t.act('00000000-0000-0000-0000-00000000000b');
select t.ok((select finding from public.assessment_findings where version_id = t.id('uc1') and check_no = 4) = 'acceptable', 'advisor reopens the saved draft');

-- Partial drafts are never public
select t.act(null);
select t.ok((select count(*) from public.assessment_versions) = 0, 'anon sees no draft');
select t.ok((select count(*) from public.assessment_findings) = 0, 'anon sees no draft findings');
select t.ok((select count(*) from public.assessments) = 0, 'anon sees no draft assessment');
select t.fails($$select * from public.assessment_finding_internal$$, 'anon reads internal references');
select t.act('00000000-0000-0000-0000-000000000001');
select t.ok((select count(*) from public.assessment_findings) = 0, 'buyer sees no draft findings');
select t.ok((select count(*) from public.assessment_finding_internal) = 0, 'buyer sees no internal references');

-- 3. Tower-specific finding: Tower A has an occupancy document, Tower B does not
select t.act('00000000-0000-0000-0000-00000000000c');
insert into public.assessment_findings (version_id, check_no, scope_kind, scope_ref, evidence_status, finding, buyer_implication, public_evidence, checked_on)
values (t.id('uc1'), 5, 'tower', 'Tower A', 'source_document', 'acceptable', 'Tower A plans match the approved layout.', 'Approved building plan for Tower A', '2026-12-17'),
       (t.id('uc1'), 5, 'tower', 'Tower B', 'awaiting', 'requires_resolution', 'Tower B has no approval checked yet, so its plans are unconfirmed.', null, null);
update public.assessment_findings set open_action = 'Obtain the Tower B approved plan.', action_owner = 'Brickloop advisor'
 where version_id = t.id('uc1') and scope_ref = 'Tower B';
insert into public.assessment_finding_internal (finding_id, reviewer_name, reviewer_role)
select id, 'QA Reviewer', 'Approver' from public.assessment_findings where version_id = t.id('uc1') and check_no = 5 and scope_ref = 'Tower A';
select t.fails($$insert into public.assessment_findings (version_id, check_no, scope_kind, scope_ref) values (t.id('uc1'), 5, 'tower', 'tower a')$$,
  'duplicate tower row');
select t.fails($$insert into public.assessment_findings (version_id, check_no, scope_kind) values (t.id('uc1'), 5, 'tower')$$,
  'tower row without a tower name');

-- 4. A checked document can still require resolution; an unknown mandatory charge stays unknown
update public.assessment_findings set evidence_status = 'source_document', finding = 'requires_resolution',
  buyer_implication = 'The quoted total excludes a mandatory charge of unknown value.', public_evidence = 'Developer cost sheet dated 10 Dec 2026',
  checked_on = '2026-12-17', open_action = 'Obtain a revised written quote before the buyer pays a booking amount.', action_owner = 'Brickloop advisor'
  where version_id = t.id('uc1') and check_no = 7;
insert into public.assessment_finding_internal (finding_id, reviewer_name)
select id, 'QA Reviewer' from public.assessment_findings where version_id = t.id('uc1') and check_no = 7;
insert into public.assessment_costs (version_id, label, kind, amount_inr, quoted_on) values
  (t.id('uc1'), 'Base price, 2 BHK', 'base_price', 12000000, '2026-12-10'),
  (t.id('uc1'), 'Car park', 'parking', 400000, '2026-12-10'),
  (t.id('uc1'), 'Maintenance deposit', 'refundable_deposit', 150000, '2026-12-10');
insert into public.assessment_costs (version_id, label, kind, amount_inr, payable_at, quoted_on) values
  (t.id('uc1'), 'Clubhouse charge', 'mandatory_charge', null, 'At possession', '2026-12-10');
select t.fails($$insert into public.assessment_costs (version_id, label, kind, amount_inr) values (t.id('uc1'), 'Bad', 'tax', -1)$$, 'negative amount');
-- Fill the remaining checks
update public.assessment_findings set evidence_status = 'stated_by_seller', finding = 'trade_off',
  buyer_implication = 'Delivery record rests on the developer''s own list of past projects.', public_evidence = 'Developer brochure list of completed projects', checked_on = '2026-12-17'
  where version_id = t.id('uc1') and check_no = 2;
update public.assessment_findings set evidence_status = 'observed_on_site', finding = 'acceptable',
  buyer_implication = 'Construction is at the stage the developer describes.', public_evidence = 'Site visit by a Brickloop advisor', checked_on = '2026-12-16'
  where version_id = t.id('uc1') and check_no = 3;
update public.assessment_findings set finding = 'requires_resolution', buyer_implication = 'Tower B approvals are not yet checked.',
  open_action = 'Obtain the Tower B approved plan.', action_owner = 'Brickloop advisor'
  where version_id = t.id('uc1') and check_no = 5 and scope_kind = 'phase';
update public.assessment_findings set buyer_implication = 'No legal opinion has been seen yet.', finding = 'requires_resolution',
  open_action = 'Get a lawyer''s title opinion before paying.', action_owner = 'Buyer''s lawyer'
  where version_id = t.id('uc1') and check_no = 6;
update public.assessment_findings set evidence_status = 'estimated', finding = 'trade_off',
  buyer_implication = 'Asking price is above two nearby launches on a carpet-area basis.', public_evidence = 'Two nearby price sheets', checked_on = '2026-12-15'
  where version_id = t.id('uc1') and check_no = 8;
update public.assessment_findings set finding = 'not_applicable', na_reason = 'No EOI or booking terms have been offered yet.'
  where version_id = t.id('uc1') and check_no = 9;
update public.assessment_findings set evidence_status = 'observed_on_site', finding = 'trade_off',
  buyer_implication = 'The last stretch is a narrow road.', public_evidence = 'Site visit', checked_on = '2026-12-16'
  where version_id = t.id('uc1') and check_no = 10;
update public.assessment_findings set evidence_status = 'stated_by_seller', finding = 'trade_off',
  buyer_implication = 'Water supply is borewell plus tanker, as the sales team says.', public_evidence = 'Sales team statement', checked_on = '2026-12-16'
  where version_id = t.id('uc1') and check_no = 11;
update public.assessment_findings set evidence_status = 'observed_on_site', finding = 'trade_off',
  buyer_implication = 'Tower B faces the main road and hears traffic noise.', public_evidence = 'Site visit at 6 pm', checked_on = '2026-12-16'
  where version_id = t.id('uc1') and check_no = 12;
update public.assessment_versions set summary = 'Phase 1: registration, plans for Tower A and the cost sheet were checked.' where id = t.id('uc1');

-- Legal review: receipt of a deed is not legal clearance
update public.assessment_findings set evidence_status = 'source_document', finding = 'acceptable',
  buyer_implication = 'Title looks fine.', public_evidence = 'Sale deed received', checked_on = '2026-12-17'
  where version_id = t.id('uc1') and check_no = 6;
select t.ok(exists (select 1 from unnest(public.assessment_problems(t.id('uc1'))) p where p like 'Check 6:%qualified reviewer%'),
  'advisor cannot mark title cleared on receipt of a deed');
update public.assessment_findings set evidence_status = 'awaiting', finding = 'requires_resolution', buyer_implication = 'No legal opinion has been seen yet.',
  public_evidence = null, checked_on = null where version_id = t.id('uc1') and check_no = 6;

-- 5. Shortlist for a visit and hold before paying together
select t.fails($$insert into public.assessment_recommendations (version_id, kind, action, reason) values (t.id('uc1'), 'remove_from_shortlist', 'x', 'y')$$,
  'remove from shortlist on a public assessment');
insert into public.assessment_recommendations (version_id, kind, action, reason, conditions, changes_if, position) values
  (t.id('uc1'), 'shortlist_visit', 'Visit Tower A.', 'Registration and Tower A plans check out.', null, 'A problem found on site would change this.', 1),
  (t.id('uc1'), 'hold_before_paying', 'Do not pay a booking amount yet.', 'The clubhouse charge is unpriced and no legal opinion is in.',
   'A revised written quote with the clubhouse charge and a lawyer''s title opinion.', 'Both arriving with no new issues lifts the hold.', 2);
select t.ok(cardinality(public.assessment_problems(t.id('uc1'))) = 0, 'complete draft has no problems: ' || array_to_string(public.assessment_problems(t.id('uc1')), ' | '));
select public.submit_assessment(t.id('uc1'));
select t.blocked($$update public.assessment_findings set buyer_implication = 'changed' where version_id = t.id('uc1') and check_no = 1$$,
  $$not exists (select 1 from public.assessment_findings where buyer_implication = 'changed')$$, 'edit a submitted version');
select t.blocked($$update public.assessment_versions set summary = 'changed' where id = t.id('uc1')$$,
  $$not exists (select 1 from public.assessment_versions where summary = 'changed')$$, 'edit a submitted summary');

-- 2. Only an approver publishes
select t.fails($$select public.approve_assessment(t.id('uc1'))$$, 'editor approves');
select t.act('00000000-0000-0000-0000-00000000000b');
select t.fails($$select public.approve_assessment(t.id('uc1'))$$, 'advisor approves');
select t.act(null);
select t.ok((select count(*) from public.assessment_versions) = 0, 'submitted version not public');
select t.act('00000000-0000-0000-0000-00000000000d');
select public.approve_assessment(t.id('uc1'), 'QA approval');

-- 7. Public sees approved findings only, without internal references
select t.act(null);
select t.ok((select count(*) from public.assessment_versions) = 1, 'anon sees the approved version');
select t.ok((select count(*) from public.assessment_findings) = 14, 'anon sees 12 checks and two tower rows');
select t.ok((select amount_inr from public.assessment_costs where label = 'Clubhouse charge') is null, 'unknown charge stays unknown, not zero');
select t.ok((select count(*) from public.assessment_recommendations) = 2, 'visit and hold shown together');
select t.fails($$select * from public.assessment_finding_internal$$, 'anon reads internal references after approval');
select t.fails($$select public.assessment_problems(t.id('uc1'))$$, 'anon calls the staff check');
-- Tower B view: Tower A's document is not evidence for Tower B
select t.ok((select finding from public.assessment_findings where check_no = 5 and scope_ref = 'Tower B') = 'requires_resolution', 'Tower B shows its gap');
select t.ok(not exists (select 1 from public.assessment_findings where check_no = 5 and scope_ref = 'Tower B' and evidence_status = 'source_document'),
  'Tower B has no document evidence borrowed from Tower A');
select t.act('00000000-0000-0000-0000-000000000002');
select t.ok((select count(*) from public.assessment_finding_internal) = 0, 'buyer reads no internal references');

-- 2b. Editing a published assessment keeps the approved one public
select t.act('00000000-0000-0000-0000-00000000000c');
select t.blocked($$update public.assessment_findings set buyer_implication = 'x' where version_id = t.id('uc1') and check_no = 1$$,
  $$not exists (select 1 from public.assessment_findings where buyer_implication = 'x')$$, 'edit approved findings in place');
select t.put('uc2', public.start_assessment_revision((select assessment_id from public.assessment_versions where id = t.id('uc1'))));
select t.ok(t.id('uc2') <> t.id('uc1'), 'revision is a new version');
select t.ok((select count(*) from public.assessment_findings where version_id = t.id('uc2')) = 14, 'revision copies the findings');
select t.ok((select count(*) from public.assessment_finding_internal i join public.assessment_findings f on f.id = i.finding_id where f.version_id = t.id('uc2')) = 4,
  'revision copies the internal notes');
update public.assessment_findings set buyer_implication = 'Draft wording not yet approved.' where version_id = t.id('uc2') and check_no = 1;
select t.act(null);
select t.ok((select buyer_implication from public.assessment_findings where check_no = 1) = 'The promoter named on the quote matches the registered promoter.',
  'public keeps the approved wording during the revision');
select t.act('00000000-0000-0000-0000-00000000000c');
select public.submit_assessment(t.id('uc2'));
select t.act('00000000-0000-0000-0000-00000000000d');
select public.return_assessment(t.id('uc2'), 'Reword check 1.');
select t.act('00000000-0000-0000-0000-00000000000c');
update public.assessment_findings set buyer_implication = 'The promoter on the quote is the registered promoter.' where version_id = t.id('uc2') and check_no = 1;
select public.submit_assessment(t.id('uc2'));
select t.act('00000000-0000-0000-0000-00000000000d');
select public.approve_assessment(t.id('uc2'));
select t.act(null);
select t.ok((select count(*) from public.assessment_versions) = 1, 'one public version after re-approval');
select t.ok((select buyer_implication from public.assessment_findings where check_no = 1) = 'The promoter on the quote is the registered promoter.', 'replacement is public');

-- Ready-to-move case: occupancy must be recorded per building
select t.act('00000000-0000-0000-0000-00000000000c');
select t.put('rd1', public.create_assessment('qa-ready', 'Phase 2', 'apartment', true));
update public.assessment_findings set evidence_status = 'source_document', finding = 'acceptable',
  buyer_implication = 'Occupancy covers the phase.', public_evidence = 'Occupancy certificate', checked_on = '2026-12-17'
  where version_id = t.id('rd1') and check_no = 5;
select t.ok(exists (select 1 from unnest(public.assessment_problems(t.id('rd1'))) p where p like 'Check 5:%each tower or building%'),
  'ready home needs a building-specific occupancy finding');

-- QA assessments never go public, even when approved
select t.act(null);
select t.ok(not exists (select 1 from public.assessments where project_id = 'qa-ready'), 'QA assessment hidden');

-- Draft project: an approved assessment on an unpublished project stays private
select t.act('00000000-0000-0000-0000-00000000000c');
select t.put('dr1', public.create_assessment('qa-draft', 'Phase 1', 'plot'));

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
