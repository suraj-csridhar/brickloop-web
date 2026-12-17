-- Homebuyer assessment framework and private second opinions.
--
-- One assessment per project phase, kept in versions. Editors (advisor, listings_editor) fill a draft,
-- approvers publish it. An approved version stays public until its replacement is approved.
-- Findings can be narrowed to a tower, building, plot or unit; a narrower finding never counts for
-- another tower or unit. Internal references live in a staff-only table, apart from the public wording.
-- Second opinions reuse the existing second-opinion request (briefs) and stay private to the buyer,
-- their advisor and admins. Nothing here scores or averages findings.

-- ---------- Types ----------
create type public.assessment_state as enum ('draft', 'submitted', 'returned', 'approved', 'superseded');
create type public.scope_kind as enum ('phase', 'tower', 'building', 'plot', 'unit');
create type public.evidence_status as enum ('source_document', 'observed_on_site', 'stated_by_seller', 'estimated', 'awaiting');
create type public.finding_kind as enum ('acceptable', 'trade_off', 'requires_resolution', 'not_applicable');
create type public.recommendation_kind as enum ('shortlist_visit', 'proceed_conditions', 'negotiate', 'hold_before_paying', 'remove_from_shortlist');
create type public.property_kind as enum ('apartment', 'villa', 'plot');
create type public.cost_kind as enum ('base_price', 'mandatory_charge', 'tax', 'parking', 'refundable_deposit', 'maintenance_advance', 'optional');
create type public.buyer_check as enum ('budget', 'commute', 'space', 'unit', 'timing');
create type public.basis_kind as enum ('observed', 'estimated', 'stated_by_buyer', 'document', 'awaiting');
create type public.opinion_state as enum ('draft', 'submitted', 'returned', 'shared', 'withdrawn');

-- ---------- Project assessments ----------
create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  project_id text not null references public.projects (id) on delete cascade,
  phase text not null check (char_length(btrim(phase)) between 1 and 80),
  property_kind public.property_kind not null,
  -- QA cases: never shown publicly, even when approved
  is_qa boolean not null default false,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (project_id, phase)
);
create index assessments_project_idx on public.assessments (project_id);

create table public.assessment_versions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  version_no integer not null check (version_no > 0),
  state public.assessment_state not null default 'draft',
  -- One plain sentence for the property page: what this review covered
  summary text check (char_length(summary) <= 400),
  based_on uuid references public.assessment_versions (id) on delete set null,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  submitted_by uuid references auth.users (id) on delete set null,
  submitted_at timestamptz,
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  review_note text check (char_length(review_note) <= 1500),
  unique (assessment_id, version_no)
);
create unique index assessment_one_open on public.assessment_versions (assessment_id) where state in ('draft', 'submitted', 'returned');
create unique index assessment_one_approved on public.assessment_versions (assessment_id) where state = 'approved';
create index assessment_versions_based_on_idx on public.assessment_versions (based_on);

create table public.assessment_findings (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.assessment_versions (id) on delete cascade,
  check_no smallint not null check (check_no between 1 and 12),
  scope_kind public.scope_kind not null default 'phase',
  scope_ref text check (char_length(scope_ref) <= 60),
  evidence_status public.evidence_status not null default 'awaiting',
  -- Left empty until the advisor has enough to make a finding
  finding public.finding_kind,
  na_reason text check (char_length(na_reason) <= 400),
  buyer_implication text check (char_length(buyer_implication) <= 300),
  -- Approved public wording for the evidence; internal references live in assessment_finding_internal
  public_evidence text check (char_length(public_evidence) <= 600),
  checked_on date,
  open_action text check (char_length(open_action) <= 400),
  action_owner text check (char_length(action_owner) <= 80),
  -- Check-specific records in public wording (registration number, dates, comparables, EOI terms)
  facts jsonb not null default '{}'::jsonb check (jsonb_typeof(facts) = 'object' and pg_column_size(facts) < 16000),
  position integer not null default 0,
  updated_by uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint finding_scope_ref check ((scope_kind = 'phase') = (scope_ref is null or btrim(scope_ref) = '')),
  constraint finding_na_reason check (finding is distinct from 'not_applicable' or char_length(btrim(coalesce(na_reason, ''))) > 0),
  -- Nothing still awaiting evidence can read as acceptable
  constraint finding_awaiting_not_acceptable check (not (evidence_status = 'awaiting' and finding = 'acceptable'))
);
create unique index assessment_findings_phase on public.assessment_findings (version_id, check_no) where scope_kind = 'phase';
create unique index assessment_findings_narrow on public.assessment_findings (version_id, check_no, scope_kind, lower(btrim(scope_ref))) where scope_kind <> 'phase';

