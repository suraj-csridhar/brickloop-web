-- Undo the Selection notes. The homepage then shows no selected homes and offers "Tell us what you need".
-- This deletes the notes Super Admins wrote, so export them first.
drop trigger if exists projects_selection_notes on public.projects;
drop function if exists private.check_selection_notes();
alter table public.projects
  drop constraint if exists projects_selection_compromise_text,
  drop constraint if exists projects_selection_reason_text,
  drop column if exists selection_compromise,
  drop column if exists selection_reason;
notify pgrst, 'reload schema';
