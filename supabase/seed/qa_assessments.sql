-- Three labelled QA cases for the 32-check Bangalore assessment. Run once, as the database owner (SQL editor),
-- after 20261217160000_bangalore_assessment.sql. All three projects stay in draft (never listed publicly), every
-- assessment is marked is_qa, and the QA corridor and infrastructure are marked is_qa, so nothing here reaches the
-- public site even when approved. Every name and figure is invented for testing and says so.
-- Undo: delete from public.projects where id in ('qa-assess-uc', 'qa-assess-ready', 'qa-assess-plot');
--       delete from public.infra_projects where is_qa; delete from public.market_areas where is_qa;

begin;

insert into public.projects (id, name, developer, locality, micro_market, home_type, listing_state, sources, checked_on, sales_stage, is_sample)
values ('qa-assess-uc', 'QA test: under-construction apartments', 'QA test developer', 'Hebbal', 'North Bengaluru', 'apartment', 'draft', '["QA test data"]', '2026-12-17', 'under_construction', true),
       ('qa-assess-ready', 'QA test: ready-to-move apartments', 'QA test developer', 'Whitefield', 'East Bengaluru', 'apartment', 'draft', '["QA test data"]', '2026-12-17', 'ready_to_move', true),
       ('qa-assess-plot', 'QA test: plotted layout', 'QA test developer', 'Devanahalli', 'North Bengaluru', 'plot', 'draft', '["QA test data"]', '2026-12-17', 'under_construction', true)
on conflict (id) do nothing;

-- One rating on one row. Used only by this seed.
create function pg_temp.rate(v uuid, n int, r text, ev text, implication text, evidence text, d date,
  action text default null, owner text default null, scope public.scope_kind default 'phase', ref text default null)
returns uuid language plpgsql as $$
declare f uuid;
begin
  if scope = 'phase' then
    update public.assessment_findings set rating = r::public.check_rating, evidence_status = ev::public.evidence_status, buyer_implication = implication,
      public_evidence = evidence, checked_on = d, open_action = action, action_owner = owner, na_reason = null
     where version_id = v and check_no = n and scope_kind = 'phase' returning id into f;
  else
    insert into public.assessment_findings (version_id, check_no, scope_kind, scope_ref, rating, evidence_status, buyer_implication,
      public_evidence, checked_on, open_action, action_owner, position)
    values (v, n, scope, ref, r::public.check_rating, ev::public.evidence_status, implication, evidence, d, action, owner, 1) returning id into f;
  end if;
  return f;
end $$;
-- The 32 phase rows, with Not applicable pre-set where a check does not fit, as create_assessment does.
create function pg_temp.rows(v uuid, kind public.property_kind, stage public.sales_stage) returns void language sql as $$
  insert into public.assessment_findings (version_id, check_no, position, rating, na_reason)
  select v, c.n, 0, case when r is not null then 'not_applicable'::public.check_rating end, r
    from public.assessment_checks c cross join lateral private.check_na_reason(c.n, kind, stage) r;
$$;

