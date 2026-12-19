-- Export any saved profiles before removing this column.
drop trigger check_life_profile on public.projects;
drop function private.validate_life_profile();
alter table public.projects drop column life_profile;
notify pgrst, 'reload schema';
