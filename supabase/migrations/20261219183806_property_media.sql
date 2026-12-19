-- BL-018 Property media management.
-- Builds on listing_media and the two listing buckets from 15 Dec 2026. No new table and no new bucket.
--   1. Two more categories: developer render and floor plan (photo and brochure stay).
--   2. An approval state on every file. Only approved files show on a published listing.
--      A Content Manager's upload or edit waits for a Super Admin; a Super Admin's own is approved at once.
--   3. Adding, changing, ordering and removing media is limited to Content Manager and Super Admin
--      (Sales can still see media in the console, but cannot change it).
-- Every change is already written to audit_log by the existing listing_media_audit trigger.

alter type public.media_kind add value if not exists 'render';
alter type public.media_kind add value if not exists 'floor_plan';

alter table public.listing_media
  add column review_state text not null default 'pending'
    constraint listing_media_review_state_check check (review_state in ('pending', 'approved', 'rejected')),
  add column reviewed_by uuid references auth.users (id) on delete set null,
  add column reviewed_at timestamptz,
  add column review_note text constraint listing_media_review_note_check check (char_length(review_note) <= 300);

create index listing_media_pending on public.listing_media (project_id) where review_state = 'pending';
create index listing_media_reviewed_by on public.listing_media (reviewed_by);

-- Content Manager or Super Admin, on an active account. Deliberately not has_role('listings_editor'),
-- which since the role merge also answers yes for Sales.
create or replace function private.can_manage_media()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.user_roles
                  where user_id = auth.uid() and role in ('listings_editor', 'admin'))
     and private.is_active(auth.uid());
$$;
revoke all on function private.can_manage_media() from public;
grant execute on function private.can_manage_media() to authenticated;

-- Sets who added a file and its approval state, and stops anyone but a Super Admin approving.
create or replace function public.listing_media_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  boss constant boolean := private.has_role('admin');
begin
  if tg_op = 'INSERT' then
    if new.kind::text <> 'brochure'
       and (select count(*) from public.listing_media
             where project_id = new.project_id and kind::text <> 'brochure') >= 60 then
      raise exception 'a listing can have at most 60 photos, renders and floor plans';
    end if;
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := now();
    if boss then
      new.review_state := 'approved'; new.reviewed_by := auth.uid(); new.reviewed_at := now();
    else
      new.review_state := 'pending'; new.reviewed_by := null; new.reviewed_at := null;
    end if;
    new.review_note := null;
  else
    if new.project_id is distinct from old.project_id then
      raise exception 'media cannot move to another listing';
    end if;
    if (new.kind::text = 'brochure') <> (old.kind::text = 'brochure') then
      raise exception 'a brochure cannot become an image, or an image a brochure';
    end if;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    if (new.review_state, new.reviewed_by, new.reviewed_at, new.review_note)
       is distinct from (old.review_state, old.reviewed_by, old.reviewed_at, old.review_note) then
      if not boss then raise exception 'only a Super Admin can approve or reject media'; end if;
      new.reviewed_by := auth.uid();
      new.reviewed_at := now();
    end if;
    -- A new file, category, caption or name is new public content, so it needs approving again
    if (new.kind, new.path, new.thumb_path, new.caption, new.file_name)
       is distinct from (old.kind, old.path, old.thumb_path, old.caption, old.file_name) then
      if boss then
        new.review_state := 'approved'; new.reviewed_by := auth.uid(); new.reviewed_at := now();
      else
        new.review_state := 'pending'; new.reviewed_by := null; new.reviewed_at := null;
      end if;
      new.review_note := null;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

-- One order for all images of a listing (photos, renders, floor plans). Order alone needs no approval.
create or replace function public.reorder_listing_photos(project text, ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.can_manage_media() then
    raise exception 'only a Content Manager or Super Admin can reorder media';
  end if;
  update public.listing_media m set position = array_position(ids, m.id) - 1
   where m.project_id = project and m.kind::text <> 'brochure' and m.id = any (ids);
end $$;

-- Approve or reject one or more files. A rejection needs a reason, shown to the Content Manager.
create or replace function public.review_listing_media(ids uuid[], approve boolean, note text default null)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare n integer;
begin
  if not private.has_role('admin') then
    raise exception 'only a Super Admin can approve or reject media';
  end if;
  if not approve and nullif(btrim(coalesce(note, '')), '') is null then
    raise exception 'a reason is needed to reject media';
  end if;
  update public.listing_media
     set review_state = case when approve then 'approved' else 'rejected' end,
         review_note = case when approve then null else left(btrim(note), 300) end
   where id = any (ids);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.review_listing_media(uuid[], boolean, text) from public, anon;
grant execute on function public.review_listing_media(uuid[], boolean, text) to authenticated;

-- Table rights
drop policy listing_media_add on public.listing_media;
create policy listing_media_add on public.listing_media for insert to authenticated
  with check (private.can_manage_media());
drop policy listing_media_edit on public.listing_media;
create policy listing_media_edit on public.listing_media for update to authenticated
  using (private.can_manage_media()) with check (private.can_manage_media());
drop policy listing_media_remove on public.listing_media;
create policy listing_media_remove on public.listing_media for delete to authenticated
  using (private.can_manage_media());
drop policy listing_media_read on public.listing_media;
create policy listing_media_read on public.listing_media for select to authenticated using (
  (review_state = 'approved'
   and exists (select 1 from public.projects p where p.id = listing_media.project_id and p.listing_state = 'published'))
  or private.is_staff());
drop policy listing_media_read_public on public.listing_media;
create policy listing_media_read_public on public.listing_media for select to anon using (
  review_state = 'approved'
  and exists (select 1 from public.projects p where p.id = listing_media.project_id and p.listing_state = 'published'));

-- Storage rights: the same two people write files. Reading the public buckets is unchanged.
drop policy listing_images_upload on storage.objects;
create policy listing_images_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-images' and private.can_manage_media());
drop policy listing_images_replace on storage.objects;
create policy listing_images_replace on storage.objects for update to authenticated
  using (bucket_id = 'listing-images' and private.can_manage_media())
  with check (bucket_id = 'listing-images' and private.can_manage_media());
drop policy listing_images_remove on storage.objects;
create policy listing_images_remove on storage.objects for delete to authenticated
  using (bucket_id = 'listing-images' and private.can_manage_media());
drop policy listing_brochures_upload on storage.objects;
create policy listing_brochures_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-brochures' and private.can_manage_media());
drop policy listing_brochures_replace on storage.objects;
create policy listing_brochures_replace on storage.objects for update to authenticated
  using (bucket_id = 'listing-brochures' and private.can_manage_media())
  with check (bucket_id = 'listing-brochures' and private.can_manage_media());
drop policy listing_brochures_remove on storage.objects;
create policy listing_brochures_remove on storage.objects for delete to authenticated
  using (bucket_id = 'listing-brochures' and private.can_manage_media());

notify pgrst, 'reload schema';
