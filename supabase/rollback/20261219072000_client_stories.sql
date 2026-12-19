-- Export authorised content first if it needs to be retained.
drop table public.client_stories;
drop function private.guard_client_story();
notify pgrst, 'reload schema';
