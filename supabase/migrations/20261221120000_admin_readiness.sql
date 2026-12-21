-- BL-028 Admin Console operational readiness: only the gaps found in the audit of 21 Dec 2026.
-- Undo: supabase/rollback/20261221120000_admin_readiness.sql
--
-- 1. Sales and Content Manager get identical access (BL-028 section 2). The last place they differed was
--    private.can_manage_media(): listing media, brochures, floor plans, testimonials and their storage.
-- 2. Listings record who submitted them, and why a Super Admin returned or unpublished one.
--    New transition: Unpublish (published -> draft), Super Admin only, with a reason.
-- 3. A rejected listing change carries a reason.
-- 4. A testimonial returned to draft by someone other than its last editor carries a reason.
-- 5. The enquiry inbox shows the client's email, also for signed-in clients who gave no mobile.
-- No existing four-eyes rule is changed.

-- 1. Sales = Content Manager ------------------------------------------------------------------------
create or replace function private.can_manage_media()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles
                  where user_id = auth.uid() and role in ('advisor', 'listings_editor', 'admin'))
     and private.is_active(auth.uid());
$$;

-- 2. Listings: submitted by, returned or unpublished with a reason -------------------------------
alter table public.projects
  add column if not exists submitted_by uuid,
  add column if not exists submitted_at timestamptz,
  add column if not exists review_note text,
  add column if not exists reviewed_by uuid,
  add column if not exists reviewed_at timestamptz;
alter table public.projects drop constraint if exists projects_review_note_length;
alter table public.projects add constraint projects_review_note_length check (char_length(review_note) <= 500);

