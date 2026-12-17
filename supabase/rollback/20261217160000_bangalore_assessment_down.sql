-- Rollback for 20261217160000_bangalore_assessment.sql: back to the 12 checks.
-- Deletes every assessment (only hidden QA cases exist before the pilot) and all corridor market data.
-- Postgres cannot remove an enum value, so 'market_data' stays in evidence_status, unused.
-- Afterwards, rebuild the old QA cases from the seed file in git history (supabase/seed/qa_assessments.sql at 7f80f08).
begin;
do $$
begin
  if exists (select 1 from public.assessments where not is_qa) then
    raise exception 'real assessments exist on the 32 checks: export them before rolling back';
  end if;
end $$;
delete from public.assessments where is_qa;

drop function if exists public.attach_corridor_data(uuid), public.approve_market_snapshot(uuid),
  public.assessment_result(uuid, public.scope_kind, text);
drop trigger if exists assessment_title_green on public.assessment_findings;
drop trigger if exists assessment_title_opinion_kept on public.assessment_finding_internal;
drop function if exists public.assessment_title_green(), public.assessment_title_opinion_kept();
drop function if exists private.store_results(uuid), private.version_result(uuid, public.scope_kind, text, date),
  private.effective_ratings(uuid, public.scope_kind, text, date), private.score_band(integer), private.growth_band(integer),
  private.check_na_reason(smallint, public.property_kind, public.sales_stage);

alter table public.assessment_versions
  drop column score, drop column band, drop column red_count, drop column gate_red_count, drop column checked_count,
  drop column applicable_count, drop column red_checks, drop column growth_score, drop column growth_band,
  drop column growth_red_count, drop column growth_checked_count, drop column growth_applicable_count,
  drop column growth_red_checks, drop column growth_data_on, drop column scope_scores;
alter table public.assessment_findings
  drop constraint rating_not_awaiting, drop constraint rating_seller_not_green, drop constraint rating_red_action,
  drop constraint rating_na_reason, drop constraint rating_market_data, drop constraint assessment_findings_check_fk,
  drop column rating, drop column snapshot_id;
alter table public.assessment_findings add constraint assessment_findings_check_no_check check (check_no between 1 and 12);
comment on column public.assessment_findings.finding is null;
grant update (finding) on public.assessment_findings to authenticated;

drop table if exists public.project_infra, public.infra_areas, public.infra_projects, public.market_snapshots,
  public.project_markets, public.market_areas, public.assessment_checks;
drop function if exists public.market_snapshots_guard(), private.staff_reader();
drop type if exists public.infra_status, public.infra_kind, public.snapshot_state, public.check_applies, public.check_rating;

-- The actions and checks as they were
create or replace function public.assessment_findings_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('bl.assess_action', true), '') = 'on' or auth.uid() is null then
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' then
    if old.scope_kind = 'phase' then raise exception 'the twelve standard checks cannot be removed'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and (new.version_id is distinct from old.version_id or new.check_no is distinct from old.check_no
     or (old.scope_kind = 'phase') <> (new.scope_kind = 'phase')) then
    raise exception 'a finding cannot move to another check or version';
  end if;
  if tg_op = 'INSERT' and new.scope_kind = 'phase' then
    raise exception 'the twelve standard checks are created with the assessment';
  end if;
  new.updated_by := auth.uid();
  return new;
end $$;

create or replace function public.assessment_problems(v uuid) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare
  out text[] := '{}';
  r record;
  stage public.sales_stage;
  ver public.assessment_versions;
  label text;
