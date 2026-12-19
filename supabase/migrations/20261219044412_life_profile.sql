-- Public listing content only. Existing projects RLS, publication guard
-- and audit apply to the whole row, including this optional column.
alter table public.projects add column life_profile jsonb;

create function private.validate_life_profile() returns trigger
language plpgsql set search_path = '' as $$
declare
  p jsonb := new.life_profile;
  k text;
  t jsonb;
  allowed constant jsonb := '{
    "time":["commute","school","errands"],"space":["bedroom","office","living","outdoors"],
    "privacy":["neighbours","quiet","independent"],"greenery":["garden","trail","park"],
    "convenience":["work","schools","metro","essentials"],"financial":["emi","maintenance","price"]
  }';
begin
  if tg_op = 'UPDATE' and old.is_sample and not new.is_sample and p is not null then
    raise exception 'Remove sample reasons before converting this listing';
  end if;
  if p is null or (new.is_sample and p = '{}') then return new; end if;
  if jsonb_typeof(p) <> 'object' or p - array['unit','bhk','total','until','tags'] <> '{}'
    or jsonb_typeof(p->'unit') is distinct from 'string' or length(btrim(p->>'unit')) not between 1 and 100
    or jsonb_typeof(p->'tags') is distinct from 'object' or p->'tags' = '{}'
    or ((p->>'bhk') is not null and (jsonb_typeof(p->'bhk') <> 'number' or (p->>'bhk') !~ '^([1-9]|1[0-9]|20)$'))
  then raise exception 'Invalid Life Profile configuration'; end if;
  if (p->>'total') is not null or (p->>'until') is not null then
    if jsonb_typeof(p->'total') is distinct from 'number' or (p->>'total') !~ '^[1-9][0-9]{0,11}$'
      or jsonb_typeof(p->'until') is distinct from 'string' or (p->>'until') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    then raise exception 'Supply both all-in rupees and quote expiry'; end if;
    perform (p->>'until')::date;
  end if;
  for k,t in select * from jsonb_each(p->'tags') loop
    if not (allowed ? k) or jsonb_typeof(t) <> 'object' or t - array['reason','answers'] <> '{}'
      or jsonb_typeof(t->'reason') is distinct from 'string' or length(btrim(t->>'reason')) not between 1 and 320
      or (t->>'reason') !~ '[^[:space:]]'
      or jsonb_typeof(t->'answers') is distinct from 'array' or not ((allowed->k) @> (t->'answers'))
    then raise exception 'Invalid Life Profile reason or answer for %', k; end if;
  end loop;
  return new;
end;
$$;
create trigger check_life_profile before insert or update of life_profile,is_sample
on public.projects for each row execute function private.validate_life_profile();
notify pgrst, 'reload schema';
