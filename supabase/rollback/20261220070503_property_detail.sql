-- Undo BL-020 property detail fields. The site stops showing amenities, specifications and the map pin by itself.
-- This deletes what staff entered in these fields, so export them first.
alter table public.projects
  drop constraint if exists projects_map_pin,
  drop constraint if exists projects_specifications_list,
  drop constraint if exists projects_amenities_list,
  drop column if exists map_lng,
  drop column if exists map_lat,
  drop column if exists specifications,
  drop column if exists amenities;
notify pgrst, 'reload schema';
