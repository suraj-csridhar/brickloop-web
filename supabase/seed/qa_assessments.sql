-- Two labelled QA cases for the homebuyer assessment. Run once, as the database owner (SQL editor), after the migration.
-- Both projects stay in draft (never listed publicly) and both assessments are marked is_qa, so nothing here reaches
-- the public site even when approved. Every name and figure is invented for testing and says so.
-- Undo: delete from public.projects where id in ('qa-assess-uc', 'qa-assess-ready');  (assessments cascade)

begin;

insert into public.projects (id, name, developer, locality, micro_market, home_type, listing_state, sources, checked_on, sales_stage, is_sample)
values ('qa-assess-uc', 'QA test: under-construction apartments', 'QA test developer', 'Hebbal', 'North Bengaluru', 'apartment', 'draft', '["QA test data"]', '2026-12-17', 'under_construction', true),
       ('qa-assess-ready', 'QA test: ready-to-move apartments', 'QA test developer', 'Whitefield', 'East Bengaluru', 'apartment', 'draft', '["QA test data"]', '2026-12-17', 'ready_to_move', true)
on conflict (id) do nothing;

do $$
declare a uuid; v uuid;
begin
  ------------------------------------------------------------------ Case 1: under-construction apartment phase
  -- Tower A's plan approval was checked; Tower B's was not, so Tower B shows a gap rather than borrowing Tower A's finding.
  -- The dated quote lists a mandatory clubhouse charge with no amount: shown as not priced, never as ₹0, never in the total.
  insert into public.assessments (project_id, phase, property_kind, is_qa) values ('qa-assess-uc', 'Phase 1 (QA)', 'apartment', true) returning id into a;
  insert into public.assessment_versions (assessment_id, version_no, state, summary, approved_at)
  values (a, 1, 'approved', 'QA test case. Phase 1, Towers A and B, reviewed from the developer''s documents and one site visit.', now()) returning id into v;

  insert into public.assessment_findings (version_id, check_no, scope_kind, scope_ref, evidence_status, finding, na_reason, buyer_implication, public_evidence, checked_on, open_action, action_owner, facts, position) values
  (v, 1, 'phase', null, 'source_document', 'acceptable', null, 'The seller and the registered promoter are the same company for this phase.', 'QA test: promoter name on the registration matches the quote letterhead.', '2026-12-10', null, null, '{"promoter":"QA test developer","seller":"QA test developer"}', 0),
  (v, 2, 'phase', null, 'source_document', 'trade_off', null, 'Both earlier projects were handed over, one of them about eight months late.', 'QA test: two completed projects compared using their completion certificates.', '2026-12-10', null, null, '{"projects":"QA project one: promised Mar 2022, handed over Nov 2022. QA project two: on time."}', 0),
  (v, 3, 'phase', null, 'observed_on_site', 'acceptable', null, 'Work on site matches the stage the developer reports.', 'QA test: structure up to the 9th floor in Tower A on the visit date.', '2026-12-12', null, null, '{"stage_observed":"Tower A slab 9 of 18","possession_stated":"Dec 2028, in the quote"}', 0),
  (v, 4, 'phase', null, 'source_document', 'acceptable', null, 'The phase is registered and the stated completion date is on the record.', 'QA test: registration record viewed on the K-RERA site.', '2026-12-10', null, null, '{"rera_number":"QA-TEST-0001","phase_registered":"Phase 1, Towers A and B","stated_completion":"Dec 2028","source":"K-RERA website"}', 0),
  (v, 5, 'phase', null, 'source_document', 'acceptable', null, 'The approved plan for Tower A matches the floors and layout on sale.', 'QA test: sanctioned plan for Tower A checked against the brochure.', '2026-12-11', null, null, '{"documents":"Sanctioned building plan","covers":"Tower A only"}', 0),
  (v, 5, 'tower', 'Tower B', 'awaiting', 'requires_resolution', null, 'We have not seen an approved plan covering Tower B.', null, null, 'Ask the developer for the sanctioned plan that covers Tower B.', 'Brickloop advisor', '{}', 1),
  (v, 6, 'phase', null, 'stated_by_seller', 'requires_resolution', null, 'Title has not been reviewed by a lawyer yet.', 'QA test: the developer says title is clear; no legal opinion has been seen.', '2026-12-11', 'Get a lawyer''s title opinion before any booking amount is paid.', 'Buyer''s lawyer', '{}', 0),
  (v, 7, 'phase', null, 'source_document', 'requires_resolution', null, 'The quoted total excludes a mandatory charge of unknown value.', 'QA test: dated quote lists a clubhouse charge payable at possession, with no amount.', '2026-12-09', 'Obtain a revised written quote before the buyer pays a booking amount.', 'Brickloop advisor', '{}', 0),
  (v, 8, 'phase', null, 'estimated', 'trade_off', null, 'The asking price is a little above two nearby launches.', 'QA test: two nearby projects compared on carpet area.', '2026-12-12', null, null, '{"comparables":"QA comparable one, launch 2026, 2 BHK, carpet basis, slightly lower. QA comparable two, weak comparison: larger plot."}', 0),
  (v, 9, 'phase', null, 'source_document', 'acceptable', null, 'The booking amount goes to the developer and the refund terms are written down.', 'QA test: booking form terms read.', '2026-12-09', null, null, '{"payee":"QA test developer","amount":"Stated in the booking form","refund":"Full refund within 15 days"}', 0),
  (v, 10, 'phase', null, 'observed_on_site', 'acceptable', null, 'The approach road is paved up to the gate.', 'QA test: observed on the visit.', '2026-12-12', null, null, '{"observed":"Paved road to the gate"}', 0),
  (v, 11, 'phase', null, 'stated_by_seller', 'trade_off', null, 'Water comes from borewells until the city connection, as the developer reports.', 'QA test: developer statement; not observed in the monsoon.', '2026-12-12', null, null, '{"reported":"Borewell plus tanker"}', 0),
  (v, 12, 'phase', null, 'observed_on_site', 'trade_off', null, 'The west side of Tower A faces a busy road.', 'QA test: traffic noise noted at 6 pm.', '2026-12-12', null, null, '{"affected":"Tower A, west-facing units","observed_at":"12 Dec 2026, 6 pm"}', 0);

  insert into public.assessment_finding_internal (finding_id, internal_ref, reviewer_name, reviewer_role, reviewed_on)
  select id, 'QA test file', 'QA test reviewer', 'QA test role', '2026-12-12' from public.assessment_findings where version_id = v and evidence_status = 'source_document';

  insert into public.assessment_costs (version_id, label, kind, refundable, amount_inr, payable_at, quoted_on, position) values
  (v, 'Base price (QA)', 'base_price', false, 9500000, 'As per the payment plan', '2026-12-09', 0),
  (v, 'Car parking (QA)', 'parking', false, 400000, 'At agreement', '2026-12-09', 1),
  (v, 'GST as quoted (QA)', 'tax', false, 495000, 'With each instalment', '2026-12-09', 2),
  (v, 'Maintenance deposit (QA)', 'refundable_deposit', true, 100000, 'At possession', '2026-12-09', 3),
  (v, 'Clubhouse charge (QA)', 'mandatory_charge', false, null, 'At possession', '2026-12-09', 4);

  insert into public.assessment_recommendations (version_id, kind, action, reason, conditions, changes_if, position) values
  (v, 'shortlist_visit', 'Visit Tower A and look at the east-facing units.', 'Delivery record and site progress are reasonable for this stage.', null, 'A late or missing plan for Tower A would change this.', 0),
  (v, 'hold_before_paying', 'Do not pay a booking amount yet.', 'The quote leaves out the clubhouse charge, and title has no legal opinion.', 'A revised written quote with the clubhouse amount, and a lawyer''s title opinion.', 'Both documents arriving and showing no new problem.', 1);

  ------------------------------------------------------------------ Case 2: ready-to-move phase
  -- Occupancy documents cover Building 1 only. Building 2 shows its own gap.
  insert into public.assessments (project_id, phase, property_kind, is_qa) values ('qa-assess-ready', 'Phase 2 (QA)', 'apartment', true) returning id into a;
  insert into public.assessment_versions (assessment_id, version_no, state, summary)
  values (a, 1, 'draft', 'QA test case. Ready-to-move phase, Buildings 1 and 2. Draft, for testing submit and approve.') returning id into v;

  insert into public.assessment_findings (version_id, check_no, scope_kind, scope_ref, evidence_status, finding, na_reason, buyer_implication, public_evidence, checked_on, open_action, action_owner, facts, position) values
  (v, 1, 'phase', null, 'source_document', 'acceptable', null, 'The seller is the registered promoter.', 'QA test: matched on the sale agreement draft.', '2026-12-14', null, null, '{}', 0),
  (v, 2, 'phase', null, 'source_document', 'acceptable', null, 'Two earlier projects were handed over on time.', 'QA test: completion certificates seen.', '2026-12-14', null, null, '{}', 0),
  (v, 3, 'phase', null, 'observed_on_site', 'acceptable', null, 'Both buildings are complete and lived in.', 'QA test: observed on the visit.', '2026-12-15', null, null, '{"stage_observed":"Complete"}', 0),
  (v, 4, 'phase', null, 'source_document', 'acceptable', null, 'The phase is registered and shows completion on the record.', 'QA test: K-RERA record viewed.', '2026-12-14', null, null, '{"rera_number":"QA-TEST-0002","phase_registered":"Phase 2"}', 0),
  (v, 5, 'phase', null, 'source_document', 'trade_off', null, 'Occupancy is confirmed for Building 1 only, so the choice of building matters.', 'QA test: occupancy certificate names Building 1 only.', '2026-12-14', null, null, '{"documents":"Occupancy certificate","covers":"Building 1 only"}', 0),
  (v, 5, 'building', 'Building 1', 'source_document', 'acceptable', null, 'Building 1 has an occupancy certificate.', 'QA test: occupancy certificate names Building 1.', '2026-12-14', null, null, '{"covers":"Building 1"}', 2),
  (v, 5, 'building', 'Building 2', 'awaiting', 'requires_resolution', null, 'We have not seen an occupancy certificate for Building 2.', null, null, 'Ask for the occupancy certificate that names Building 2.', 'Brickloop advisor', '{}', 1),
  (v, 6, 'phase', null, 'awaiting', null, null, null, null, null, 'Arrange a lawyer''s title review.', 'Buyer''s lawyer', '{}', 0),
  (v, 7, 'phase', null, 'source_document', 'acceptable', null, 'Every mandatory charge in the quote has an amount.', 'QA test: dated quote read.', '2026-12-14', null, null, '{}', 0),
  (v, 8, 'phase', null, 'estimated', 'acceptable', null, 'The price is in line with two nearby resales.', 'QA test: two nearby resales compared.', '2026-12-15', null, null, '{}', 0),
  (v, 9, 'phase', null, 'awaiting', null, null, null, null, null, null, null, '{}', 0),
  (v, 10, 'phase', null, 'observed_on_site', 'acceptable', null, 'A bus stop is a short walk from the gate.', 'QA test: observed.', '2026-12-15', null, null, '{}', 0),
  (v, 11, 'phase', null, 'observed_on_site', 'acceptable', null, 'No standing water seen around the buildings.', 'QA test: observed in a dry month only.', '2026-12-15', null, null, '{"observed":"Dry month"}', 0),
  (v, 12, 'phase', null, 'awaiting', null, null, null, null, null, null, null, '{}', 0);

  insert into public.assessment_costs (version_id, label, kind, refundable, amount_inr, payable_at, quoted_on, position) values
  (v, 'Sale price (QA)', 'base_price', false, 12000000, 'At registration', '2026-12-14', 0),
  (v, 'Maintenance advance, 12 months (QA)', 'maintenance_advance', false, 90000, 'At registration', '2026-12-14', 1);

  insert into public.assessment_finding_internal (finding_id, internal_ref, reviewer_name, reviewer_role, reviewed_on)
  select id, 'QA test file', 'QA test reviewer', 'QA test role', '2026-12-15' from public.assessment_findings where version_id = v and evidence_status = 'source_document';

  insert into public.assessment_recommendations (version_id, kind, action, reason, conditions, changes_if, position) values
  (v, 'shortlist_visit', 'Visit Building 1.', 'Building 1 has its occupancy certificate and the price is in line.', null, 'A problem found in the title review would change this.', 0),
  (v, 'hold_before_paying', 'Do not pay for a Building 2 home yet.', 'No occupancy certificate for Building 2 has been seen.', 'An occupancy certificate that names Building 2.', 'The certificate arriving.', 1);
end $$;

commit;
