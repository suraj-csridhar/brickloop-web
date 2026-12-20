-- BL-019: featured listings and the order they show in. Reuses public.projects; no new table.
-- Only a Super Admin can feature a listing or change its position, like publishing.
-- Featured listings come first on the site, in position order; the rest follow as before.
alter table public.projects
  add column featured boolean not null default false,
  add column featured_order integer,
  add constraint projects_featured_order_range check (featured_order is null or featured_order between 1 and 999);

create function private.check_featured() returns trigger
language plpgsql set search_path='' as $$
begin
  if not new.featured then new.featured_order := null; end if;
  -- A listing that comes down stops being featured, so restoring it later never puts it back at the top unasked.
  if new.listing_state = 'delisted' then
    new.featured := false;
    new.featured_order := null;
  end if;
  if ((tg_op = 'INSERT' and (new.featured or new.featured_order is not null))
      or (tg_op = 'UPDATE' and (new.featured is distinct from old.featured
                                or new.featured_order is distinct from old.featured_order)))
     and auth.uid() is not null and not private.has_role('admin') then
    raise exception 'Only a Super Admin can feature a listing or change its position.';
  end if;
  return new;
end $$;

create trigger projects_featured before insert or update on public.projects
for each row execute function private.check_featured();

notify pgrst, 'reload schema';
