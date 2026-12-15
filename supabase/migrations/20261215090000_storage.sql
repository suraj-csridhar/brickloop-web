-- Brickloop phase 1 file storage.
-- listing-images: public pictures for published listings. Anyone can view a picture by its
--   link; only listings staff (and admins) can upload, replace or remove. No listing of the
--   bucket's contents from the browser.
-- brief-files: private documents a person attaches to a brief (for example a landowner's
--   survey sketch). Each person writes only inside a folder named after their own account;
--   they and admins can read it. Nobody else can.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('listing-images', 'listing-images', true, 5242880,
   array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('brief-files', 'brief-files', false, 10485760,
   array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy listing_images_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-images' and private.has_role('listings_editor'));
create policy listing_images_replace on storage.objects for update to authenticated
  using (bucket_id = 'listing-images' and private.has_role('listings_editor'))
  with check (bucket_id = 'listing-images' and private.has_role('listings_editor'));
create policy listing_images_remove on storage.objects for delete to authenticated
  using (bucket_id = 'listing-images' and private.has_role('listings_editor'));
-- Staff need to read object rows to replace or remove them; the public never lists them.
create policy listing_images_staff_read on storage.objects for select to authenticated
  using (bucket_id = 'listing-images' and private.has_role('listings_editor'));

create policy brief_files_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'brief-files'
              and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy brief_files_read on storage.objects for select to authenticated
  using (bucket_id = 'brief-files'
         and ((storage.foldername(name))[1] = (select auth.uid())::text or private.has_role('admin')));
create policy brief_files_remove on storage.objects for delete to authenticated
  using (bucket_id = 'brief-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
