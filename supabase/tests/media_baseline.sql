-- Test fixture for BL-018. Not a migration: never apply this file to Supabase.
-- A small stand-in for Supabase auth and storage, plus listing_media, its trigger, functions and policies
-- and the listing storage policies exactly as they were live in the Brickloop project on 19 Dec 2026
-- (copied with pg_get_functiondef, pg_get_constraintdef and pg_policy). The 15 Dec listing_media and storage
-- migrations are only in the live database, so this is the reviewable copy of what BL-018 changes.

create schema if not exists auth;
create schema if not exists private;
create schema if not exists storage;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
end $$;
grant usage on schema auth, private, public, storage to anon, authenticated;

create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated;

create type public.app_role as enum ('member', 'partner', 'advisor', 'listings_editor', 'approver', 'admin');
create type public.listing_state as enum ('draft', 'in_review', 'published', 'delisted');
create type public.media_kind as enum ('photo', 'brochure');

create table public.user_roles (user_id uuid not null references auth.users(id) on delete cascade, role public.app_role not null,
  primary key (user_id, role));
create table public.user_deactivations (user_id uuid primary key references auth.users(id) on delete cascade);
create table public.audit_log (id bigint generated always as identity primary key, at timestamptz not null default now(), actor uuid,
  action text not null, table_name text not null, row_id text, before jsonb, after jsonb);
create table public.projects (id text primary key, name text, listing_state public.listing_state not null default 'draft');
alter table public.projects enable row level security;
grant select on public.projects to anon, authenticated;
create policy projects_read on public.projects for select using (true);

-- ===== Live definitions, 19 Dec 2026 =====
CREATE OR REPLACE FUNCTION private.is_active(uid uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select uid is not null and not exists (select 1 from public.user_deactivations d where d.user_id = uid);
$function$;
CREATE OR REPLACE FUNCTION private.has_role(r app_role)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.user_roles
     where user_id = auth.uid()
       and (role = 'admin'
            or (role = r and r <> 'approver')
            or (r in ('advisor', 'listings_editor') and role in ('advisor', 'listings_editor'))))
     and private.is_active(auth.uid());
$function$;
CREATE OR REPLACE FUNCTION private.is_staff()
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select exists (select 1 from public.user_roles
                  where user_id = auth.uid() and role in ('advisor', 'listings_editor', 'admin'))
     and private.is_active(auth.uid());
$function$;
CREATE OR REPLACE FUNCTION public.audit_row()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare
  b jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  a jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' and b is not distinct from a then
    return new;
  end if;
  insert into public.audit_log (actor, action, table_name, row_id, before, after)
  values (auth.uid(), lower(tg_op), tg_table_name,
          coalesce(a ->> 'id', b ->> 'id', a ->> 'user_id', b ->> 'user_id'), b, a);
  return coalesce(new, old);
end $function$;

create table public.listing_media (
  id uuid primary key default gen_random_uuid(),
  project_id text not null references public.projects(id) on update cascade on delete cascade,
  kind public.media_kind not null,
  path text not null,
  thumb_path text,
  caption text constraint listing_media_caption_check check (char_length(caption) <= 160),
  file_name text constraint listing_media_file_name_check check (char_length(file_name) <= 200),
  bytes integer constraint listing_media_bytes_check check (bytes > 0),
  width integer constraint listing_media_width_check check (width > 0),
  height integer constraint listing_media_height_check check (height > 0),
  position integer not null default 0,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint listing_media_brochure_is_pdf check (((kind <> 'brochure'::media_kind) OR ((path ~* '\.pdf$'::text) AND (thumb_path IS NULL)))),
  constraint listing_media_path_in_folder check (((path ~~ (project_id || '/%'::text)) AND (path !~ '\.\.'::text) AND ((thumb_path IS NULL) OR ((thumb_path ~~ (project_id || '/%'::text)) AND (thumb_path !~ '\.\.'::text)))))
);
create unique index listing_media_one_brochure on public.listing_media (project_id) where (kind = 'brochure'::media_kind);
create index listing_media_by_project on public.listing_media (project_id, kind, position);
alter table public.listing_media enable row level security;
grant select, insert, update, delete on public.listing_media to anon, authenticated;

