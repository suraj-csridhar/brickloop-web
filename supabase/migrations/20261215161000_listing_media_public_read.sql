-- Visitors (anon) cannot call private.has_role, so the public read policy
-- for listing_media must not use it. Split into an anon policy and a
-- signed-in policy.
drop policy if exists listing_media_read on public.listing_media;

create policy listing_media_read_public on public.listing_media
  for select to anon
  using (exists (select 1 from public.projects p
                 where p.id = listing_media.project_id and p.listing_state = 'published'));

create policy listing_media_read on public.listing_media
  for select to authenticated
  using (
    exists (select 1 from public.projects p
            where p.id = listing_media.project_id and p.listing_state = 'published')
    or private.has_role('listings_editor')
    or private.has_role('approver')
    or private.has_role('advisor')
  );