begin
  if not private.is_staff() then raise exception 'not allowed'; end if;
  select * into ver from public.assessment_versions where id = v;
  if not found then raise exception 'no such assessment'; end if;
  select p.sales_stage into stage from public.assessments a join public.projects p on p.id = a.project_id where a.id = ver.assessment_id;
  if char_length(btrim(coalesce(ver.summary, ''))) = 0 then
    out := array_append(out, 'Write the one-line summary of what this review covered.');
  end if;
  for r in select f.*, i.reviewer_name, i.specialist_name, i.specialist_role, i.opinion_ref, i.opinion_on, i.opinion_scope
             from public.assessment_findings f left join public.assessment_finding_internal i on i.finding_id = f.id
            where f.version_id = v order by f.check_no, f.position loop
    label := 'Check ' || r.check_no || case when r.scope_kind = 'phase' then '' else ' (' || r.scope_ref || ')' end || ': ';
    if r.finding is not null and r.finding <> 'not_applicable' then
      if char_length(btrim(coalesce(r.buyer_implication, ''))) = 0 then out := array_append(out, (label || 'add the buyer implication.')); end if;
      if r.evidence_status <> 'awaiting' and char_length(btrim(coalesce(r.public_evidence, ''))) = 0 then out := array_append(out, (label || 'add the public evidence wording.')); end if;
      if r.evidence_status <> 'awaiting' and r.checked_on is null then out := array_append(out, (label || 'add the date checked.')); end if;
    end if;
    if r.finding = 'requires_resolution' and (char_length(btrim(coalesce(r.open_action, ''))) = 0 or char_length(btrim(coalesce(r.action_owner, ''))) = 0) then
      out := array_append(out, (label || 'say what would resolve it and who owns the follow-up.'));
    end if;
    if r.finding is null and r.scope_kind <> 'phase' then
      out := array_append(out, (label || 'make a finding or remove this narrower row.'));
    end if;
    -- Legal review: receipt of a deed is not a legal clearance
    if r.check_no = 6 and r.finding = 'acceptable' and (r.evidence_status <> 'source_document'
       or char_length(btrim(coalesce(r.specialist_name, ''))) = 0 or char_length(btrim(coalesce(r.specialist_role, ''))) = 0
       or char_length(btrim(coalesce(r.opinion_ref, ''))) = 0 or r.opinion_on is null or char_length(btrim(coalesce(r.opinion_scope, ''))) = 0) then
      out := array_append(out, (label || 'only a qualified reviewer''s opinion (name, role, date, scope and reference) can mark title acceptable.'));
    end if;
    -- Material document findings need a named reviewer
    if r.check_no in (1, 4, 5, 6, 7, 9) and r.evidence_status = 'source_document' and r.finding is not null and r.finding <> 'not_applicable'
       and char_length(btrim(coalesce(r.reviewer_name, ''))) = 0 then
      out := array_append(out, (label || 'name the reviewer of this document finding.'));
    end if;
    -- Ready homes: occupancy is recorded per building, never phase-wide
    if r.check_no = 5 and stage = 'ready_to_move' and r.scope_kind = 'phase' and r.finding = 'acceptable' then
      out := array_append(out, (label || 'for a ready home, record the occupancy finding for each tower or building it covers.'));
    end if;
  end loop;
  if not exists (select 1 from public.assessment_recommendations where version_id = v) then
    out := array_append(out, 'Add at least one recommendation.');
  end if;
  for r in select * from public.assessment_recommendations where version_id = v order by position loop
    if char_length(btrim(coalesce(r.changes_if, ''))) = 0 then out := array_append(out, ('Recommendation "' || left(r.action, 40) || '": say what would change it.')); end if;
    if r.kind in ('proceed_conditions', 'hold_before_paying', 'negotiate') and char_length(btrim(coalesce(r.conditions, ''))) = 0 then
      out := array_append(out, ('Recommendation "' || left(r.action, 40) || '": ' || case r.kind when 'negotiate' then 'name the exact price, charge or term to negotiate.' when 'hold_before_paying' then 'say what must be obtained or resolved to lift the hold.' else 'list the conditions.' end));
    end if;
    if r.kind = 'negotiate' and char_length(btrim(coalesce(r.evidence, ''))) = 0 then
      out := array_append(out, ('Recommendation "' || left(r.action, 40) || '": add the evidence behind the request.'));
    end if;
  end loop;
  return out;
end $$;