CREATE OR REPLACE FUNCTION public.listing_media_guard()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if tg_op = 'INSERT' and new.kind = 'photo'
     and (select count(*) from public.listing_media where project_id = new.project_id and kind = 'photo') >= 40 then
    raise exception 'a listing can have at most 40 photos';
  end if;
  if tg_op = 'INSERT' then new.created_by := coalesce(auth.uid(), new.created_by); end if;
  new.updated_at := now();
  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.reorder_listing_photos(project text, ids uuid[])
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if not private.has_role('listings_editor') then raise exception 'only a listings editor or admin can reorder photos'; end if;
  update public.listing_media m set position = array_position(ids, m.id) - 1, updated_at = now()
   where m.project_id = project and m.kind = 'photo' and m.id = any (ids);
end $function$;
grant execute on function public.reorder_listing_photos(text, uuid[]) to authenticated;
CREATE TRIGGER listing_media_audit AFTER INSERT OR DELETE OR UPDATE ON public.listing_media FOR EACH ROW EXECUTE FUNCTION audit_row();
CREATE TRIGGER listing_media_guard BEFORE INSERT OR UPDATE ON public.listing_media FOR EACH ROW EXECUTE FUNCTION listing_media_guard();

create policy listing_media_add on public.listing_media for insert to authenticated with check (private.has_role('listings_editor'::app_role));
create policy listing_media_edit on public.listing_media for update to authenticated using (private.has_role('listings_editor'::app_role)) with check (private.has_role('listings_editor'::app_role));
create policy listing_media_remove on public.listing_media for delete to authenticated using (private.has_role('listings_editor'::app_role));
create policy listing_media_read on public.listing_media for select to authenticated using ((EXISTS ( SELECT 1
   FROM projects p
  WHERE ((p.id = listing_media.project_id) AND (p.listing_state = 'published'::listing_state)))) OR private.has_role('listings_editor'::app_role) OR private.has_role('approver'::app_role) OR private.has_role('advisor'::app_role));
create policy listing_media_read_public on public.listing_media for select to anon using (EXISTS ( SELECT 1
   FROM projects p
  WHERE ((p.id = listing_media.project_id) AND (p.listing_state = 'published'::listing_state))));

-- Storage stand-in: only what the listing policies touch.
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text not null, name text not null);
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to anon, authenticated;
create policy listing_images_upload on storage.objects for insert to authenticated with check ((bucket_id = 'listing-images'::text) AND private.has_role('listings_editor'::app_role));
create policy listing_images_replace on storage.objects for update to authenticated using ((bucket_id = 'listing-images'::text) AND private.has_role('listings_editor'::app_role)) with check ((bucket_id = 'listing-images'::text) AND private.has_role('listings_editor'::app_role));
create policy listing_images_remove on storage.objects for delete to authenticated using ((bucket_id = 'listing-images'::text) AND private.has_role('listings_editor'::app_role));
create policy listing_images_staff_read on storage.objects for select to authenticated using ((bucket_id = 'listing-images'::text) AND private.has_role('listings_editor'::app_role));
create policy listing_brochures_upload on storage.objects for insert to authenticated with check ((bucket_id = 'listing-brochures'::text) AND private.has_role('listings_editor'::app_role));
create policy listing_brochures_replace on storage.objects for update to authenticated using ((bucket_id = 'listing-brochures'::text) AND private.has_role('listings_editor'::app_role)) with check ((bucket_id = 'listing-brochures'::text) AND private.has_role('listings_editor'::app_role));
create policy listing_brochures_remove on storage.objects for delete to authenticated using ((bucket_id = 'listing-brochures'::text) AND private.has_role('listings_editor'::app_role));
create policy listing_brochures_staff_read on storage.objects for select to authenticated using ((bucket_id = 'listing-brochures'::text) AND private.has_role('listings_editor'::app_role));
