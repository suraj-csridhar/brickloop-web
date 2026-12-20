-- Undo BL-019 featured listings. The site falls back to its earlier order by itself.
drop trigger if exists projects_featured on public.projects;
drop function if exists private.check_featured();
alter table public.projects
  drop constraint if exists projects_featured_order_range,
  drop column if exists featured_order,
  drop column if exists featured;
notify pgrst, 'reload schema';
