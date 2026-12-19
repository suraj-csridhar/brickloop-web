-- Undo 20261219183806_property_media.sql. Pair with the previous account.js, boot.js and app.js release.
-- Renders and floor plans are removed from listing_media (a render must never come back as a photo);
-- their files stay in storage. The two extra enum values stay, as Postgres cannot drop them; nothing uses them.
begin;
delete from public.listing_media where kind::text in ('render', 'floor_plan');

drop policy listing_images_upload on storage.objects;
create policy listing_images_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-images' and private.has_role('listings_editor'));
drop policy listing_images_replace on storage.objects;
create policy listing_images_replace on storage.objects for update to authenticated
  using (bucket_id = 'listing-images' and private.has_role('listings_editor'))
  with check (bucket_id = 'listing-images' and private.has_role('listings_editor'));
drop policy listing_images_remove on storage.objects;
create policy listing_images_remove on storage.objects for delete to authenticated
  using (bucket_id = 'listing-images' and private.has_role('listings_editor'));
drop policy listing_brochures_upload on storage.objects;
create policy listing_brochures_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-brochures' and private.has_role('listings_editor'));
drop policy listing_brochures_replace on storage.objects;
create policy listing_brochures_replace on storage.objects for update to authenticated
  using (bucket_id = 'listing-brochures' and private.has_role('listings_editor'))
  with check (bucket_id = 'listing-brochures' and private.has_role('listings_editor'));
drop policy listing_brochures_remove on storage.objects;
create policy listing_brochures_remove on storage.objects for delete to authenticated
  using (bucket_id = 'listing-brochures' and private.has_role('listings_editor'));

drop policy listing_media_add on public.listing_media;
create policy listing_media_add on public.listing_media for insert to authenticated
  with check (private.has_role('listings_editor'));
drop policy listing_media_edit on public.listing_media;
create policy listing_media_edit on public.listing_media for update to authenticated
  using (private.has_role('listings_editor')) with check (private.has_role('listings_editor'));
drop policy listing_media_remove on public.listing_media;
create policy listing_media_remove on public.listing_media for delete to authenticated
  using (private.has_role('listings_editor'));
drop policy listing_media_read on public.listing_media;
create policy listing_media_read on public.listing_media for select to authenticated using (
  exists (select 1 from public.projects p where p.id = listing_media.project_id and p.listing_state = 'published')
  or private.has_role('listings_editor') or private.has_role('approver') or private.has_role('advisor'));
drop policy listing_media_read_public on public.listing_media;
create policy listing_media_read_public on public.listing_media for select to anon using (
  exists (select 1 from public.projects p where p.id = listing_media.project_id and p.listing_state = 'published'));

drop function public.review_listing_media(uuid[], boolean, text);
create or replace function public.reorder_listing_photos(project text, ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_role('listings_editor') then raise exception 'only a listings editor or admin can reorder photos'; end if;
  update public.listing_media m set position = array_position(ids, m.id) - 1, updated_at = now()
   where m.project_id = project and m.kind = 'photo' and m.id = any (ids);
end $$;
create or replace function public.listing_media_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.kind = 'photo'
     and (select count(*) from public.listing_media where project_id = new.project_id and kind = 'photo') >= 40 then
    raise exception 'a listing can have at most 40 photos';
  end if;
  if tg_op = 'INSERT' then new.created_by := coalesce(auth.uid(), new.created_by); end if;
  new.updated_at := now();
  return new;
end $$;
drop function private.can_manage_media();

drop index if exists public.listing_media_pending, public.listing_media_reviewed_by;
alter table public.listing_media drop column review_note, drop column reviewed_at,
  drop column reviewed_by, drop column review_state;
delete from supabase_migrations.schema_migrations where version = '20261219183806';
commit;
notify pgrst, 'reload schema';
