-- Test fixture for Sections 7 to 10. Not a migration: never apply this file to Supabase.
-- private.can_manage_media() as live (20261219183806_property_media.sql), which the editorial_entries rules use.
create or replace function private.can_manage_media() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role in ('listings_editor', 'admin'))
     and private.is_active(auth.uid()); $$;
grant execute on function private.can_manage_media() to anon, authenticated;
