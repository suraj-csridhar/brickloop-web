-- Undo BL-028 (20261221120000_admin_readiness.sql). Puts back the definitions live before it.
-- The review fields on listings, change requests and testimonials are dropped with their notes;
-- the audit log keeps every earlier value.

-- 1. Media and testimonials back to Content Manager and Super Admin only
create or replace function private.can_manage_media()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles
                  where user_id = auth.uid() and role in ('listings_editor', 'admin'))
     and private.is_active(auth.uid());
$$;

-- 2. Listings (an unpublished listing stays a draft)
create or replace function private.check_inventory_transition()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op='INSERT' then
    if new.listing_state <> 'draft' then raise exception 'Save a draft first.'; end if;
  elsif old.listing_state <> new.listing_state then
    if not (
      (old.listing_state='draft' and new.listing_state='in_review') or
      (old.listing_state='in_review' and new.listing_state in ('draft','published')) or
      (old.listing_state='published' and new.listing_state='delisted') or
      (old.listing_state='delisted' and new.listing_state='draft')
    ) then raise exception 'Invalid listing transition. Refresh and review the listing first.'; end if;
    if new.listing_state='delisted' and nullif(btrim(new.delist_reason),'') is null then
      raise exception 'A reason is needed to delist.';
    end if;
  end if;
  if new.listing_state='delisted' then
    new.accepts_enquiries := false;
    new.eoi_open := false;
  end if;
  if new.listing_state in ('in_review','published') and not new.is_sample and
    (new.checked_on is null or new.checked_on > (now() at time zone 'Asia/Kolkata')::date
     or not exists(select 1 from jsonb_array_elements(new.sources) s
       where jsonb_typeof(s)='string' and nullif(btrim(s #>> '{}'),'') is not null)) then
    raise exception 'Add a source and a checked-on date no later than today.';
  end if;
  new.updated_at := clock_timestamp();
  return new;
end $$;

create or replace function private.check_featured()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not new.featured then new.featured_order := null; end if;
  if new.listing_state = 'delisted' then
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
  if new_state in ('published','delisted') and not private.has_role('approver') then
    raise exception 'Only an approver or admin can publish or delist.';
  end if;
  update public.projects set listing_state=new_state,
    delist_reason=case when new_state='delisted' then left(btrim(reason),500) else delist_reason end
    where id=project and updated_at=expected_at and listing_state<>new_state;
  if not found then raise exception 'Listing changed or unavailable. Refresh before continuing.'; end if;
end $$;

alter table public.projects drop constraint if exists projects_review_note_length,
  drop column if exists submitted_by, drop column if exists submitted_at,
  drop column if exists review_note, drop column if exists reviewed_by, drop column if exists reviewed_at;

-- 3. Change requests
drop function if exists public.review_project_change(uuid, boolean, text);
create function public.review_project_change(change uuid, approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.project_changes;
begin
  if not private.has_role('approver') then raise exception 'only an approver or admin can review'; end if;
  select * into c from public.project_changes where id = change and state = 'submitted' for update;
  if not found then raise exception 'nothing to review'; end if;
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
         reviewed_by = auth.uid(), reviewed_at = now()
   where id = change;
end $$;
revoke all on function public.review_project_change(uuid, boolean) from public, anon;
grant execute on function public.review_project_change(uuid, boolean) to authenticated;
alter table public.project_changes drop constraint if exists project_changes_review_note_length, drop column if exists review_note;

-- 4. Testimonials
create or replace function private.guard_client_story() returns trigger
language plpgsql set search_path = '' as $$
declare
  actor uuid := auth.uid();
  boss boolean;
  content_changed boolean;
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
    new.consent_by := case when new.permission then actor end;
    new.consent_at := case when new.permission then clock_timestamp() end;
    return new;
  end if;

  new.id := old.id;
  new.edited_by := old.edited_by;
  new.approved_by := old.approved_by;
  new.consent_by := old.consent_by;
  new.consent_at := old.consent_at;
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
  elsif new.state = 'draft' then
    new.approved_by := null;  -- Unpublish, return from review, or restore from the archive.
  elsif new.state = 'review' then
    if old.state <> 'draft' then raise exception 'Submit a saved draft'; end if;
    if not new.permission then raise exception 'Permission required'; end if;
    if new.service is null or new.given_on is null then raise exception 'Add the service and the testimonial date first'; end if;
  elsif new.state = 'published' then
    if old.state <> 'review' or actor = old.edited_by or not boss then
      raise exception 'A different approver must publish a submitted story';
    end if;
    new.approved_by := actor;
  end if;
  return new;
end;
$$;

drop trigger if exists client_stories_audit on public.client_stories;
create trigger client_stories_audit after insert or update or delete on public.client_stories
  for each row execute function public.audit_row('id', 'state', 'byline', 'quote', 'dilemma', 'advice', 'outcome',
    'photo_path', 'service', 'project_id', 'given_on', 'position', 'featured', 'permission', 'consent_note', 'approved_by');
alter table public.client_stories drop constraint if exists client_stories_review_note_length, drop column if exists review_note;

-- 5. Enquiry inbox without the email column
drop view if exists public.advisor_inbox;
create view public.advisor_inbox with (security_invoker = true) as
 SELECT b.id, b.ref, 'brief'::text AS item, b.kind::text AS kind, b.project_id, pr.name AS project_name, b.source,
    b.status::text AS status, b.contact_channel::text AS contact_channel, b.contact_time, b.assigned_advisor, b.user_id,
    COALESCE(p.full_name, b.contact_name) AS full_name, COALESCE(p.phone, b.contact_phone) AS phone,
    NULL::text AS eoi_type, NULL::text AS developer_receipt, b.payload, b.created_at, b.updated_at
   FROM public.briefs b LEFT JOIN public.profiles p ON p.id = b.user_id LEFT JOIN public.projects pr ON pr.id = b.project_id
UNION ALL
 SELECT e.id, e.ref, 'eoi'::text, 'eoi'::text, e.project_id, pr.name, 'website'::text, e.status::text,
    e.contact_channel::text, NULL::text, e.assigned_advisor, e.user_id, p.full_name, p.phone, e.eoi_type,
    e.developer_receipt, '{}'::jsonb, e.created_at, e.updated_at
   FROM public.eois e LEFT JOIN public.profiles p ON p.id = e.user_id LEFT JOIN public.projects pr ON pr.id = e.project_id;
revoke all on public.advisor_inbox from public, anon;
grant select on public.advisor_inbox to authenticated;
drop function if exists private.contact_email(uuid);

notify pgrst, 'reload schema';
