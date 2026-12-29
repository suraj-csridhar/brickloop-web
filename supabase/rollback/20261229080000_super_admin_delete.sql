-- Rollback for 20261229080000_super_admin_delete.sql: removes the Super Admin delete and the file list, and puts the
-- three triggers back exactly as they were (no condition). Records already deleted stay deleted. Export the file list
-- first if it still holds files to remove from Storage.
drop function if exists public.admin_delete(text, text);
drop function if exists public.admin_delete_preview(text, text);
drop function if exists private.delete_plan(text, text);
drop function if exists private.listing_files(text);
drop function if exists private.file_in_use(text, text);
drop table if exists public.file_deletions;
drop trigger if exists listing_media_guard on public.listing_media;
create trigger listing_media_guard before insert or update on public.listing_media for each row execute function public.listing_media_guard();
drop trigger if exists client_story_guard on public.client_stories;
create trigger client_story_guard before insert or update on public.client_stories for each row execute function private.guard_client_story();
drop trigger if exists assessment_title_opinion_kept on public.assessment_finding_internal;
create trigger assessment_title_opinion_kept before delete or update on public.assessment_finding_internal for each row execute function public.assessment_title_opinion_kept();
