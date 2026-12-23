-- The Brickloop Selection (homepage, 23 Dec 2026): the two editorial notes a selected home shows.
-- Reuses public.projects; no new table. Existing projects RLS, the publication guard and the audit trigger cover them.
-- "Why we selected it" and "The compromise" are Brickloop's own words about a home, so only a Super Admin writes
-- or changes them, like featuring. The homepage shows a featured, published home only when both are written.
alter table public.projects
  add column selection_reason text,
  add column selection_compromise text,
  add constraint projects_selection_reason_text check (
    selection_reason is null or (char_length(selection_reason) between 1 and 400 and selection_reason ~ '[^[:space:]]')),
  add constraint projects_selection_compromise_text check (
    selection_compromise is null or (char_length(selection_compromise) between 1 and 400 and selection_compromise ~ '[^[:space:]]'));

create function private.check_selection_notes() returns trigger
language plpgsql set search_path='' as $$
begin
  if ((tg_op = 'INSERT' and (new.selection_reason is not null or new.selection_compromise is not null))
      or (tg_op = 'UPDATE' and (new.selection_reason is distinct from old.selection_reason
                                or new.selection_compromise is distinct from old.selection_compromise)))
     and auth.uid() is not null and not private.has_role('admin') then
    raise exception 'Only a Super Admin can write why a home was selected or its compromise.';
  end if;
  return new;
end $$;

create trigger projects_selection_notes before insert or update on public.projects
for each row execute function private.check_selection_notes();

notify pgrst, 'reload schema';
