-- 1 Jan 2027 (Suraj): Post-Revamp Defect Resolution & UX Refinement, the database part.
-- Additive and backward compatible. No listing, enquiry, EOI, photo or document is removed, and no listing changes its
-- publication state. The free-text possession stays in `possession` and is copied, untouched, to `possession_legacy`.
-- Rollback: supabase/rollback/20270101170000_defect_resolution.sql. Tests: tests/defects-db.sh.
--
-- 1. Structured possession (BL-02, BL-03, BL-12): status, date, precision, optional phases, and a review note.
-- 2. Short display location for cards (BL-07).
-- 3. K-RERA verification and the developer's official EOI window, kept apart from the homepage launch label (BL-04).
-- 4. Publication rules: a new genuine listing needs an approved cover image, a possession status and a verified K-RERA
--    registration (or a stated reason it needs none); a published listing cannot say Ready to move while its stage says
--    otherwise (BL-03, BL-08, section 14). Listings already published keep their publication and are flagged instead.
-- 5. Official EOIs: only inside an open, approved window; a developer acknowledgement only with a recorded receipt.
-- 6. Media source notes (BL-08), brochure and layout availability, and document requests tracked apart (BL-13).
-- 7. Customer-facing detailed research (BL-11). Internal advisory notes stay in project_notes (30 Dec 2026).
-- 8. listing_review_list(): what needs a person's look, for the console.

-- ---------------------------------------------------------------- 1-3, 6-7: columns
alter table public.projects
  add column if not exists possession_status text,
  add column if not exists possession_date date,
  add column if not exists possession_precision text,
  add column if not exists possession_registered boolean not null default false,
  add column if not exists possession_phases jsonb not null default '[]'::jsonb,
  add column if not exists possession_legacy text,
  add column if not exists possession_review text,
  add column if not exists display_location text,
  add column if not exists rera_verified_on date,
  add column if not exists rera_verified_by uuid,
  add column if not exists rera_exempt_reason text,
  add column if not exists developer_eoi_status text not null default 'not_open',
  add column if not exists eoi_opens_on date,
  add column if not exists eoi_closes_on date,
  add column if not exists eoi_approved_at timestamptz,
  add column if not exists eoi_approved_by uuid,
  add column if not exists brochure_availability text,
  add column if not exists layout_availability text,
  add column if not exists research jsonb not null default '{}'::jsonb;

comment on column public.projects.possession_status is 'ready_to_move, expected, not_confirmed or not_applicable (1 Jan 2027). Readiness comes only from this, never from text.';
comment on column public.projects.possession_date is 'Last day of the stated period: 31 Jul 2032 for July 2032, 31 Dec 2030 for Q4 2030 or 2030.';
comment on column public.projects.possession_legacy is 'The free-text possession as it was on 1 Jan 2027, kept for reference.';
comment on column public.projects.possession_review is 'Why a person should check the possession fields. Empty when nothing needs checking.';
comment on column public.projects.developer_eoi_status is 'The developer''s official EOI window: not_open, open or closed. Separate from the homepage launch classification.';
comment on column public.projects.research is 'Customer-facing detailed research (1 Jan 2027): infrastructure, surroundings, market. Lists of short texts. Internal notes stay in project_notes.';

