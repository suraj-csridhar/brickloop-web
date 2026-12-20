-- BL-021 Testimonial administration (Suraj, 20 Dec 2026).
-- Builds on client_stories (BL-007 to BL-016) and the listing-images bucket from BL-018. No new table, no new bucket.
--   1. New fields: photo (optional), service category, associated property (optional), testimonial date,
--      featured, and a staff-only consent note with who recorded consent and when.
--   2. States are Draft, Published and Archived. "review" stays as the approval step between Draft and Published,
--      because only a Super Admin other than the last editor publishes. The old "withdrawn" state becomes Archived.
--      New moves: Unpublish (Published to Draft, wording and consent kept), Archive (any state), Restore (Archived
--      to Draft). Withdrawing consent archives the testimonial, unfeatures it and drops its photo.
--   3. Featuring is for a Super Admin only, as for listings (BL-019). A Super Admin can also reorder a published
--      testimonial without unpublishing it; nothing else about a published testimonial can change.
--   4. Managing is limited to Content Manager and Super Admin through private.can_manage_media() (BL-018), which
--      leaves Sales out. Before this, has_role('listings_editor') also let Sales in after the role merge.
--   5. Every change goes to audit_log through the existing public.audit_row().
-- Rollback: supabase/rollback/20261220080000_testimonials.sql. Tests: tests/testimonials-db.cjs.

alter table public.client_stories drop constraint client_stories_state_check;
alter table public.client_stories disable trigger client_story_guard;  -- the guard needs a signed-in editor
update public.client_stories set state = 'archived', permission = false where state = 'withdrawn';
alter table public.client_stories enable trigger client_story_guard;

alter table public.client_stories
  add constraint client_stories_state_check check (state in ('draft', 'review', 'published', 'archived')),
  add column photo_path text
    constraint client_stories_photo_check check (photo_path is null or photo_path ~ '^testimonials/[0-9a-f-]{36}\.(webp|jpg)$'),
  add column service text
    constraint client_stories_service_check check (service is null or service in
      ('home_search', 'new_launch', 'quote_check', 'land', 'leasing')),
  add column project_id text references public.projects (id) on delete set null,
  add column given_on date,
  add column featured boolean not null default false,
  add column consent_note text not null default ''
    constraint client_stories_consent_note_check check (char_length(consent_note) <= 300),
  add column consent_by uuid,
  add column consent_at timestamptz,
  add constraint client_stories_ready_check check (state not in ('review', 'published')
    or (service is not null and given_on is not null and btrim(consent_note) <> '')) not valid;
-- not valid: a story published before BL-021 has no category, date or note yet; it stays up, and the guard asks for
-- them the next time it goes through review.

create index client_stories_project on public.client_stories (project_id);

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

-- Content Manager and Super Admin only (Sales out). can_manage_media() is the BL-018 check for exactly that.
drop policy authenticated_stories on public.client_stories;
drop policy create_stories on public.client_stories;
drop policy edit_stories on public.client_stories;
create policy authenticated_stories on public.client_stories for select to authenticated
  using ((state = 'published' and permission) or (select private.can_manage_media()));
create policy create_stories on public.client_stories for insert to authenticated
  with check ((select private.can_manage_media()));
create policy edit_stories on public.client_stories for update to authenticated
  using ((select private.can_manage_media())) with check ((select private.can_manage_media()));

grant select (photo_path, service, project_id, given_on, featured) on public.client_stories to anon, authenticated;
grant insert (photo_path, service, project_id, given_on, featured, consent_note),
      update (photo_path, service, project_id, given_on, featured, consent_note)
  on public.client_stories to authenticated;

-- The consent note and who recorded it stay staff-only: a column grant would show them to every signed-in member
-- on published rows.
create function public.testimonial_staff_details()
returns table (id uuid, consent_note text, consent_by uuid, consent_at timestamptz, edited_by uuid, approved_by uuid)
language sql stable security definer set search_path = '' as $$
  select s.id, s.consent_note, s.consent_by, s.consent_at, s.edited_by, s.approved_by
    from public.client_stories s
   where private.can_manage_media();
$$;
revoke all on function public.testimonial_staff_details() from public, anon;
grant execute on function public.testimonial_staff_details() to authenticated;

create trigger client_stories_audit after insert or update or delete on public.client_stories
  for each row execute function public.audit_row('id', 'state', 'byline', 'quote', 'dilemma', 'advice', 'outcome',
    'photo_path', 'service', 'project_id', 'given_on', 'position', 'featured', 'permission', 'consent_note', 'approved_by');

notify pgrst, 'reload schema';
