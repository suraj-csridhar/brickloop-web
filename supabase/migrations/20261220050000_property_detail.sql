-- BL-020: what a property page shows beyond the listing basics. Reuses public.projects; no new table.
-- Existing projects RLS, the publication guard and the audit trigger cover these columns as they are.
-- Amenities and specifications are lists of short texts as the developer states them.
-- A specification may read "Flooring: vitrified tiles"; the page shows the part before the colon as its label.
-- The map pin is optional. Both numbers or neither, inside Karnataka, so a swapped latitude and longitude is refused.
alter table public.projects
  add column amenities jsonb not null default '[]'::jsonb,
  add column specifications jsonb not null default '[]'::jsonb,
  add column map_lat numeric(8,6),
  add column map_lng numeric(9,6),
  add constraint projects_amenities_list check (
    jsonb_typeof(amenities) = 'array' and jsonb_array_length(amenities) <= 60
    and not jsonb_path_exists(amenities, '$[*] ? (@.type() != "string" || @ like_regex "^\\s*$" || @ like_regex "^.{121}" flag "s")')),
  add constraint projects_specifications_list check (
    jsonb_typeof(specifications) = 'array' and jsonb_array_length(specifications) <= 60
    and not jsonb_path_exists(specifications, '$[*] ? (@.type() != "string" || @ like_regex "^\\s*$" || @ like_regex "^.{241}" flag "s")')),
  add constraint projects_map_pin check (
    (map_lat is null) = (map_lng is null)
    and (map_lat is null or (map_lat between 11.5 and 18.5 and map_lng between 74.0 and 78.6)));

notify pgrst, 'reload schema';
