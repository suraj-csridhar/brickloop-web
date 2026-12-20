-- BL-020 tests. Run after the migration, inside a transaction that is rolled back.
-- Needs one published project, as the live database and the listings baseline have.
create temp table bl020_results (t text, ok boolean) on commit drop;
grant all on bl020_results to anon;
do $$
declare pid text := (select id from public.projects where listing_state = 'published' order by id limit 1);
begin
  -- Valid values are kept
  update public.projects set amenities = '["Clubhouse","Swimming pool"]', specifications = '["Flooring: vitrified tiles"]',
    map_lat = 13.035542, map_lng = 77.597022 where id = pid;
  insert into bl020_results values ('valid lists and pin save',
    (select amenities = '["Clubhouse","Swimming pool"]'::jsonb and map_lat = 13.035542 from public.projects where id = pid));
  -- Each bad value is refused
  begin update public.projects set amenities = '[1]' where id = pid; insert into bl020_results values ('number in amenities refused', false);
  exception when check_violation then insert into bl020_results values ('number in amenities refused', true); end;
  begin update public.projects set amenities = '["  "]' where id = pid; insert into bl020_results values ('blank amenity refused', false);
  exception when check_violation then insert into bl020_results values ('blank amenity refused', true); end;
  begin update public.projects set amenities = to_jsonb(array[repeat('a', 121)]) where id = pid; insert into bl020_results values ('121-character amenity refused', false);
  exception when check_violation then insert into bl020_results values ('121-character amenity refused', true); end;
  begin update public.projects set amenities = to_jsonb(array[repeat('a', 120)]) where id = pid; insert into bl020_results values ('120-character amenity kept', true);
  exception when check_violation then insert into bl020_results values ('120-character amenity kept', false); end;
  begin update public.projects set specifications = '{"a":1}' where id = pid; insert into bl020_results values ('object as specifications refused', false);
  exception when check_violation then insert into bl020_results values ('object as specifications refused', true); end;
  begin update public.projects set specifications = (select jsonb_agg('x'::text) from generate_series(1, 61)) where id = pid; insert into bl020_results values ('61 specifications refused', false);
  exception when check_violation then insert into bl020_results values ('61 specifications refused', true); end;
  begin update public.projects set map_lat = 77.59, map_lng = 13.03 where id = pid; insert into bl020_results values ('swapped pin refused', false);
  exception when check_violation then insert into bl020_results values ('swapped pin refused', true); end;
  begin update public.projects set map_lat = 13.03, map_lng = null where id = pid; insert into bl020_results values ('half a pin refused', false);
  exception when check_violation then insert into bl020_results values ('half a pin refused', true); end;
  -- Defaults for listings that never set them
  insert into bl020_results values ('defaults are empty lists',
    (select bool_and(amenities is not null and specifications is not null) from public.projects));
end $$;
-- Visitors read the new fields of published homes only
set local role anon;
insert into bl020_results values ('anon reads the new fields',
  (select count(*) > 0 from (select amenities, specifications, map_lat, map_lng from public.projects) x));
insert into bl020_results values ('anon sees no unpublished home',
  (select count(*) = 0 from public.projects where listing_state <> 'published'));
reset role;
select case when bool_and(ok) then 'ALL PASSED' else 'FAILED: ' || string_agg(t, '; ') filter (where not ok) end as result,
       count(*) as checks from bl020_results;