create or replace function private.check_inventory_transition()
returns trigger language plpgsql set search_path = '' as $$
declare note text;
begin
  if tg_op = 'INSERT' then
    if new.listing_state <> 'draft' then raise exception 'Save a draft first.'; end if;
    new.submitted_by := null; new.submitted_at := null;
    new.review_note := null; new.reviewed_by := null; new.reviewed_at := null;
  elsif old.listing_state <> new.listing_state then
    if not (
      (old.listing_state = 'draft' and new.listing_state = 'in_review') or
      (old.listing_state = 'in_review' and new.listing_state in ('draft', 'published')) or
      (old.listing_state = 'published' and new.listing_state in ('delisted', 'draft')) or
      (old.listing_state = 'delisted' and new.listing_state = 'draft')
    ) then raise exception 'Invalid listing transition. Refresh and review the listing first.'; end if;
    if new.listing_state = 'delisted' and nullif(btrim(new.delist_reason), '') is null then
      raise exception 'A reason is needed to delist.';
    end if;
    if old.listing_state = 'published' and new.listing_state = 'draft' and auth.uid() is not null
       and not private.has_role('approver') then
      raise exception 'Only a Super Admin can unpublish a listing.';
    end if;
    note := left(nullif(btrim(new.review_note), ''), 500);
    if new.listing_state = 'in_review' then
      new.submitted_by := auth.uid(); new.submitted_at := clock_timestamp();
      new.review_note := null; new.reviewed_by := null; new.reviewed_at := null;
    elsif new.listing_state = 'published' then
      new.submitted_by := old.submitted_by; new.submitted_at := old.submitted_at;
      new.review_note := null; new.reviewed_by := auth.uid(); new.reviewed_at := clock_timestamp();
    elsif old.listing_state = 'published' and new.listing_state = 'draft' then
      if note is null then raise exception 'A reason is needed to unpublish.'; end if;
      new.submitted_by := old.submitted_by; new.submitted_at := old.submitted_at;
      new.review_note := note; new.reviewed_by := auth.uid(); new.reviewed_at := clock_timestamp();
    elsif old.listing_state = 'in_review' and new.listing_state = 'draft' then
      -- The person who sent it may take it back without a reason; anyone else says what needs correcting.
      if note is null and (old.submitted_by is null or auth.uid() is distinct from old.submitted_by) then
        raise exception 'Say what needs correcting before returning this listing.';
      end if;
      new.submitted_by := old.submitted_by; new.submitted_at := old.submitted_at;
      new.review_note := note; new.reviewed_by := auth.uid(); new.reviewed_at := clock_timestamp();
    else
      -- Delisting and restoring keep the last review as it was.
      new.submitted_by := old.submitted_by; new.submitted_at := old.submitted_at;
      new.review_note := old.review_note; new.reviewed_by := old.reviewed_by; new.reviewed_at := old.reviewed_at;
    end if;
  else
    -- Nobody writes these fields directly.
    new.submitted_by := old.submitted_by; new.submitted_at := old.submitted_at;
    new.review_note := old.review_note; new.reviewed_by := old.reviewed_by; new.reviewed_at := old.reviewed_at;
  end if;
  if new.listing_state = 'delisted' then
    new.accepts_enquiries := false;
    new.eoi_open := false;
  end if;
  if new.listing_state in ('in_review', 'published') and not new.is_sample and
    (new.checked_on is null or new.checked_on > (now() at time zone 'Asia/Kolkata')::date
     or not exists (select 1 from jsonb_array_elements(new.sources) s
       where jsonb_typeof(s) = 'string' and nullif(btrim(s #>> '{}'), '') is not null)) then
    raise exception 'Add a source and a checked-on date no later than today.';
  end if;
  new.updated_at := clock_timestamp();
  return new;
end $$;

-- Unpublishing, like delisting, takes a home off the featured list, so republishing never puts it back on top unasked.
create or replace function private.check_featured()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not new.featured then new.featured_order := null; end if;
  if new.listing_state = 'delisted'
     or (tg_op = 'UPDATE' and old.listing_state = 'published' and new.listing_state = 'draft'
         and (auth.uid() is null or private.has_role('admin'))) then
    new.featured := false;
    new.featured_order := null;
  end if;
  if ((tg_op = 'INSERT' and (new.featured or new.featured_order is not null))
      or (tg_op = 'UPDATE' and (new.featured is distinct from old.featured
                                or new.featured_order is distinct from old.featured_order)))
     and auth.uid() is not null and not private.has_role('admin') then
    raise exception 'Only a Super Admin can feature a listing or change its position.';
  end if;
  return new;
end $$;

create or replace function public.transition_listing(project text, new_state public.listing_state,
  expected_at timestamptz, reason text default null)
returns void language plpgsql set search_path = '' as $$
begin
  if not (private.has_role('listings_editor') or private.has_role('approver')) then
    raise exception 'Staff access required.';
  end if;
  if new_state in ('published', 'delisted') and not private.has_role('approver') then
    raise exception 'Only an approver or admin can publish or delist.';
  end if;
  if new_state = 'draft' and not private.has_role('approver')
     and exists (select 1 from public.projects p where p.id = project and p.listing_state = 'published') then
    raise exception 'Only a Super Admin can unpublish a listing.';
  end if;
  update public.projects set listing_state = new_state,
    delist_reason = case when new_state = 'delisted' then left(btrim(reason), 500) else delist_reason end,
    review_note = case when new_state = 'draft' then left(nullif(btrim(reason), ''), 500) else review_note end
    where id = project and updated_at = expected_at and listing_state <> new_state;
  if not found then raise exception 'Listing changed or unavailable. Refresh before continuing.'; end if;
end $$;

-- 3. Listing change requests: a rejection carries a reason --------------------------------------
alter table public.project_changes add column if not exists review_note text;
alter table public.project_changes drop constraint if exists project_changes_review_note_length;
alter table public.project_changes add constraint project_changes_review_note_length check (char_length(review_note) <= 500);
grant select (review_note) on public.project_changes to authenticated;

drop function if exists public.review_project_change(uuid, boolean);
create function public.review_project_change(change uuid, approve boolean, note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.project_changes; why text := left(nullif(btrim(coalesce(note, '')), ''), 500);
begin
  if not private.has_role('approver') then raise exception 'only an approver or admin can review'; end if;
  select * into c from public.project_changes where id = change and state = 'submitted' for update;
  if not found then raise exception 'nothing to review'; end if;
  if not approve and why is null then raise exception 'Say why the change is not approved.'; end if;
  if approve then
    update public.projects set
      price_label        = coalesce(c.proposed ->> 'price_label', price_label),
      price_from_inr     = coalesce((c.proposed ->> 'price_from_inr')::bigint, price_from_inr),
      all_in_from_inr    = coalesce((c.proposed ->> 'all_in_from_inr')::bigint, all_in_from_inr),
      all_in_note        = coalesce(c.proposed ->> 'all_in_note', all_in_note),
      availability       = coalesce(c.proposed ->> 'availability', availability),
      construction_status= coalesce(c.proposed ->> 'construction_status', construction_status),
      sales_stage        = coalesce((c.proposed ->> 'sales_stage')::public.sales_stage, sales_stage),
      possession         = coalesce(c.proposed ->> 'possession', possession),
      checked_on         = coalesce((c.proposed ->> 'checked_on')::date, checked_on),
      sources            = coalesce(c.proposed -> 'sources', sources)
    where id = c.project_id;
  end if;
  update public.project_changes set state = case when approve then 'approved'::public.change_state
                                                  else 'rejected'::public.change_state end,
         reviewed_by = auth.uid(), reviewed_at = now(), review_note = why
   where id = change;
end $$;
revoke all on function public.review_project_change(uuid, boolean, text) from public, anon;
grant execute on function public.review_project_change(uuid, boolean, text) to authenticated;

-- 4. Testimonials: a return to draft by someone else says what needs correcting ------------------
alter table public.client_stories add column if not exists review_note text;
alter table public.client_stories drop constraint if exists client_stories_review_note_length;
alter table public.client_stories add constraint client_stories_review_note_length check (char_length(review_note) <= 500);
grant select (review_note) on public.client_stories to authenticated;
grant update (review_note) on public.client_stories to authenticated;

create or replace function private.guard_client_story()
returns trigger language plpgsql set search_path = '' as $$
declare
  actor uuid := auth.uid();
  boss boolean;
  content_changed boolean;
  note text;
begin
  if actor is null then raise exception 'Sign in to edit'; end if;
  boss := private.has_role('admin');
  new.updated_at := clock_timestamp();
  if new.given_on > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'The testimonial date cannot be in the future';
  end if;

  if tg_op = 'INSERT' then
    if new.state <> 'draft' then raise exception 'Save a draft first'; end if;
    if new.featured and not boss then raise exception 'Only a Super Admin can feature a testimonial'; end if;
    if new.permission and btrim(new.consent_note) = '' then raise exception 'Note how and when the client gave consent'; end if;
    new.edited_by := actor;
    new.approved_by := null;
    new.review_note := null;
    new.consent_by := case when new.permission then actor end;
    new.consent_at := case when new.permission then clock_timestamp() end;
    return new;
  end if;

  new.id := old.id;
  new.edited_by := old.edited_by;
  new.approved_by := old.approved_by;
  new.consent_by := old.consent_by;
  new.consent_at := old.consent_at;
  note := left(nullif(btrim(coalesce(new.review_note, '')), ''), 500);
  new.review_note := old.review_note;  -- set only by a change of state below
  content_changed := (new.byline, new.quote, new.dilemma, new.advice, new.outcome, new.photo_path, new.service,
                      new.project_id, new.given_on, new.consent_note)
    is distinct from (old.byline, old.quote, old.dilemma, old.advice, old.outcome, old.photo_path, old.service,
                      old.project_id, old.given_on, old.consent_note);

  if new.featured is distinct from old.featured and not boss then
    raise exception 'Only a Super Admin can feature a testimonial';
  end if;

  -- Withdrawn consent: whatever else was asked, the testimonial comes off the site for good.
  if old.permission and not new.permission and old.state <> 'draft' then
    if content_changed then raise exception 'Withdraw consent on its own'; end if;
    new.state := 'archived';
    new.featured := false;
    new.photo_path := null;
    new.approved_by := null;
    new.consent_by := null;
    new.consent_at := null;
    return new;
  end if;

  if new.state = old.state then
    if old.state = 'draft' then
      if new.permission and btrim(new.consent_note) = '' then raise exception 'Note how and when the client gave consent'; end if;
      if content_changed or new.position is distinct from old.position or new.permission is distinct from old.permission then
        new.edited_by := actor;
      end if;
      if new.permission and (not old.permission or content_changed) then
        new.consent_by := actor;
        new.consent_at := clock_timestamp();
      elsif not new.permission then
        new.consent_by := null;
        new.consent_at := null;
      end if;
      return new;
    end if;
    if content_changed or new.permission is distinct from old.permission then
      raise exception '%', case old.state when 'archived' then 'Restore to draft before editing'
                                         else 'Unpublish or return to draft before editing' end;
    end if;
    if new.position is distinct from old.position and not (old.state = 'published' and boss) then
      raise exception 'Only a Super Admin can reorder a published testimonial';
    end if;
    return new;
  end if;

  -- A change of state never carries edits with it.
  if content_changed or new.permission is distinct from old.permission or new.position is distinct from old.position then
    raise exception 'Change the state on its own';
  end if;

  if new.state = 'archived' then
    new.featured := false;
    new.approved_by := null;
    new.review_note := note;
  elsif new.state = 'draft' then
    new.approved_by := null;  -- Unpublish, return from review, or restore from the archive.
    if old.state = 'review' and note is null and actor is distinct from old.edited_by then
      raise exception 'Say what needs correcting before returning this testimonial';
    end if;
    new.review_note := note;
  elsif new.state = 'review' then
    if old.state <> 'draft' then raise exception 'Submit a saved draft'; end if;
    if not new.permission then raise exception 'Permission required'; end if;
    if new.service is null or new.given_on is null then raise exception 'Add the service and the testimonial date first'; end if;
    new.review_note := null;
  elsif new.state = 'published' then
    if old.state <> 'review' or actor = old.edited_by or not boss then
      raise exception 'A different approver must publish a submitted story';
    end if;
    new.approved_by := actor;
    new.review_note := null;
  end if;
  return new;
end;
$$;

drop trigger if exists client_stories_audit on public.client_stories;
create trigger client_stories_audit after insert or update or delete on public.client_stories
  for each row execute function public.audit_row('id', 'state', 'byline', 'quote', 'dilemma', 'advice', 'outcome',
    'photo_path', 'service', 'project_id', 'given_on', 'position', 'featured', 'permission', 'consent_note', 'approved_by',
    'edited_by', 'review_note');

-- 5. Enquiry inbox: client email -----------------------------------------------------------------
-- The account email, only for someone allowed to see that client (themselves, a Super Admin, or the assigned team member).
create or replace function private.contact_email(uid uuid)
returns text language sql stable security definer set search_path = '' as $$
  select u.email::text from auth.users u where uid is not null and u.id = uid and private.can_see_user(uid);
$$;
revoke all on function private.contact_email(uuid) from public, anon;
grant execute on function private.contact_email(uuid) to authenticated;

create or replace view public.advisor_inbox with (security_invoker = true) as
 SELECT b.id,
    b.ref,
    'brief'::text AS item,
    b.kind::text AS kind,
    b.project_id,
    pr.name AS project_name,
    b.source,
    b.status::text AS status,
    b.contact_channel::text AS contact_channel,
    b.contact_time,
    b.assigned_advisor,
    b.user_id,
    COALESCE(p.full_name, b.contact_name) AS full_name,
    COALESCE(p.phone, b.contact_phone) AS phone,
    NULL::text AS eoi_type,
    NULL::text AS developer_receipt,
    b.payload,
    b.created_at,
    b.updated_at,
    COALESCE(NULLIF(lower(btrim(b.payload ->> 'email')), ''), private.contact_email(b.user_id)) AS email
   FROM public.briefs b
     LEFT JOIN public.profiles p ON p.id = b.user_id
     LEFT JOIN public.projects pr ON pr.id = b.project_id
UNION ALL
 SELECT e.id,
    e.ref,
    'eoi'::text AS item,
    'eoi'::text AS kind,
    e.project_id,
    pr.name AS project_name,
    'website'::text AS source,
    e.status::text AS status,
    e.contact_channel::text AS contact_channel,
    NULL::text AS contact_time,
    e.assigned_advisor,
    e.user_id,
    p.full_name,
    p.phone,
    e.eoi_type,
    e.developer_receipt,
    '{}'::jsonb AS payload,
    e.created_at,
    e.updated_at,
    private.contact_email(e.user_id) AS email
   FROM public.eois e
     LEFT JOIN public.profiles p ON p.id = e.user_id
     LEFT JOIN public.projects pr ON pr.id = e.project_id;

notify pgrst, 'reload schema';
