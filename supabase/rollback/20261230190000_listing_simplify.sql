-- Undo the 30 Dec 2026 listing simplification columns and the internal notes table.
-- This deletes what staff entered in The Development, Neighbourhood, Key strengths and Internal notes, so export them first.
-- The site and console stop showing those fields by themselves (they fall back to the older query).
drop table if exists public.project_notes;
drop function if exists private.touch_project_note();
alter table public.projects
  drop constraint if exists projects_strengths_list,
  drop constraint if exists projects_development_shape,
  drop column if exists strengths,
  drop column if exists development;
notify pgrst, 'reload schema';