create or replace function public.create_assessment(project text, phase_label text, kind public.property_kind, qa boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a uuid; v uuid;
begin
  if not private.can_edit_assessments() then raise exception 'not allowed'; end if;
  if not exists (select 1 from public.projects where id = project) then raise exception 'no such project'; end if;
  perform set_config('bl.assess_action', 'on', true);
  insert into public.assessments (project_id, phase, property_kind, is_qa) values (project, btrim(phase_label), kind, coalesce(qa, false)) returning id into a;
  insert into public.assessment_versions (assessment_id, version_no) values (a, 1) returning id into v;
  insert into public.assessment_findings (version_id, check_no, position) select v, n, 0 from generate_series(1, 12) n;
  perform set_config('bl.assess_action', '', true);
  return v;
end $$;

create or replace function public.start_assessment_revision(assessment uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare src uuid; v uuid; n integer; f record; nf uuid;
begin
  if not private.can_edit_assessments() then raise exception 'not allowed'; end if;
  select id into v from public.assessment_versions where assessment_id = assessment and state in ('draft', 'submitted', 'returned');
  if v is not null then return v; end if;
  select id into src from public.assessment_versions where assessment_id = assessment and state = 'approved';
  if src is null then raise exception 'nothing approved to revise'; end if;
  select max(version_no) + 1 into n from public.assessment_versions where assessment_id = assessment;
  perform set_config('bl.assess_action', 'on', true);
  insert into public.assessment_versions (assessment_id, version_no, summary, based_on)
  select assessment, n, summary, src from public.assessment_versions where id = src returning id into v;
  for f in select * from public.assessment_findings where version_id = src loop
    insert into public.assessment_findings (version_id, check_no, scope_kind, scope_ref, evidence_status, finding, na_reason,
      buyer_implication, public_evidence, checked_on, open_action, action_owner, facts, position)
    values (v, f.check_no, f.scope_kind, f.scope_ref, f.evidence_status, f.finding, f.na_reason, f.buyer_implication,
      f.public_evidence, f.checked_on, f.open_action, f.action_owner, f.facts, f.position) returning id into nf;
    insert into public.assessment_finding_internal (finding_id, internal_ref, internal_notes, reviewer_name, reviewer_role, reviewed_on,
      specialist_name, specialist_role, opinion_ref, opinion_scope, opinion_on, unresolved_questions, action_assignee, action_due)
    select nf, internal_ref, internal_notes, reviewer_name, reviewer_role, reviewed_on, specialist_name, specialist_role,
      opinion_ref, opinion_scope, opinion_on, unresolved_questions, action_assignee, action_due
      from public.assessment_finding_internal where finding_id = f.id;
  end loop;
  insert into public.assessment_costs (version_id, scope_kind, scope_ref, label, kind, refundable, amount_inr, payable_at, quoted_on, note, position)
  select v, scope_kind, scope_ref, label, kind, refundable, amount_inr, payable_at, quoted_on, note, position from public.assessment_costs where version_id = src;
  insert into public.assessment_recommendations (version_id, kind, scope_kind, scope_ref, action, reason, conditions, evidence, changes_if, position)
  select v, kind, scope_kind, scope_ref, action, reason, conditions, evidence, changes_if, position from public.assessment_recommendations where version_id = src;
  perform set_config('bl.assess_action', '', true);
  return v;
end $$;

create or replace function public.approve_assessment(v uuid, note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare a uuid; p text[];
begin
  if not private.has_role('approver') then raise exception 'not allowed'; end if;
  select assessment_id into a from public.assessment_versions where id = v and state = 'submitted';
  if a is null then raise exception 'only a submitted assessment can be approved'; end if;
  p := public.assessment_problems(v);
  if cardinality(p) > 0 then raise exception 'not ready: %', array_to_string(p, ' | '); end if;
  perform set_config('bl.assess_action', 'on', true);
  update public.assessment_versions set state = 'superseded' where assessment_id = a and state = 'approved';
  update public.assessment_versions set state = 'approved', approved_by = auth.uid(), approved_at = now(), review_note = left(note, 1500) where id = v;
  perform set_config('bl.assess_action', '', true);
end $$;

commit;
