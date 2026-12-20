-- Undo BL-021 (20261220080000_testimonials.sql). Puts client_stories back as it was on 19 Dec 2026.
-- Archived testimonials return to the old "withdrawn" state. Photos stay in the listing-images bucket under
-- testimonials/ and can be removed there.
drop trigger if exists client_stories_audit on public.client_stories;
drop function if exists public.testimonial_staff_details();
drop policy authenticated_stories on public.client_stories;
drop policy create_stories on public.client_stories;
drop policy edit_stories on public.client_stories;
alter table public.client_stories drop constraint client_stories_ready_check;
alter table public.client_stories drop constraint client_stories_state_check;
alter table public.client_stories disable trigger client_story_guard;  -- the guard needs a signed-in editor
update public.client_stories set state = 'withdrawn', permission = false where state = 'archived';
alter table public.client_stories enable trigger client_story_guard;
alter table public.client_stories
  add constraint client_stories_state_check check (state in ('draft','review','published','withdrawn')),
  drop column photo_path, drop column service, drop column project_id, drop column given_on,
  drop column featured, drop column consent_note, drop column consent_by, drop column consent_at;
create or replace function private.guard_client_story() returns trigger language plpgsql set search_path='' as $$
declare actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Sign in to edit'; end if;
  new.updated_at := clock_timestamp();
  new.approved_by := null;
  if tg_op='INSERT' then
    if new.state <> 'draft' then raise exception 'Save a draft first'; end if;
    new.edited_by := actor;
    return new;
  end if;
  new.id := old.id;
  new.edited_by := old.edited_by;
  if new.state='draft' then
    if old.state='published' then raise exception 'Withdraw before revising'; end if;
    new.edited_by := actor;
  else
    if (new.byline,new.quote,new.dilemma,new.advice,new.outcome,new.position)
       is distinct from (old.byline,old.quote,old.dilemma,old.advice,old.outcome,old.position)
      then raise exception 'Edit the draft before submission'; end if;
    if new.state='withdrawn' then
      new.permission := false;
    elsif not (old.permission and new.permission) then
      raise exception 'Permission required';
    elsif new.state='published' then
      if old.state<>'review' or actor=old.edited_by or not (private.has_role('approver') or private.has_role('admin'))
        then raise exception 'A different approver must publish a submitted story'; end if;
      new.approved_by := actor;
    elsif new.state='review' and old.state<>'draft' then
      raise exception 'Submit a saved draft';
    end if;
  end if;
  return new;
end;
$$;
create policy authenticated_stories on public.client_stories for select to authenticated
using ((state='published' and permission) or (select private.has_role('admin') or private.has_role('approver') or private.has_role('listings_editor')));
create policy create_stories on public.client_stories for insert to authenticated
with check ((select private.has_role('admin') or private.has_role('approver') or private.has_role('listings_editor')));
create policy edit_stories on public.client_stories for update to authenticated
using ((select private.has_role('admin') or private.has_role('approver') or private.has_role('listings_editor')));
notify pgrst, 'reload schema';