do $$ begin
  alter table public.projects add constraint projects_possession_status_check
    check (possession_status is null or possession_status in ('ready_to_move', 'expected', 'not_confirmed', 'not_applicable'));
  alter table public.projects add constraint projects_possession_precision_check
    check (possession_precision is null or possession_precision in ('day', 'month', 'quarter', 'year'));
  alter table public.projects add constraint projects_possession_dated
    check (coalesce(possession_status = 'expected', false) = (possession_date is not null and possession_precision is not null)
           and (possession_date is null) = (possession_precision is null));
  alter table public.projects add constraint projects_possession_registered_dated
    check (not possession_registered or possession_status = 'expected');
  alter table public.projects add constraint projects_possession_phases_shape
    check (jsonb_typeof(possession_phases) = 'array' and jsonb_array_length(possession_phases) <= 12);
  alter table public.projects add constraint projects_possession_review_text
    check (possession_review is null or char_length(possession_review) between 1 and 300);
  alter table public.projects add constraint projects_display_location_text
    check (display_location is null or (char_length(display_location) between 2 and 40 and display_location ~ '[^[:space:]]' and display_location !~ '[,;]'));
  alter table public.projects add constraint projects_rera_exempt_text
    check (rera_exempt_reason is null or char_length(rera_exempt_reason) between 5 and 300);
  alter table public.projects add constraint projects_developer_eoi_status_check
    check (developer_eoi_status in ('not_open', 'open', 'closed'));
  alter table public.projects add constraint projects_eoi_window
    check (eoi_opens_on is null or eoi_closes_on is null or eoi_closes_on >= eoi_opens_on);
  alter table public.projects add constraint projects_eoi_open_needs_rera
    check (developer_eoi_status <> 'open' or rera_verified_on is not null);
  alter table public.projects add constraint projects_document_availability_check
    check ((brochure_availability is null or brochure_availability in ('available', 'via_advisor', 'unavailable'))
       and (layout_availability is null or layout_availability in ('available', 'via_advisor', 'unavailable')));
  alter table public.projects add constraint projects_research_shape
    check (jsonb_typeof(research) = 'object' and (research - array['infrastructure', 'surroundings', 'market']) = '{}'::jsonb
      and not jsonb_path_exists(research, '$.* ? (@.type() != "array" || @.size() > 12)')
      and not jsonb_path_exists(research, '$.*[*] ? (@.type() != "string" || @ like_regex "^\\s*$" || @ like_regex "^(.{100}){3}." flag "s")'));
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- 1: reading the old free text, without guessing
-- Returns the structured possession a legacy text clearly states. Ready to move is never read from text: it comes only
-- from a confirmed stage. Anything it cannot read with certainty gets a review note and no status.
create or replace function private.parse_possession(t text, stage text default null)
returns table (status text, d date, prec text, phases jsonb, review text)
language plpgsql immutable set search_path to '' as $$
declare
  s text := lower(btrim(coalesce(t, '')));
  months constant text[] := array['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
  m text[]; ds date[] := '{}'; dm date[] := '{}'; dq date[] := '{}'; dy date[] := '{}';
  x date; lab text; n int;
begin
  if stage = 'ready_to_move' then
    return query select 'ready_to_move'::text, null::date, null::text, '[]'::jsonb,
      case when s <> '' and s !~ 'ready|occupancy' then 'The stage says Ready to move but the old text reads "' || left(t, 120) || '". Check it.' end;
    return;
  end if;
  if s = '' then return query select 'not_confirmed'::text, null::date, null::text, '[]'::jsonb, null::text; return; end if;
  -- exact dates: 31-07-2032, 31/07/2032, 31.07.2032 (day first, as Indian documents write them)
  for m in select regexp_matches(s, '\m(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\M', 'g') loop
    begin x := make_date(m[3]::int, m[2]::int, m[1]::int); ds := ds || x; exception when others then null; end;
  end loop;
  -- month and year: Jul 2032, July 2032, Sept 2032, July, 2032
  for m in select regexp_matches(s, '\m(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(\d{4})\M', 'g') loop
    n := array_position(months, m[1]);
    dm := dm || (make_date(m[2]::int, n, 1) + interval '1 month - 1 day')::date;
  end loop;
  -- quarter: Q4 2030, Q4-2030, 2030 Q4
  for m in select regexp_matches(s, '\mq([1-4])[\s-]*(\d{4})\M', 'g') loop
    dq := dq || (make_date(m[2]::int, m[1]::int * 3, 1) + interval '1 month - 1 day')::date;
  end loop;
  for m in select regexp_matches(s, '\m(\d{4})[\s-]*q([1-4])\M', 'g') loop
    dq := dq || (make_date(m[1]::int, m[2]::int * 3, 1) + interval '1 month - 1 day')::date;
  end loop;
  lab := (regexp_match(btrim(t), '^\s*(phase[^:]{0,60}):', 'i'))[1];
  -- More than one period (a range, or several phases): a person decides
  if s ~ '\mto\M|–|—|\mby phase|\mphases\M|;'
     or (select count(distinct v) from unnest(ds || dm || dq) v) > 1 and not (cardinality(ds) = 1 and cardinality(dq) = 0
        and (select bool_and(date_trunc('month', v) = date_trunc('month', ds[1])) from unnest(dm) v)) then
    return query select null::text, null::date, null::text, '[]'::jsonb,
      'Several dates in "' || left(t, 160) || '". Enter each phase, or the date that applies to the homes listed.';
    return;
  end if;
  if cardinality(ds) = 1 then
    return query select 'expected'::text, ds[1], 'day'::text,
      case when lab is not null then jsonb_build_array(jsonb_build_object('label', btrim(lab), 'date', ds[1], 'precision', 'day')) else '[]'::jsonb end,
      case when lab is not null then 'Read as ' || btrim(lab) || ' only. Confirm whether this is the K-RERA date and add any other phases.'
           else 'Exact date read from text. Confirm whether it is the K-RERA registered date.' end;
    return;
  end if;
  if cardinality(dm) = 1 then
    return query select 'expected'::text, dm[1], 'month'::text,
      case when lab is not null then jsonb_build_array(jsonb_build_object('label', btrim(lab), 'date', dm[1], 'precision', 'month')) else '[]'::jsonb end,
      case when lab is not null then 'Read as ' || btrim(lab) || ' only. Add any other phases.' end;
    return;
  end if;
  if cardinality(dq) = 1 then return query select 'expected'::text, dq[1], 'quarter'::text, '[]'::jsonb, null::text; return; end if;
  for m in select regexp_matches(s, '\m(20\d\d)\M', 'g') loop dy := dy || make_date(m[1]::int, 12, 31); end loop;
  if cardinality(dy) = 1 and s ~ '^(possession\s*(in|by)?\s*)?(20\d\d)$' then
    return query select 'expected'::text, dy[1], 'year'::text, '[]'::jsonb, null::text; return;
  end if;
  return query select null::text, null::date, null::text, '[]'::jsonb, 'Could not read "' || left(t, 160) || '". Enter the possession status and date.';
end $$;

-- ---------------------------------------------------------------- 4: rules on every save
create or replace function private.check_listing_rules()
returns trigger language plpgsql set search_path to '' as $$
declare
  boss constant boolean := auth.uid() is null or private.has_role('admin');
  publishing constant boolean := new.listing_state = 'published' and (tg_op = 'INSERT' or old.listing_state <> 'published');
  ready_status constant boolean := new.possession_status = 'ready_to_move';
  ready_stage constant boolean := new.sales_stage::text = 'ready_to_move';
begin
  -- Sign-offs only a Super Admin gives: K-RERA verification, a K-RERA exemption and the EOI workflow approval
  if tg_op = 'UPDATE' and not boss and (
       new.rera_verified_on is distinct from old.rera_verified_on or new.rera_exempt_reason is distinct from old.rera_exempt_reason
    or new.eoi_approved_at is distinct from old.eoi_approved_at or new.possession_registered is distinct from old.possession_registered) then
    raise exception 'Only a Super Admin can verify K-RERA, record an exemption, mark a registered possession date or approve EOIs.';
  end if;
  if tg_op = 'INSERT' and not boss and (new.rera_verified_on is not null or new.rera_exempt_reason is not null
     or new.eoi_approved_at is not null or new.possession_registered) then
    raise exception 'Only a Super Admin can verify K-RERA, record an exemption, mark a registered possession date or approve EOIs.';
  end if;
  if new.rera_verified_on is distinct from (case when tg_op = 'UPDATE' then old.rera_verified_on end) then
    new.rera_verified_by := case when new.rera_verified_on is null then null else auth.uid() end;
  end if;
  -- A changed K-RERA number needs verifying again
  if tg_op = 'UPDATE' and new.rera_number is distinct from old.rera_number and new.rera_verified_on is not distinct from old.rera_verified_on then
    new.rera_verified_on := null; new.rera_verified_by := null;
  end if;
  -- The EOI approval covers one window: it lapses when the window closes, moves or loses its K-RERA verification
  if new.developer_eoi_status <> 'open' or new.rera_verified_on is null
     or (tg_op = 'UPDATE' and (new.eoi_opens_on, new.eoi_closes_on) is distinct from (old.eoi_opens_on, old.eoi_closes_on)
         and new.eoi_approved_at is not distinct from old.eoi_approved_at) then
    new.eoi_approved_at := null;
  end if;
  if new.eoi_approved_at is distinct from (case when tg_op = 'UPDATE' then old.eoi_approved_at end) then
    new.eoi_approved_by := case when new.eoi_approved_at is null then null else auth.uid() end;
  end if;
  -- The older EOI switch now follows the official window; the site and the EOI check read it (eois_before_insert)
  new.eoi_open := new.listing_state <> 'delisted' and new.sales_stage::text in ('pre_launch', 'new_launch')
    and new.developer_eoi_status = 'open' and new.eoi_approved_at is not null and new.rera_verified_on is not null;
  if new.possession_status = 'not_applicable' and new.home_type not in ('plot', 'farm') then
    raise exception 'Possession can be Not applicable only for plots and farmland.';
  end if;
  if new.possession_registered and new.possession_precision <> 'day' then
    raise exception 'A registered possession date needs the exact day from K-RERA.';
  end if;
  -- A published listing never contradicts itself about being ready
  if not new.is_sample and new.listing_state = 'published' and (publishing
     or new.possession_status is distinct from old.possession_status or new.sales_stage is distinct from old.sales_stage)
     and ready_status <> ready_stage then
    raise exception 'Stage and possession disagree: a listing is Ready to move only when both say so.';
  end if;
  if publishing and not new.is_sample then
    if new.possession_status is null then raise exception 'Choose a possession status before publishing.'; end if;
    if new.rera_exempt_reason is null and (nullif(btrim(coalesce(new.rera_number, '')), '') is null or new.rera_verified_on is null) then
      raise exception 'Verify the K-RERA registration before publishing (or record why this listing needs none).';
    end if;
    if not exists (select 1 from public.listing_media m where m.project_id = new.id
                    and m.kind::text in ('photo', 'render', 'brickloop_render') and m.review_state = 'approved') then
      raise exception 'Add and approve a cover image before publishing.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists projects_rules on public.projects;
create trigger projects_rules before insert or update on public.projects
  for each row execute function private.check_listing_rules();

-- ---------------------------------------------------------------- 1: fill the structured fields from the old text
-- Only rows without a status; `possession` itself is not changed. The trigger above runs, but changes no publication.
update public.projects p set
  possession_legacy = coalesce(p.possession_legacy, p.possession),
  possession_status = r.status, possession_date = r.d, possession_precision = r.prec,
  possession_phases = r.phases, possession_review = r.review
from public.projects q cross join lateral private.parse_possession(q.possession, q.sales_stage::text) r
where q.id = p.id and p.possession_status is null and p.possession_review is null;

-- ---------------------------------------------------------------- 5: official EOIs
-- Same checks as before (published, taking enquiries, EOI switch on), plus the developer's dates in India time.
create or replace function public.eois_before_insert()
 returns trigger language plpgsql security definer set search_path to '' as $function$
declare route text; opens date; closes date; today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select eoi_route, eoi_opens_on, eoi_closes_on into route, opens, closes from public.projects
   where id = new.project_id and listing_state = 'published' and eoi_open and accepts_enquiries;
  if not found or (opens is not null and today < opens) or (closes is not null and today > closes) then
    raise exception 'this project is not taking EOIs';
  end if;
  if auth.uid() is not null and not private.is_staff() then
    if new.user_id is distinct from auth.uid() then raise exception 'records can only be created for yourself'; end if;
    new.status := 'registered';
    new.developer_receipt := 'not_sent';
    new.assigned_advisor := null;
    new.withdrawn_at := null;
  end if;
  new.eoi_type := coalesce(nullif(new.eoi_type, ''), route, 'Standard');
  new.created_at := now();
  new.updated_at := now();
  return new;
end $function$;

create or replace function private.check_eoi_receipt()
returns trigger language plpgsql set search_path to '' as $$
begin
  if new.status::text = 'receipt_confirmed' and coalesce(nullif(btrim(new.developer_receipt), ''), 'not_sent') = 'not_sent' then
    raise exception 'Record the developer''s acknowledgement before marking it received.';
  end if;
  return new;
end $$;
drop trigger if exists eois_receipt on public.eois;
create trigger eois_receipt before insert or update on public.eois for each row execute function private.check_eoi_receipt();

-- A website EOI request (marked 'EOI requested') is accepted only while the project's official window is open and
-- approved. Notify-me requests and general launch interest are other enquiries and never become EOIs by themselves.
create or replace function private.brief_eoi_request()
returns trigger language plpgsql security definer set search_path to '' as $$
declare today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if coalesce(new.payload ->> 'open_items', '') = 'EOI requested' and not exists (
       select 1 from public.projects p where p.id = new.project_id and p.listing_state = 'published' and p.eoi_open
          and p.accepts_enquiries and (p.eoi_opens_on is null or p.eoi_opens_on <= today)
          and (p.eoi_closes_on is null or p.eoi_closes_on >= today)) then
    raise exception 'this project is not taking EOIs';
  end if;
  return new;
end $$;
drop trigger if exists briefs_eoi_request on public.briefs;
create trigger briefs_eoi_request before insert on public.briefs for each row execute function private.brief_eoi_request();

-- ---------------------------------------------------------------- 6: media source, documents
alter table public.listing_media add column if not exists source_note text;
do $$ begin
  alter table public.listing_media add constraint listing_media_source_note_text check (source_note is null or char_length(source_note) between 2 and 200);
exception when duplicate_object then null; end $$;

create table if not exists public.document_requests (
  id uuid primary key default gen_random_uuid(),
  brief_id uuid not null references public.briefs (id) on delete cascade,
  project_id text references public.projects (id) on delete set null,
  doc_kind text not null check (doc_kind in ('brochure', 'layout')),
  availability text not null check (availability in ('available', 'via_advisor', 'unavailable')),
  media_id uuid references public.listing_media (id) on delete set null,
  doc_version text,
  state text not null default 'pending' check (state in ('pending', 'sending', 'sent', 'failed', 'fulfilled_manually', 'cancelled')),
  attempts integer not null default 0 check (attempts >= 0),
  last_error text check (last_error is null or char_length(last_error) <= 500),
  note text check (note is null or char_length(note) <= 500),
  sent_at timestamptz,
  fulfilled_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (brief_id, doc_kind)
);
comment on table public.document_requests is 'Brochure and layout requests (1 Jan 2027), one row per document. sent only when the delivery service confirms it; fulfilled_manually when a team member sends it.';
create index if not exists document_requests_open_idx on public.document_requests (state, created_at) where state in ('pending', 'failed');
alter table public.document_requests enable row level security;
drop policy if exists document_requests_staff on public.document_requests;
create policy document_requests_staff on public.document_requests for select to authenticated using (private.is_staff());
drop policy if exists document_requests_update on public.document_requests;
create policy document_requests_update on public.document_requests for update to authenticated
  using (private.is_staff()) with check (private.is_staff());
revoke all on public.document_requests from anon, authenticated;
grant select on public.document_requests to authenticated;
grant update (state, note) on public.document_requests to authenticated;

-- A person records only a manual send, a cancellation or a retry; sent (by the service) is never set by hand.
create or replace function private.document_request_touch()
returns trigger language plpgsql set search_path to '' as $$
begin
  if auth.uid() is not null and new.state is distinct from old.state then
    if new.state not in ('fulfilled_manually', 'cancelled', 'pending') or (new.state = 'pending' and old.state <> 'failed') then
      raise exception 'A team member can mark a request sent by hand, cancel it, or retry a failed one.';
    end if;
    if new.state = 'fulfilled_manually' then new.fulfilled_by := auth.uid(); new.sent_at := now(); end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists document_requests_touch on public.document_requests;
create trigger document_requests_touch before update on public.document_requests for each row execute function private.document_request_touch();
drop trigger if exists document_requests_audit on public.document_requests;
create trigger document_requests_audit after insert or update or delete on public.document_requests for each row execute function public.audit_row();

-- Each brochure or layout enquiry becomes one request per document, with the version on file at that moment.
-- The site marks them in open_items: 'Brochure, by email', 'Floor plans, by email', or both (the older wording too).
create or replace function private.brief_documents()
returns trigger language plpgsql security definer set search_path to '' as $$
declare
  o text := lower(coalesce(new.payload ->> 'open_items', ''));
  k text; mid uuid; mpath text; mat timestamptz; avail text;
begin
  if new.project_id is null or o !~ '(brochure|floor plans).*by email' then return new; end if;
  foreach k in array array['brochure', 'layout'] loop
    continue when (k = 'brochure' and o !~ 'brochure') or (k = 'layout' and o !~ 'floor plans');
    mid := null; mpath := null; mat := null;
    select m.id, m.path, m.updated_at into mid, mpath, mat from public.listing_media m
     where m.project_id = new.project_id and m.review_state = 'approved'
       and m.kind::text = case k when 'brochure' then 'brochure' else 'floor_plan' end
     order by m.updated_at desc limit 1;
    select case k when 'brochure' then p.brochure_availability else p.layout_availability end into avail
      from public.projects p where p.id = new.project_id;
    avail := coalesce(avail, case when mid is not null then 'available' else 'via_advisor' end);
    insert into public.document_requests (brief_id, project_id, doc_kind, availability, media_id, doc_version)
    values (new.id, new.project_id, k, avail, mid, case when mid is not null then mpath || ' @ ' || to_char(mat, 'YYYY-MM-DD HH24:MI') end)
    on conflict (brief_id, doc_kind) do nothing;
  end loop;
  return new;
end $$;
drop trigger if exists briefs_documents on public.briefs;
create trigger briefs_documents after insert on public.briefs for each row execute function private.brief_documents();

-- ---------------------------------------------------------------- 8: what needs a person's look (console)
create or replace function public.listing_review_list()
returns table (project_id text, name text, listing_state text, issue text, detail text)
language plpgsql stable security definer set search_path to '' as $$
declare today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if not (private.has_role('listings_editor') or private.has_role('approver')) then raise exception 'not allowed'; end if;
  return query
  select p.id, p.name, p.listing_state::text, x.issue, x.detail
    from public.projects p
    cross join lateral (values
      ('possession', p.possession_review),
      ('possession', case when p.possession_status is null and p.possession_review is null then 'No possession status yet.' end),
      ('possession_overdue', case when p.possession_status = 'expected' and p.possession_date < today
         then 'The expected possession date has passed. Check with the developer; the listing is not marked Ready on its own.' end),
      ('cover_image', case when p.listing_state = 'published' and not p.is_sample and not exists (select 1 from public.listing_media m
         where m.project_id = p.id and m.kind::text in ('photo', 'render', 'brickloop_render') and m.review_state = 'approved')
         then 'Published without an approved cover image. Add one; the listing stays published meanwhile.' end),
      ('rera', case when p.listing_state = 'published' and not p.is_sample and p.rera_exempt_reason is null and p.rera_verified_on is null
         then 'Published before K-RERA verification was recorded. Verify it.' end),
      ('display_location', case when p.listing_state in ('published', 'in_review') and p.display_location is null
         then 'No short display location for the cards.' end),
      ('eoi_window', case when p.developer_eoi_status = 'open' and p.eoi_closes_on < today
         then 'The EOI window has closed by date. Mark it closed.' end)
    ) x(issue, detail)
   where x.detail is not null and p.listing_state <> 'delisted'
   order by p.listing_state = 'published' desc, p.name, x.issue;
end $$;
revoke all on function public.listing_review_list() from public, anon;
grant execute on function public.listing_review_list() to authenticated;

-- ---------------------------------------------------------------- grants (projects uses column grants)
grant select (possession_status, possession_date, possession_precision, possession_registered, possession_phases,
              display_location, rera_verified_on, developer_eoi_status, eoi_opens_on, eoi_closes_on,
              brochure_availability, layout_availability, research) on public.projects to anon, authenticated;
grant select (possession_legacy, possession_review, rera_exempt_reason, eoi_approved_at) on public.projects to authenticated;
grant insert (possession_status, possession_date, possession_precision, possession_registered, possession_phases, possession_review,
              display_location, rera_verified_on, rera_exempt_reason, developer_eoi_status, eoi_opens_on, eoi_closes_on, eoi_approved_at,
              brochure_availability, layout_availability, research),
      update (possession_status, possession_date, possession_precision, possession_registered, possession_phases, possession_review,
              display_location, rera_verified_on, rera_exempt_reason, developer_eoi_status, eoi_opens_on, eoi_closes_on, eoi_approved_at,
              brochure_availability, layout_availability, research) on public.projects to authenticated;
grant select (source_note) on public.listing_media to anon, authenticated;
grant insert (source_note), update (source_note) on public.listing_media to authenticated;

notify pgrst, 'reload schema';
