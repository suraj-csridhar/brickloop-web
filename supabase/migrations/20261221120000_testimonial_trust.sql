-- BL-029 Testimonials, trust and credibility (Suraj, 21 Dec 2026): only the two database gaps found in the audit.
-- Undo: supabase/rollback/20261221120000_testimonial_trust.sql. Tests: tests/trust-db.cjs.
--
-- 1. Renewed consent (BL-029 section 7, AC-10). Until now a change to a consented draft's wording kept consent and
--    simply stamped it again under the editor; only the Team console asked for the tick again. Now the database
--    refuses to keep consent through a change of wording, name or photograph unless the consent note changes too,
--    so the new version always carries its own record of how and when the client agreed to it.
-- 2. Withdrawal from a draft (BL-029 section 7, AC-09). A consented draft, for example one unpublished earlier,
--    can now be withdrawn as well: archiving it with consent cleared in the same change archives it, unfeatures it
--    and drops its photograph, as withdrawal already did for every other state.
-- Nothing else changes: four-eyes publishing, roles, policies, grants and the audit trigger stay as BL-028 left them.

create or replace function private.guard_client_story()
returns trigger language plpgsql set search_path = '' as $$
declare
  actor uuid := auth.uid();
  boss boolean;
  content_changed boolean;
  wording_changed boolean;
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
  -- BL-029: what the client agreed to is the wording, the name and the photograph. Removing a photograph asks for nothing.
  wording_changed := (new.byline, new.quote, new.dilemma, new.advice, new.outcome)
      is distinct from (old.byline, old.quote, old.dilemma, old.advice, old.outcome)
    or (new.photo_path is not null and new.photo_path is distinct from old.photo_path);

  if new.featured is distinct from old.featured and not boss then
    raise exception 'Only a Super Admin can feature a testimonial';
  end if;

  -- Withdrawn consent: whatever else was asked, the testimonial comes off the site for good.
  -- BL-029: a consented draft (for example one taken off the site with Unpublish) is withdrawn by archiving it
  -- with consent cleared in the same change.
  if old.permission and not new.permission and (old.state <> 'draft' or new.state = 'archived') then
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
      -- BL-029: consent was to the earlier version. Keeping it through a change of wording, name or photograph needs
      -- a new note of how and when the client agreed to the new version.
      if old.permission and new.permission and wording_changed and new.consent_note is not distinct from old.consent_note then
        raise exception 'The wording, name or photograph changed. Note how and when the client agreed to the new version';
      end if;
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

notify pgrst, 'reload schema';
