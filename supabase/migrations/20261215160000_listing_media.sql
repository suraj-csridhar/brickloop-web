-- Photos and one brochure per listing.
-- Listings editors and admins manage them directly; every change is kept in the audit log.
-- The public sees a listing's photos and brochure only while the listing is published.

create type public.media_kind as enum ('photo', 'brochure');

create table public.listing_media (
  id          uuid primary key default gen_random_uuid(),
  project_id  text not null references public.projects (id) on update cascade on delete cascade,
  kind        public.media_kind not null,
  path        text not null,             -- object path in listing-images (photos) or listing-brochures (brochure)
  thumb_path  text,                      -- small copy of a photo, for cards and the strip of thumbnails
  caption     text check (char_length(caption) <= 160),
  file_name   text check (char_length(file_name) <= 200),
  bytes       integer check (bytes > 0),
  width       integer check (width > 0),
  height      integer check (height > 0),
  position    integer not null default 0,  -- photos only; the first photo is the cover
  created_by  uuid default auth.uid() references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- Files live in a folder named after the listing, so one listing can never point at another's files.
  constraint listing_media_path_in_folder check (
    path like project_id || '/%' and path !~ '\.\.' and (thumb_path is null or (thumb_path like project_id || '/%' and thumb_path !~ '\.\.'))),
  constraint listing_media_brochure_is_pdf check (kind <> 'brochure' or (path ~* '\.pdf$' and thumb_path is null))
);

create unique index listing_media_one_brochure on public.listing_media (project_id) where kind = 'brochure';
create index listing_media_by_project on public.listing_media (project_id, kind, position);

alter table public.listing_media enable row level security;

create policy listing_media_read on public.listing_media for select to anon, authenticated
  using (
    exists (select 1 from public.projects p where p.id = project_id and p.listing_state = 'published')
    or private.has_role('listings_editor') or private.has_role('approver') or private.has_role('advisor'));

create policy listing_media_add on public.listing_media for insert to authenticated
  with check (private.has_role('listings_editor'));
create policy listing_media_edit on public.listing_media for update to authenticated
  using (private.has_role('listings_editor')) with check (private.has_role('listings_editor'));
create policy listing_media_remove on public.listing_media for delete to authenticated
  using (private.has_role('listings_editor'));

grant select on public.listing_media to anon, authenticated;
grant insert, update, delete on public.listing_media to authenticated;

-- At most 40 photos a listing; stamp who changed it and when.
create or replace function public.listing_media_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.kind = 'photo'
     and (select count(*) from public.listing_media where project_id = new.project_id and kind = 'photo') >= 40 then
    raise exception 'a listing can have at most 40 photos';
  end if;
  if tg_op = 'INSERT' then new.created_by := coalesce(auth.uid(), new.created_by); end if;
  new.updated_at := now();
  return new;
end $$;

create trigger listing_media_guard before insert or update on public.listing_media
  for each row execute function public.listing_media_guard();
create trigger listing_media_audit after insert or update or delete on public.listing_media
  for each row execute function public.audit_row();

-- Put a listing's photos in a new order in one step. The first id becomes the cover.
create or replace function public.reorder_listing_photos(project text, ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_role('listings_editor') then raise exception 'only a listings editor or admin can reorder photos'; end if;
  update public.listing_media m set position = array_position(ids, m.id) - 1, updated_at = now()
   where m.project_id = project and m.kind = 'photo' and m.id = any (ids);
end $$;

revoke execute on function public.reorder_listing_photos(text, uuid[]) from public, anon;
grant execute on function public.reorder_listing_photos(text, uuid[]) to authenticated;
revoke execute on function public.listing_media_guard() from public, anon, authenticated;

-- Brochures: PDFs up to 20 MB, open to download while the listing is public.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-brochures', 'listing-brochures', true, 20971520, array['application/pdf'])
on conflict (id) do nothing;

create policy listing_brochures_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-brochures' and private.has_role('listings_editor'));
create policy listing_brochures_replace on storage.objects for update to authenticated
  using (bucket_id = 'listing-brochures' and private.has_role('listings_editor'))
  with check (bucket_id = 'listing-brochures' and private.has_role('listings_editor'));
create policy listing_brochures_remove on storage.objects for delete to authenticated
  using (bucket_id = 'listing-brochures' and private.has_role('listings_editor'));
create policy listing_brochures_staff_read on storage.objects for select to authenticated
  using (bucket_id = 'listing-brochures' and private.has_role('listings_editor'));
