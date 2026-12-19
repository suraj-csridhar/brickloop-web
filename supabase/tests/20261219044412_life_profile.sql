-- Run in an isolated database after applying the migration.
begin;
create temporary table profile_case (is_sample boolean, life_profile jsonb);
create trigger validate_case before insert or update on profile_case
for each row execute function private.validate_life_profile();
insert into profile_case values
(false, null), (true, '{}'),
(false, '{"unit":"3 BHK","bhk":3,"total":16000000,"until":"2027-01-01","tags":{"space":{"reason":"Separate study","answers":["office"]}}}');
do $$
declare bad jsonb;
begin
  foreach bad in array array[
    '{}'::jsonb,
    '{"unit":"2 BHK","tags":{"space":{"reason":" ","answers":[]}}}',
    '{"unit":"2 BHK","tags":{"space":{"reason":"Study","answers":["metro"]}}}',
    '{"unit":"2 BHK","tags":{"space":{"reason":"Study","answers":[]}},"total":300}',
    '{"unit":"2 BHK","tags":{"space":{"reason":"Study","answers":[]}},"until":"2027-02-29","total":300}'
  ] loop
    begin
      insert into profile_case values(false,bad);
    exception when raise_exception or datetime_field_overflow then continue;
    end;
    raise exception 'Accepted invalid profile %', bad;
  end loop;
end;
$$;
rollback;
