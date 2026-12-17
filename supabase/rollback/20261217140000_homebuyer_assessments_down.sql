-- Rollback for 20261217140000_homebuyer_assessments.sql.
-- Removes the assessment and second-opinion tables, actions and types. It deletes every assessment
-- and second opinion recorded since, so export them first if any should be kept.
-- Listings, briefs, EOIs, consents and CRM rows are untouched; the audit log keeps its history.
begin;
drop function if exists public.withdraw_second_opinion(uuid), public.return_second_opinion(uuid, text),
  public.share_second_opinion(uuid, text), public.submit_second_opinion(uuid), public.second_opinion_problems(uuid),
  public.refresh_opinion_home(uuid), public.add_opinion_home(uuid, text, uuid, text, public.scope_kind, text),
  public.create_second_opinion(uuid), public.return_assessment(uuid, text), public.approve_assessment(uuid, text),
  public.submit_assessment(uuid), public.start_assessment_revision(uuid),
  public.create_assessment(text, text, public.property_kind, boolean), public.assessment_problems(uuid);
drop table if exists public.second_opinion_recs, public.second_opinion_checks, public.second_opinion_homes,
  public.second_opinions, public.assessment_recommendations, public.assessment_costs, public.assessment_finding_internal,
  public.assessment_findings, public.assessment_versions, public.assessments;
drop function if exists public.second_opinion_homes_pin(), public.second_opinions_guard(), public.assessment_findings_guard(),
  public.assessment_versions_guard(), public.assessment_touch();
drop function if exists private.version_readable(uuid), private.opinion_editable(uuid), private.opinion_readable(uuid),
  private.opinion_staff(uuid), private.version_editable(uuid), private.version_is_public(uuid), private.can_edit_assessments();
revoke usage on schema private from anon;
drop type if exists public.opinion_state, public.basis_kind, public.buyer_check, public.cost_kind, public.property_kind,
  public.recommendation_kind, public.finding_kind, public.evidence_status, public.scope_kind, public.assessment_state;
delete from supabase_migrations.schema_migrations where version = '20261217140000';
commit;