create table public.assessment_finding_internal (
  finding_id uuid primary key references public.assessment_findings (id) on delete cascade,
  internal_ref text check (char_length(internal_ref) <= 400),
  internal_notes text check (char_length(internal_notes) <= 2000),
  reviewer_name text check (char_length(reviewer_name) <= 120),
  reviewer_role text check (char_length(reviewer_role) <= 120),
  reviewed_on date,
  specialist_name text check (char_length(specialist_name) <= 120),
  specialist_role text check (char_length(specialist_role) <= 120),
  opinion_ref text check (char_length(opinion_ref) <= 200),
  opinion_scope text check (char_length(opinion_scope) <= 600),
  opinion_on date,
  unresolved_questions text check (char_length(unresolved_questions) <= 1500),
  action_assignee uuid references auth.users (id) on delete set null,
  action_due date,
  updated_by uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index assessment_finding_internal_assignee_idx on public.assessment_finding_internal (action_assignee);

-- All-in cost lines for check 7. An unknown amount stays null: it is never shown as zero or added to a total.
create table public.assessment_costs (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.assessment_versions (id) on delete cascade,
  scope_kind public.scope_kind not null default 'phase',
  scope_ref text check (char_length(scope_ref) <= 60),
  label text not null check (char_length(btrim(label)) between 1 and 120),
  kind public.cost_kind not null,
  refundable boolean not null default false,
  amount_inr bigint check (amount_inr is null or amount_inr >= 0),
  payable_at text check (char_length(payable_at) <= 120),
  quoted_on date,
  note text check (char_length(note) <= 300),
  position integer not null default 0,
  constraint cost_scope_ref check ((scope_kind = 'phase') = (scope_ref is null or btrim(scope_ref) = ''))
);
create index assessment_costs_version_idx on public.assessment_costs (version_id);

-- Project-level recommendations. Remove from shortlist is only ever a private, buyer-specific recommendation.
create table public.assessment_recommendations (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.assessment_versions (id) on delete cascade,
  kind public.recommendation_kind not null check (kind <> 'remove_from_shortlist'),
  scope_kind public.scope_kind not null default 'phase',
  scope_ref text check (char_length(scope_ref) <= 60),
  action text not null check (char_length(btrim(action)) between 1 and 300),
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  conditions text check (char_length(conditions) <= 600),
  evidence text check (char_length(evidence) <= 600),
  changes_if text check (char_length(changes_if) <= 400),
  position integer not null default 0,
  constraint rec_scope_ref check ((scope_kind = 'phase') = (scope_ref is null or btrim(scope_ref) = ''))
);
create index assessment_recommendations_version_idx on public.assessment_recommendations (version_id);

-- ---------- Second opinions (private to the buyer) ----------
create table public.second_opinions (
  id uuid primary key default gen_random_uuid(),
  brief_id uuid not null references public.briefs (id) on delete cascade,
  state public.opinion_state not null default 'draft',
  -- What only this buyer told us: budget ceiling, payment ability, commute destinations, household needs, non-negotiables
  inputs jsonb not null default '{}'::jsonb check (jsonb_typeof(inputs) = 'object' and pg_column_size(inputs) < 16000),
  summary text check (char_length(summary) <= 600),
  decisive_tradeoffs text check (char_length(decisive_tradeoffs) <= 1500),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  submitted_at timestamptz,
  shared_by uuid references auth.users (id) on delete set null,
  shared_at timestamptz,
  review_note text check (char_length(review_note) <= 1500)
);
create unique index second_opinions_one_live on public.second_opinions (brief_id) where state <> 'withdrawn';

create table public.second_opinion_homes (
  id uuid primary key default gen_random_uuid(),
  opinion_id uuid not null references public.second_opinions (id) on delete cascade,
  project_id text not null references public.projects (id) on delete restrict,
  assessment_id uuid references public.assessments (id) on delete set null,
  -- The approved project assessment attached when the home was added (or refreshed)
  assessment_version_id uuid references public.assessment_versions (id) on delete set null,
  unit_ref text check (char_length(unit_ref) <= 60),
  scope_kind public.scope_kind not null default 'phase',
  scope_ref text check (char_length(scope_ref) <= 60),
  position smallint not null default 1 check (position between 1 and 3),
  decisive_tradeoff text check (char_length(decisive_tradeoff) <= 400),
  next_verification text check (char_length(next_verification) <= 400),
  constraint home_scope_ref check ((scope_kind = 'phase') = (scope_ref is null or btrim(scope_ref) = ''))
);
create unique index second_opinion_homes_pos on public.second_opinion_homes (opinion_id, position);
create index second_opinion_homes_project_idx on public.second_opinion_homes (project_id);
create index second_opinion_homes_version_idx on public.second_opinion_homes (assessment_version_id);
create index second_opinion_homes_assessment_idx on public.second_opinion_homes (assessment_id);

create table public.second_opinion_checks (
  id uuid primary key default gen_random_uuid(),
  home_id uuid not null references public.second_opinion_homes (id) on delete cascade,
  check_key public.buyer_check not null,
  basis public.basis_kind not null default 'awaiting',
  finding public.finding_kind,
  output text check (char_length(output) <= 800),
  implication text check (char_length(implication) <= 300),
  next_action text check (char_length(next_action) <= 400),
  unique (home_id, check_key),
  constraint opinion_awaiting_not_acceptable check (not (basis = 'awaiting' and finding = 'acceptable'))
);

create table public.second_opinion_recs (
  id uuid primary key default gen_random_uuid(),
  home_id uuid not null references public.second_opinion_homes (id) on delete cascade,
  kind public.recommendation_kind not null,
  action text not null check (char_length(btrim(action)) between 1 and 300),
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  conditions text check (char_length(conditions) <= 600),
  evidence text check (char_length(evidence) <= 600),
  changes_if text check (char_length(changes_if) <= 400),
  position integer not null default 0
);
create index second_opinion_recs_home_idx on public.second_opinion_recs (home_id);

-- ---------- Access helpers ----------
create function private.can_edit_assessments() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_role('advisor') or private.has_role('listings_editor') or private.has_role('approver');
$$;

-- An approved version is public when the project is published and the assessment is not a QA case.
create function private.version_is_public(v uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.assessment_versions av
      join public.assessments a on a.id = av.assessment_id
      join public.projects p on p.id = a.project_id
     where av.id = v and av.state = 'approved' and not a.is_qa and p.listing_state = 'published');
$$;

create function private.version_editable(v uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.assessment_versions where id = v and state in ('draft', 'returned'));
$$;

-- Staff who may work on a buyer's second opinion: the advisor assigned to the request, whoever started it, or an admin.
create function private.opinion_staff(o uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (private.has_role('admin') or exists (
    select 1 from public.second_opinions so join public.briefs b on b.id = so.brief_id
     where so.id = o and private.is_staff() and (b.assigned_advisor = auth.uid() or so.created_by = auth.uid())));
$$;

-- Who may read a second opinion: its staff, an approver once it is submitted, and the buyer once it is shared.
create function private.opinion_readable(o uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.opinion_staff(o) or exists (
    select 1 from public.second_opinions so join public.briefs b on b.id = so.brief_id
     where so.id = o and auth.uid() is not null
       and ((so.state = 'shared' and b.user_id = auth.uid())
         or (so.state in ('submitted', 'shared') and private.has_role('approver'))));
$$;

create function private.opinion_editable(o uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.opinion_staff(o) and exists (select 1 from public.second_opinions where id = o and state in ('draft', 'returned'));
$$;

-- A buyer may keep reading the project assessment version that was attached to their shared second opinion.
create function private.version_readable(v uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.version_is_public(v)
      or (auth.uid() is not null and private.is_staff())
      or (auth.uid() is not null and exists (
        select 1 from public.second_opinion_homes h join public.second_opinions so on so.id = h.opinion_id
          join public.briefs b on b.id = so.brief_id
         where h.assessment_version_id = v and so.state = 'shared' and b.user_id = auth.uid()));
$$;

-- ---------- Guards ----------
create function public.assessment_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger assessment_versions_touch before update on public.assessment_versions for each row execute function public.assessment_touch();
create trigger assessment_findings_touch before update on public.assessment_findings for each row execute function public.assessment_touch();
create trigger assessment_finding_internal_touch before update on public.assessment_finding_internal for each row execute function public.assessment_touch();
create trigger second_opinions_touch before update on public.second_opinions for each row execute function public.assessment_touch();

-- State, approval and authorship columns change only through the actions below.
create function public.assessment_versions_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('bl.assess_action', true), '') = 'on' or auth.uid() is null then
    return new;
  end if;
  if new.state is distinct from old.state or new.approved_by is distinct from old.approved_by
     or new.approved_at is distinct from old.approved_at or new.submitted_by is distinct from old.submitted_by
     or new.submitted_at is distinct from old.submitted_at or new.version_no is distinct from old.version_no
     or new.assessment_id is distinct from old.assessment_id or new.based_on is distinct from old.based_on
     or new.created_by is distinct from old.created_by or new.review_note is distinct from old.review_note then
    raise exception 'use the assessment actions to change state';
  end if;
  return new;
end $$;
create trigger assessment_versions_guard before update on public.assessment_versions for each row execute function public.assessment_versions_guard();

-- The twelve phase-level checks are always present; narrower findings can be removed from a draft.
create function public.assessment_findings_guard() returns trigger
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
create trigger assessment_findings_guard before insert or update or delete on public.assessment_findings for each row execute function public.assessment_findings_guard();

create function public.second_opinions_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('bl.assess_action', true), '') = 'on' or auth.uid() is null then
    return new;
  end if;
  if new.state is distinct from old.state or new.brief_id is distinct from old.brief_id
     or new.shared_by is distinct from old.shared_by or new.shared_at is distinct from old.shared_at
     or new.submitted_at is distinct from old.submitted_at or new.created_by is distinct from old.created_by
     or new.review_note is distinct from old.review_note then
    raise exception 'use the second opinion actions to change state';
  end if;
  return new;
end $$;
create trigger second_opinions_guard before update on public.second_opinions for each row execute function public.second_opinions_guard();

-- Attaching a home pins the project's current approved assessment, never a draft.
create function public.second_opinion_homes_pin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.assessment_id is not null and not exists (select 1 from public.assessments where id = new.assessment_id and project_id = new.project_id) then
    raise exception 'that assessment belongs to another project';
  end if;
  if new.assessment_id is null then
    -- With one assessed phase, use it; with several, the advisor picks the phase.
    if (select count(*) from public.assessments a where a.project_id = new.project_id) = 1 then
      select a.id into new.assessment_id from public.assessments a where a.project_id = new.project_id;
    end if;
  end if;
  if tg_op = 'INSERT' or new.assessment_id is distinct from old.assessment_id or new.assessment_version_id is distinct from old.assessment_version_id then
    new.assessment_version_id := (select av.id from public.assessment_versions av where av.assessment_id = new.assessment_id and av.state = 'approved');
  end if;
  return new;
end $$;
create trigger second_opinion_homes_pin before insert or update on public.second_opinion_homes for each row execute function public.second_opinion_homes_pin();

create trigger assessments_audit after insert or update or delete on public.assessments
  for each row execute function public.audit_row('id', 'project_id', 'phase', 'property_kind', 'is_qa');
create trigger assessment_versions_audit after insert or update on public.assessment_versions
  for each row execute function public.audit_row('id', 'assessment_id', 'version_no', 'state', 'submitted_by', 'approved_by', 'approved_at');
-- Second opinions: only the state is audited, never the buyer's own details
create trigger second_opinions_audit after insert or update on public.second_opinions
  for each row execute function public.audit_row('id', 'brief_id', 'state', 'shared_by', 'shared_at');

-- ---------- Row-level security ----------
alter table public.assessments enable row level security;
alter table public.assessment_versions enable row level security;
alter table public.assessment_findings enable row level security;
alter table public.assessment_finding_internal enable row level security;
alter table public.assessment_costs enable row level security;
alter table public.assessment_recommendations enable row level security;
alter table public.second_opinions enable row level security;
alter table public.second_opinion_homes enable row level security;
alter table public.second_opinion_checks enable row level security;
alter table public.second_opinion_recs enable row level security;

-- Public: approved versions of published, non-QA projects. Staff: everything. Buyers: what their shared opinion attached.
create policy assessments_read on public.assessments for select to anon, authenticated using (
  exists (select 1 from public.assessment_versions av where av.assessment_id = assessments.id and private.version_readable(av.id)));
create policy versions_read on public.assessment_versions for select to anon, authenticated using (private.version_readable(id));
create policy findings_read on public.assessment_findings for select to anon, authenticated using (private.version_readable(version_id));
create policy costs_read on public.assessment_costs for select to anon, authenticated using (private.version_readable(version_id));
create policy recs_read on public.assessment_recommendations for select to anon, authenticated using (private.version_readable(version_id));
create policy internal_read on public.assessment_finding_internal for select to authenticated using (private.is_staff());

-- Editors change drafts only. Approved and submitted versions are locked.
create policy versions_edit on public.assessment_versions for update to authenticated
  using (private.can_edit_assessments() and state in ('draft', 'returned'))
  with check (private.can_edit_assessments() and state in ('draft', 'returned'));
create policy findings_insert on public.assessment_findings for insert to authenticated
  with check (private.can_edit_assessments() and private.version_editable(version_id));
create policy findings_update on public.assessment_findings for update to authenticated
  using (private.can_edit_assessments() and private.version_editable(version_id))
  with check (private.can_edit_assessments() and private.version_editable(version_id));
create policy findings_delete on public.assessment_findings for delete to authenticated
  using (private.can_edit_assessments() and private.version_editable(version_id));
create policy internal_write on public.assessment_finding_internal for all to authenticated
  using (private.can_edit_assessments() and exists (select 1 from public.assessment_findings f where f.id = finding_id and private.version_editable(f.version_id)))
  with check (private.can_edit_assessments() and exists (select 1 from public.assessment_findings f where f.id = finding_id and private.version_editable(f.version_id)));
create policy costs_write on public.assessment_costs for all to authenticated
  using (private.can_edit_assessments() and private.version_editable(version_id))
  with check (private.can_edit_assessments() and private.version_editable(version_id));
create policy recs_write on public.assessment_recommendations for all to authenticated
  using (private.can_edit_assessments() and private.version_editable(version_id))
  with check (private.can_edit_assessments() and private.version_editable(version_id));

create policy opinions_read on public.second_opinions for select to authenticated using (private.opinion_readable(id));
create policy opinions_edit on public.second_opinions for update to authenticated
  using (private.opinion_editable(id)) with check (private.opinion_editable(id));
create policy opinion_homes_read on public.second_opinion_homes for select to authenticated using (private.opinion_readable(opinion_id));
create policy opinion_homes_write on public.second_opinion_homes for all to authenticated
  using (private.opinion_editable(opinion_id)) with check (private.opinion_editable(opinion_id));
create policy opinion_checks_read on public.second_opinion_checks for select to authenticated using (
  exists (select 1 from public.second_opinion_homes h where h.id = home_id and private.opinion_readable(h.opinion_id)));
create policy opinion_checks_write on public.second_opinion_checks for update to authenticated
  using (exists (select 1 from public.second_opinion_homes h where h.id = home_id and private.opinion_editable(h.opinion_id)))
  with check (exists (select 1 from public.second_opinion_homes h where h.id = home_id and private.opinion_editable(h.opinion_id)));
create policy opinion_recs_read on public.second_opinion_recs for select to authenticated using (
  exists (select 1 from public.second_opinion_homes h where h.id = home_id and private.opinion_readable(h.opinion_id)));
create policy opinion_recs_write on public.second_opinion_recs for all to authenticated
  using (exists (select 1 from public.second_opinion_homes h where h.id = home_id and private.opinion_editable(h.opinion_id)))
  with check (exists (select 1 from public.second_opinion_homes h where h.id = home_id and private.opinion_editable(h.opinion_id)));

-- Table privileges: Supabase grants new tables to everyone by default, so start from nothing.
revoke all on public.assessments, public.assessment_versions, public.assessment_findings, public.assessment_finding_internal,
  public.assessment_costs, public.assessment_recommendations, public.second_opinions, public.second_opinion_homes,
  public.second_opinion_checks, public.second_opinion_recs from anon, authenticated;
grant select on public.assessments, public.assessment_versions, public.assessment_findings,
  public.assessment_costs, public.assessment_recommendations to anon, authenticated;
grant update (summary) on public.assessment_versions to authenticated;
grant insert, delete on public.assessment_findings to authenticated;
grant update (scope_kind, scope_ref, evidence_status, finding, na_reason, buyer_implication, public_evidence, checked_on,
  open_action, action_owner, facts, position) on public.assessment_findings to authenticated;
grant select, insert, update, delete on public.assessment_finding_internal, public.assessment_costs, public.assessment_recommendations to authenticated;
grant select on public.second_opinions to authenticated;
grant update (inputs, summary, decisive_tradeoffs) on public.second_opinions to authenticated;
grant select, delete on public.second_opinion_homes to authenticated;
grant insert (opinion_id, project_id, assessment_id, unit_ref, scope_kind, scope_ref, position, decisive_tradeoff, next_verification)
  on public.second_opinion_homes to authenticated;
grant update (assessment_id, unit_ref, scope_kind, scope_ref, position, decisive_tradeoff, next_verification)
  on public.second_opinion_homes to authenticated;
grant select on public.second_opinion_checks to authenticated;
grant update (basis, finding, output, implication, next_action) on public.second_opinion_checks to authenticated;
grant select, insert, update, delete on public.second_opinion_recs to authenticated;

-- ---------- Validation ----------
-- What stops a version being submitted or approved, in plain words. Empty means it may go ahead.
create function public.assessment_problems(v uuid) returns text[]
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

-- ---------- Actions ----------
create function public.create_assessment(project text, phase_label text, kind public.property_kind, qa boolean default false) returns uuid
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

-- A new draft that starts from the approved version. The approved one stays public until this one is approved.
create function public.start_assessment_revision(assessment uuid) returns uuid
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

create function public.submit_assessment(v uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p text[];
begin
  if not private.can_edit_assessments() then raise exception 'not allowed'; end if;
  if not exists (select 1 from public.assessment_versions where id = v and state in ('draft', 'returned')) then raise exception 'only a draft can be submitted'; end if;
  p := public.assessment_problems(v);
  if cardinality(p) > 0 then raise exception 'not ready: %', array_to_string(p, ' | '); end if;
  perform set_config('bl.assess_action', 'on', true);
  update public.assessment_versions set state = 'submitted', submitted_by = auth.uid(), submitted_at = now() where id = v;
  perform set_config('bl.assess_action', '', true);
end $$;

create function public.approve_assessment(v uuid, note text default null) returns void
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

create function public.return_assessment(v uuid, note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_role('approver') then raise exception 'not allowed'; end if;
  if char_length(btrim(coalesce(note, ''))) = 0 then raise exception 'say what needs changing'; end if;
  perform set_config('bl.assess_action', 'on', true);
  update public.assessment_versions set state = 'returned', review_note = left(note, 1500) where id = v and state = 'submitted';
  if not found then raise exception 'only a submitted assessment can be returned'; end if;
  perform set_config('bl.assess_action', '', true);
end $$;

-- Second opinions start from an existing second-opinion request.
create function public.create_second_opinion(brief uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare o uuid; b public.briefs;
begin
  select * into b from public.briefs where id = brief;
  if not found then raise exception 'no such request'; end if;
  if not (private.has_role('admin') or (private.has_role('advisor') and b.assigned_advisor = auth.uid())) then raise exception 'not allowed'; end if;
  if not (b.kind = 'second_opinion' or b.payload ->> 'intent' = 'second_opinion') then raise exception 'not a second-opinion request'; end if;
  select id into o from public.second_opinions where brief_id = brief and state <> 'withdrawn';
  if o is not null then return o; end if;
  insert into public.second_opinions (brief_id) values (brief) returning id into o;
  return o;
end $$;

create function public.add_opinion_home(opinion uuid, project text, assessment uuid default null, unit text default null,
  scope public.scope_kind default 'phase', scope_label text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare h uuid; pos smallint;
begin
  if not private.opinion_editable(opinion) then raise exception 'not allowed'; end if;
  select coalesce(min(n), 0) into pos from generate_series(1, 3) n where n not in (select position from public.second_opinion_homes where opinion_id = opinion);
  if pos = 0 then raise exception 'a second opinion compares at most three homes'; end if;
  insert into public.second_opinion_homes (opinion_id, project_id, assessment_id, unit_ref, scope_kind, scope_ref, position)
  values (opinion, project, assessment, nullif(btrim(unit), ''), coalesce(scope, 'phase'), case when coalesce(scope, 'phase') = 'phase' then null else nullif(btrim(scope_label), '') end, pos)
  returning id into h;
  insert into public.second_opinion_checks (home_id, check_key)
  select h, k from unnest(enum_range(null::public.buyer_check)) k;
  return h;
end $$;

-- Attach the project's latest approved assessment again (for example after a revision is approved).
create function public.refresh_opinion_home(home uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare o uuid;
begin
  select opinion_id into o from public.second_opinion_homes where id = home;
  if o is null or not private.opinion_editable(o) then raise exception 'not allowed'; end if;
  update public.second_opinion_homes set assessment_version_id = null where id = home; -- the pin trigger finds the approved version
end $$;

create function public.second_opinion_problems(o uuid) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare out text[] := '{}'; r record; h record; label text;
begin
  if not private.opinion_readable(o) or not private.is_staff() then raise exception 'not allowed'; end if;
  if not exists (select 1 from public.second_opinion_homes where opinion_id = o) then out := array_append(out, 'Add at least one home.'); end if;
  if char_length(btrim(coalesce((select summary from public.second_opinions where id = o), ''))) = 0 then out := array_append(out, 'Write the summary for the buyer.'); end if;
  for h in select hm.*, p.name from public.second_opinion_homes hm join public.projects p on p.id = hm.project_id where hm.opinion_id = o order by position loop
    if char_length(btrim(coalesce(h.next_verification, ''))) = 0 then out := array_append(out, (h.name || ': add the next verification.')); end if;
    if not exists (select 1 from public.second_opinion_recs where home_id = h.id) then out := array_append(out, (h.name || ': add a recommendation.')); end if;
    for r in select * from public.second_opinion_checks where home_id = h.id loop
      label := h.name || ', ' || r.check_key::text || ': ';
      if r.finding is not null and r.finding <> 'not_applicable' and (char_length(btrim(coalesce(r.output, ''))) = 0 or char_length(btrim(coalesce(r.implication, ''))) = 0) then
        out := array_append(out, (label || 'add the result and what it means for the buyer.'));
      end if;
      if r.check_key = 'commute' and r.finding is not null and r.basis not in ('observed', 'estimated') then
        out := array_append(out, (label || 'say whether the journey was observed or estimated.'));
      end if;
      if r.finding = 'requires_resolution' and char_length(btrim(coalesce(r.next_action, ''))) = 0 then out := array_append(out, (label || 'say what would resolve it.')); end if;
    end loop;
    for r in select * from public.second_opinion_recs where home_id = h.id loop
      if char_length(btrim(coalesce(r.changes_if, ''))) = 0 then out := array_append(out, (h.name || ': say what would change "' || left(r.action, 40) || '".')); end if;
      if r.kind in ('proceed_conditions', 'hold_before_paying', 'negotiate') and char_length(btrim(coalesce(r.conditions, ''))) = 0 then
        out := array_append(out, (h.name || ': add the conditions for "' || left(r.action, 40) || '".'));
      end if;
      if r.kind = 'negotiate' and char_length(btrim(coalesce(r.evidence, ''))) = 0 then out := array_append(out, (h.name || ': add the evidence for "' || left(r.action, 40) || '".')); end if;
    end loop;
  end loop;
  return out;
end $$;

create function public.submit_second_opinion(o uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p text[];
begin
  if not private.opinion_editable(o) then raise exception 'not allowed'; end if;
  p := public.second_opinion_problems(o);
  if cardinality(p) > 0 then raise exception 'not ready: %', array_to_string(p, ' | '); end if;
  perform set_config('bl.assess_action', 'on', true);
  update public.second_opinions set state = 'submitted', submitted_at = now() where id = o;
  perform set_config('bl.assess_action', '', true);
end $$;

-- An approver checks the buyer-specific conclusions and shares them with the buyer's account.
create function public.share_second_opinion(o uuid, note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare b uuid; p text[];
begin
  if not private.has_role('approver') then raise exception 'not allowed'; end if;
  select brief_id into b from public.second_opinions where id = o and state = 'submitted';
  if b is null then raise exception 'only a submitted second opinion can be shared'; end if;
  p := public.second_opinion_problems(o);
  if cardinality(p) > 0 then raise exception 'not ready: %', array_to_string(p, ' | '); end if;
  perform set_config('bl.assess_action', 'on', true);
  update public.second_opinions set state = 'shared', shared_by = auth.uid(), shared_at = now(), review_note = left(note, 1500) where id = o;
  perform set_config('bl.assess_action', '', true);
  insert into public.enquiry_events (brief_id, actor, kind, detail, visible_to_client)
  values (b, auth.uid(), 'status', 'Your second opinion is ready in your account.', true);
end $$;

create function public.return_second_opinion(o uuid, note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_role('approver') then raise exception 'not allowed'; end if;
  if char_length(btrim(coalesce(note, ''))) = 0 then raise exception 'say what needs changing'; end if;
  perform set_config('bl.assess_action', 'on', true);
  update public.second_opinions set state = 'returned', review_note = left(note, 1500) where id = o and state = 'submitted';
  if not found then raise exception 'only a submitted second opinion can be returned'; end if;
  perform set_config('bl.assess_action', '', true);
end $$;

create function public.withdraw_second_opinion(o uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.opinion_staff(o) then raise exception 'not allowed'; end if;
  perform set_config('bl.assess_action', 'on', true);
  update public.second_opinions set state = 'withdrawn' where id = o and state <> 'withdrawn';
  perform set_config('bl.assess_action', '', true);
end $$;

-- Functions: nobody may call them unless granted here.
revoke all on function private.can_edit_assessments(), private.version_is_public(uuid), private.version_editable(uuid),
  private.opinion_staff(uuid), private.opinion_readable(uuid), private.opinion_editable(uuid), private.version_readable(uuid)
  from public, anon, authenticated;
grant execute on function private.version_is_public(uuid), private.version_readable(uuid) to anon, authenticated;
grant usage on schema private to anon;
grant execute on function private.can_edit_assessments(), private.version_editable(uuid), private.opinion_staff(uuid),
  private.opinion_readable(uuid), private.opinion_editable(uuid) to authenticated;
-- version_readable calls is_staff for signed-in people only; anon never reaches it.
revoke all on function public.assessment_touch(), public.assessment_versions_guard(), public.assessment_findings_guard(),
  public.second_opinions_guard(), public.second_opinion_homes_pin() from public, anon, authenticated;
revoke all on function public.assessment_problems(uuid), public.create_assessment(text, text, public.property_kind, boolean),
  public.start_assessment_revision(uuid), public.submit_assessment(uuid), public.approve_assessment(uuid, text),
  public.return_assessment(uuid, text), public.create_second_opinion(uuid),
  public.add_opinion_home(uuid, text, uuid, text, public.scope_kind, text), public.refresh_opinion_home(uuid),
  public.second_opinion_problems(uuid), public.submit_second_opinion(uuid), public.share_second_opinion(uuid, text),
  public.return_second_opinion(uuid, text), public.withdraw_second_opinion(uuid) from public, anon;
grant execute on function public.assessment_problems(uuid), public.create_assessment(text, text, public.property_kind, boolean),
  public.start_assessment_revision(uuid), public.submit_assessment(uuid), public.approve_assessment(uuid, text),
  public.return_assessment(uuid, text), public.create_second_opinion(uuid),
  public.add_opinion_home(uuid, text, uuid, text, public.scope_kind, text), public.refresh_opinion_home(uuid),
  public.second_opinion_problems(uuid), public.submit_second_opinion(uuid), public.share_second_opinion(uuid, text),
  public.return_second_opinion(uuid, text), public.withdraw_second_opinion(uuid) to authenticated;