do $$
declare a uuid; v uuid; snap uuid; m uuid; rr uuid; park uuid;
begin
  ------------------------------------------------------------------ QA corridor, used by case 1
  insert into public.market_areas (id, name, localities, note, is_qa)
  values ('qa-north', 'QA test corridor (North)', '{"Hebbal (QA)","Yelahanka (QA)"}', 'QA test corridor. Every figure is invented.', true);
  insert into public.market_snapshots (market_area_id, as_of, state, price_level, price_change_3y_pct, price_change_5y_pct, city_price_change_5y_pct,
    rate_low_inr_sqft, rate_high_inr_sqft, rent_low_inr, rent_high_inr, rent_note, unsold_units, months_to_sell, city_months_to_sell,
    launches_12m, resales_12m, summary, sources, approved_at)
  values ('qa-north', '2026-12-01', 'approved', 'city', 18.0, 34.0, 31.0, 9000, 12500, 32000, 45000, '2 BHK, QA test figures', 14200, 38, 17,
    9, 120, 'QA test snapshot. Prices beat the city; unsold stock would take more than twice the city average to sell.',
    '[{"name":"QA test source","url":"https://example.test/qa","dated":"2026-12-01","covers":"All figures in this QA snapshot"}]', now())
  returning id into snap;
  insert into public.infra_projects (name, kind, status, official_source, target, last_checked, note, is_qa) values
    ('QA test metro line', 'metro', 'under_construction', 'BMRCL (QA)', 'Mar 2028 (QA)', '2026-12-15', 'QA test item.', true) returning id into m;
  insert into public.infra_projects (name, kind, status, official_source, target, last_checked, note, is_qa) values
    ('QA test ring road', 'road', 'sanctioned', 'BDA (QA)', null, '2026-12-15', 'QA test item. Land not yet acquired.', true) returning id into rr;
  insert into public.infra_projects (name, kind, status, official_source, target, last_checked, note, is_qa) values
    ('QA test business park', 'business_park', 'operating', 'KIADB (QA)', null, '2026-12-15', 'QA test item.', true) returning id into park;
  insert into public.infra_areas values (m, 'qa-north'), (rr, 'qa-north'), (park, 'qa-north');
  insert into public.project_markets values ('qa-assess-uc', 'qa-north');
  insert into public.project_infra values ('qa-assess-uc', m, 2.1, 'Nearest planned station (QA)'), ('qa-assess-uc', rr, 4.0, null), ('qa-assess-uc', park, 6.5, null);

  ------------------------------------------------------------------ Case 1: under-construction apartment phase, approved
  -- The worked example on How we assess: 8 gates Green, 9 Green, 5 Yellow, 2 not yet checked: 85, Strong baseline, 22 of 24.
  -- Tower B's progress was not checked, so Tower B shows a gap rather than borrowing Tower A's Green.
  -- The dated quote lists a mandatory clubhouse charge with no amount: Yellow on all-in cost, never ₹0, never in the total.
  -- Growth outlook: supply Red caps 64 at 49, Weak signals.
  insert into public.assessments (project_id, phase, property_kind, is_qa) values ('qa-assess-uc', 'Phase 1 (QA)', 'apartment', true) returning id into a;
  insert into public.assessment_versions (assessment_id, version_no, state, summary, approved_at)
  values (a, 1, 'approved', 'QA test case. Phase 1, Towers A and B, reviewed from the developer''s documents and one site visit.', now()) returning id into v;
  perform pg_temp.rows(v, 'apartment', 'under_construction');
  -- The lawyer's opinion goes in before title can be Green
  insert into public.assessment_finding_internal (finding_id, internal_ref, reviewer_name, reviewer_role, reviewed_on, specialist_name, specialist_role, opinion_ref, opinion_scope, opinion_on)
  select id, 'QA test file', 'QA test reviewer', 'QA test role', '2026-12-12', 'QA test lawyer', 'Advocate (QA)', 'QA-OPINION-1', 'Title to the whole Phase 1 land, 30 years (QA)', '2026-12-11'
    from public.assessment_findings where version_id = v and check_no = 2;
  perform pg_temp.rate(v, 1, 'green', 'source_document', 'The land has A-khata and an e-Khata is issued.', 'QA test: e-Khata record viewed.', '2026-12-10');
  perform pg_temp.rate(v, 2, 'green', 'source_document', 'A lawyer found the title chain clean for 30 years.', 'QA test: lawyer''s written title opinion read.', '2026-12-11');
  perform pg_temp.rate(v, 3, 'green', 'source_document', 'The whole parcel is converted and the zone allows housing.', 'QA test: conversion order read.', '2026-12-10');
  perform pg_temp.rate(v, 4, 'green', 'source_document', 'No acquisition or road-widening notice covers the land.', 'QA test: notices checked.', '2026-12-10');
  perform pg_temp.rate(v, 5, 'green', 'source_document', 'Shares under the joint development are clear, and your undivided share is stated.', 'QA test: JDA and share schedule read.', '2026-12-10');
  perform pg_temp.rate(v, 6, 'green', 'source_document', 'The seller is the registered promoter for this phase.', 'QA test: K-RERA record QA-TEST-0001 viewed.', '2026-12-10');
  perform pg_temp.rate(v, 7, 'green', 'source_document', 'The approved plan covers both towers as they are being sold.', 'QA test: sanctioned plan and commencement certificate read.', '2026-12-11');
  perform pg_temp.rate(v, 8, 'green', 'source_document', 'Fire clearance is on record for both towers.', 'QA test: fire NOC read.', '2026-12-11');
  perform pg_temp.rate(v, 10, 'green', 'source_document', 'Two banks have approved loans for this phase.', 'QA test: approval letters read.', '2026-12-11');
  perform pg_temp.rate(v, 11, 'green', 'source_document', 'The nearest lake is well outside its buffer.', 'QA test: distance measured on the survey sketch.', '2026-12-11');
  perform pg_temp.rate(v, 12, 'green', 'observed_on_site', 'No stormwater drain on or beside the site.', 'QA test: boundary walked on the visit.', '2026-12-12');
  perform pg_temp.rate(v, 14, 'yellow', 'stated_by_seller', 'Water comes from borewells until the city connection, as the developer reports.', 'QA test: developer statement; not observed in summer.', '2026-12-12');
  perform pg_temp.rate(v, 15, 'green', 'source_document', 'A sewage treatment plant and power load are approved.', 'QA test: approvals read.', '2026-12-11');
  perform pg_temp.rate(v, 16, 'yellow', 'source_document', 'Both earlier projects were handed over, one about eight months late.', 'QA test: completion certificates compared.', '2026-12-10');
  perform pg_temp.rate(v, 17, 'green', 'observed_on_site', 'Work on Tower A matches the stage the developer reports.', 'QA test: Tower A slab 9 of 18 on the visit date.', '2026-12-12', null, null, 'tower', 'Tower A');
  insert into public.assessment_findings (version_id, check_no, scope_kind, scope_ref, evidence_status, open_action, action_owner, position)
  values (v, 17, 'tower', 'Tower B', 'awaiting', 'See Tower B on the next visit.', 'Brickloop advisor', 2);
  perform pg_temp.rate(v, 18, 'green', 'source_document', 'No insolvency case or stay against the developer.', 'QA test: court and K-RERA complaint search.', '2026-12-10');
  perform pg_temp.rate(v, 19, 'yellow', 'source_document', 'The quoted total leaves out a mandatory clubhouse charge of unknown value.', 'QA test: dated quote lists the clubhouse charge with no amount.', '2026-12-09');
  perform pg_temp.rate(v, 20, 'green', 'source_document', 'Carpet area is stated and a covered parking space is allotted.', 'QA test: draft agreement read.', '2026-12-09');
  perform pg_temp.rate(v, 21, 'yellow', 'estimated', 'The asking price is a little above two nearby launches.', 'QA test: two nearby projects compared on carpet area.', '2026-12-12');
  perform pg_temp.rate(v, 22, 'green', 'source_document', 'Booking money goes to the developer and the refund terms are written down.', 'QA test: booking form terms read.', '2026-12-09');
  perform pg_temp.rate(v, 23, 'green', 'observed_on_site', 'The approach road is paved, and the rush-hour trip was reasonable.', 'QA test: driven at 9 am.', '2026-12-12');
  perform pg_temp.rate(v, 24, 'yellow', 'observed_on_site', 'The west side of Tower A faces a busy road.', 'QA test: traffic noise noted at 6 pm.', '2026-12-12');
  perform pg_temp.rate(v, 25, 'green', 'observed_on_site', 'A school, a hospital and shops are within about 5 km.', 'QA test: visited.', '2026-12-12');
  -- Flood history (13) is left not yet checked.
  update public.assessment_findings set open_action = 'Ask residents nearby about last monsoon.', action_owner = 'Brickloop advisor' where version_id = v and check_no = 13;
  update public.assessment_findings set snapshot_id = snap, evidence_status = 'market_data' where version_id = v and check_no between 26 and 32;
  perform pg_temp.rate(v, 26, 'yellow', 'market_data', 'A metro station 2 km away is being built, with an official target date.', 'QA test: BMRCL status page (QA).', '2026-12-15');
  perform pg_temp.rate(v, 27, 'green', 'market_data', 'The roads serving the site are built.', 'QA test: observed and checked against BDA (QA).', '2026-12-15');
  perform pg_temp.rate(v, 28, 'green', 'market_data', 'An operating business park is about 25 minutes away at rush hour.', 'QA test: KIADB list (QA).', '2026-12-15');
  perform pg_temp.rate(v, 29, 'red', 'market_data', 'Unsold homes in this corridor would take more than twice the city average to sell.', 'QA test snapshot, 1 Dec 2026: 38 months against 17 for the city.', '2026-12-15', 'Ask the developer how many units in this phase are unsold.', 'Brickloop advisor');
  perform pg_temp.rate(v, 30, 'green', 'market_data', 'Prices here rose a little faster than the city over five years.', 'QA test snapshot, 1 Dec 2026, city-level index.', '2026-12-15');
  perform pg_temp.rate(v, 31, 'yellow', 'market_data', 'Rents are below the corridor''s usual yield on this price.', 'QA test snapshot, 1 Dec 2026.', '2026-12-15');
  perform pg_temp.rate(v, 32, 'yellow', 'market_data', 'Few resales nearby so far.', 'QA test snapshot, 1 Dec 2026.', '2026-12-15');

  insert into public.assessment_finding_internal (finding_id, internal_ref, reviewer_name, reviewer_role, reviewed_on)
  select id, 'QA test file', 'QA test reviewer', 'QA test role', '2026-12-12' from public.assessment_findings
   where version_id = v and evidence_status = 'source_document' and check_no <> 2;

  insert into public.assessment_costs (version_id, label, kind, refundable, amount_inr, payable_at, quoted_on, position) values
  (v, 'Base price (QA)', 'base_price', false, 9500000, 'As per the payment plan', '2026-12-09', 0),
  (v, 'Car parking (QA)', 'parking', false, 400000, 'At agreement', '2026-12-09', 1),
  (v, 'GST as quoted (QA)', 'tax', false, 495000, 'With each instalment', '2026-12-09', 2),
  (v, 'Maintenance deposit (QA)', 'refundable_deposit', true, 100000, 'At possession', '2026-12-09', 3),
  (v, 'Clubhouse charge (QA)', 'mandatory_charge', false, null, 'At possession', '2026-12-09', 4);

  insert into public.assessment_recommendations (version_id, kind, action, reason, conditions, evidence, changes_if, position) values
  (v, 'shortlist_visit', 'Visit Tower A and look at the east-facing units.', 'Land, title and approvals are clear for this stage.', null, null, 'A problem found on Tower B''s progress would change this.', 0),
  (v, 'negotiate', 'Ask the developer to price or waive the clubhouse charge.', 'The quote leaves the clubhouse charge without an amount.', 'The clubhouse charge, in a revised written quote.', 'Dated quote of 9 Dec 2026 (QA).', 'A revised quote with the amount.', 1);
  perform private.store_results(v);

  ------------------------------------------------------------------ Case 2: ready-to-move phase, draft
  -- Occupancy is recorded per building: Building 1 has its certificate, Building 2 shows a gap. For testing submit and approve.
  insert into public.assessments (project_id, phase, property_kind, is_qa) values ('qa-assess-ready', 'Phase 2 (QA)', 'apartment', true) returning id into a;
  insert into public.assessment_versions (assessment_id, version_no, state, summary)
  values (a, 1, 'draft', 'QA test case. Ready-to-move phase, Buildings 1 and 2. Draft, for testing submit and approve.') returning id into v;
  perform pg_temp.rows(v, 'apartment', 'ready_to_move');
  perform pg_temp.rate(v, 1, 'green', 'source_document', 'A-khata with an e-Khata for each flat.', 'QA test: e-Khata records viewed.', '2026-12-14');
  perform pg_temp.rate(v, 2, 'yellow', 'stated_by_seller', 'Title has not been reviewed by a lawyer yet.', 'QA test: the developer says title is clear; no legal opinion seen.', '2026-12-14', 'Get a lawyer''s title opinion before any booking amount is paid.', 'Buyer''s lawyer');
  perform pg_temp.rate(v, 6, 'green', 'source_document', 'The seller is the registered promoter.', 'QA test: K-RERA record QA-TEST-0002 viewed.', '2026-12-14');
  perform pg_temp.rate(v, 9, 'yellow', 'source_document', 'Occupancy is confirmed for Building 1 only, so the choice of building matters.', 'QA test: occupancy certificate names Building 1 only.', '2026-12-14');
  perform pg_temp.rate(v, 9, 'green', 'source_document', 'Building 1 has an occupancy certificate.', 'QA test: occupancy certificate names Building 1.', '2026-12-14', null, null, 'building', 'Building 1');
  insert into public.assessment_findings (version_id, check_no, scope_kind, scope_ref, evidence_status, open_action, action_owner, position)
  values (v, 9, 'building', 'Building 2', 'awaiting', 'Ask for the occupancy certificate that names Building 2.', 'Brickloop advisor', 2);
  perform pg_temp.rate(v, 19, 'green', 'source_document', 'Every mandatory charge in the quote has an amount.', 'QA test: dated quote read.', '2026-12-14');
  perform pg_temp.rate(v, 21, 'green', 'estimated', 'The price is in line with two nearby resales.', 'QA test: two nearby resales compared.', '2026-12-15');
  perform pg_temp.rate(v, 13, 'yellow', 'observed_on_site', 'No standing water seen, but only in a dry month.', 'QA test: observed in a dry month only.', '2026-12-15');
  insert into public.assessment_costs (version_id, label, kind, refundable, amount_inr, payable_at, quoted_on, position) values
  (v, 'Sale price (QA)', 'base_price', false, 12000000, 'At registration', '2026-12-14', 0),
  (v, 'Maintenance advance, 12 months (QA)', 'maintenance_advance', false, 90000, 'At registration', '2026-12-14', 1);
  insert into public.assessment_finding_internal (finding_id, internal_ref, reviewer_name, reviewer_role, reviewed_on)
  select id, 'QA test file', 'QA test reviewer', 'QA test role', '2026-12-15' from public.assessment_findings where version_id = v and evidence_status = 'source_document';
  insert into public.assessment_recommendations (version_id, kind, action, reason, conditions, changes_if, position) values
  (v, 'shortlist_visit', 'Visit Building 1.', 'Building 1 has its occupancy certificate and the price is in line.', null, 'A problem found in the title review would change this.', 0),
  (v, 'hold_before_paying', 'Do not pay for a Building 2 home yet.', 'No occupancy certificate for Building 2 has been seen.', 'An occupancy certificate that names Building 2.', 'The certificate arriving.', 1);

  ------------------------------------------------------------------ Case 3: plotted layout on B-khata, approved
  -- The second worked example: a Red on the khata gate caps the score at 29, Hold. No corridor data, so the Growth outlook stays pending.
  insert into public.assessments (project_id, phase, property_kind, is_qa) values ('qa-assess-plot', 'Layout phase 1 (QA)', 'plot', true) returning id into a;
  insert into public.assessment_versions (assessment_id, version_no, state, summary, approved_at)
  values (a, 1, 'approved', 'QA test case. A plotted layout, phase 1, reviewed from the layout papers and one site visit.', now()) returning id into v;
  perform pg_temp.rows(v, 'plot', 'under_construction');
  update public.assessment_findings set rating = 'not_applicable', na_reason = 'Not a joint development layout (QA).' where version_id = v and check_no = 5;
  perform pg_temp.rate(v, 1, 'red', 'source_document', 'The layout is on B-khata, so plots cannot get A-khata for now.', 'QA test: khata extract shows B-khata.', '2026-12-13', 'Ask the developer for the A-khata conversion timeline in writing.', 'Brickloop advisor');
  perform pg_temp.rate(v, 2, 'yellow', 'source_document', 'The title chain looks continuous, and a lawyer''s opinion is still awaited.', 'QA test: 30-year EC read.', '2026-12-13', 'Get a lawyer''s title opinion.', 'Buyer''s lawyer');
  perform pg_temp.rate(v, 3, 'green', 'source_document', 'The land is converted for residential use.', 'QA test: conversion order read.', '2026-12-13');
  perform pg_temp.rate(v, 4, 'green', 'source_document', 'No acquisition notice covers the layout.', 'QA test: notices checked.', '2026-12-13');
  perform pg_temp.rate(v, 6, 'green', 'source_document', 'The seller is the registered promoter.', 'QA test: K-RERA record QA-TEST-0003 viewed.', '2026-12-13');
  perform pg_temp.rate(v, 7, 'yellow', 'source_document', 'The layout plan is approved by the panchayat; the release of plots is staged.', 'QA test: layout approval read.', '2026-12-13');
  perform pg_temp.rate(v, 11, 'green', 'source_document', 'No lake near the layout.', 'QA test: survey sketch read.', '2026-12-13');
  perform pg_temp.rate(v, 12, 'green', 'observed_on_site', 'No stormwater drain on or beside the layout.', 'QA test: boundary walked.', '2026-12-13');
  perform pg_temp.rate(v, 10, 'yellow', 'stated_by_seller', 'The developer says one bank lends here.', 'QA test: developer statement.', '2026-12-13');
  perform pg_temp.rate(v, 13, 'green', 'observed_on_site', 'No flooding reported by neighbours.', 'QA test: asked on the visit.', '2026-12-13');
  perform pg_temp.rate(v, 14, 'yellow', 'observed_on_site', 'Borewell water only for now.', 'QA test: observed.', '2026-12-13');
  perform pg_temp.rate(v, 15, 'yellow', 'observed_on_site', 'Power lines are in; sewage lines are not laid yet.', 'QA test: observed.', '2026-12-13');
  perform pg_temp.rate(v, 16, 'green', 'source_document', 'Earlier layouts were handed over on time.', 'QA test: records read.', '2026-12-13');
  perform pg_temp.rate(v, 17, 'yellow', 'observed_on_site', 'Roads are laid; drains are half done.', 'QA test: observed.', '2026-12-13');
  perform pg_temp.rate(v, 18, 'green', 'source_document', 'No insolvency case or stay.', 'QA test: search done.', '2026-12-13');
  perform pg_temp.rate(v, 19, 'green', 'source_document', 'Every mandatory charge is priced in the quote.', 'QA test: dated quote read.', '2026-12-13');
  perform pg_temp.rate(v, 20, 'green', 'source_document', 'Plot area is stated in the sale deed draft.', 'QA test: draft read.', '2026-12-13');
  perform pg_temp.rate(v, 21, 'green', 'estimated', 'The price is in line with nearby layouts.', 'QA test: two layouts compared.', '2026-12-13');
  perform pg_temp.rate(v, 22, 'green', 'source_document', 'Booking money goes to the developer.', 'QA test: booking form read.', '2026-12-13');
  perform pg_temp.rate(v, 23, 'yellow', 'observed_on_site', 'A long trip to the main job hubs today.', 'QA test: driven at 9 am.', '2026-12-13');
  perform pg_temp.rate(v, 24, 'green', 'observed_on_site', 'Nothing material observed.', 'QA test: observed.', '2026-12-13');
  perform pg_temp.rate(v, 25, 'yellow', 'observed_on_site', 'The nearest hospital is about 9 km away.', 'QA test: visited.', '2026-12-13');
  insert into public.assessment_finding_internal (finding_id, internal_ref, reviewer_name, reviewer_role, reviewed_on)
  select id, 'QA test file', 'QA test reviewer', 'QA test role', '2026-12-13' from public.assessment_findings where version_id = v and evidence_status = 'source_document';
  insert into public.assessment_costs (version_id, label, kind, refundable, amount_inr, payable_at, quoted_on, position) values
  (v, 'Plot price (QA)', 'base_price', false, 4800000, 'As per the payment plan', '2026-12-13', 0),
  (v, 'Development charges (QA)', 'mandatory_charge', false, 250000, 'At registration', '2026-12-13', 1);
  insert into public.assessment_recommendations (version_id, kind, action, reason, conditions, changes_if, position) values
  (v, 'hold_before_paying', 'Do not pay for a plot here yet.', 'The layout is on B-khata.', 'A written A-khata conversion with a date, and a lawyer''s title opinion.', 'An e-Khata for the layout and a clean title opinion.', 0);
  perform private.store_results(v);
end $$;

commit;
