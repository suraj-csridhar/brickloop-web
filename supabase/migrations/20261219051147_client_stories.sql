-- Public copy only. Store permission documentation outside the public content.
create table public.client_stories (
  id uuid primary key default gen_random_uuid(),
  byline text not null check (length(btrim(byline)) between 1 and 80),
  quote text not null check (length(btrim(quote)) between 1 and 500),
  dilemma text not null default '' check (length(dilemma)<=400),
  advice text not null default '' check (length(advice)<=400),
  outcome text not null default '' check (length(outcome)<=400),
  permission boolean not null default false,
  state text not null default 'draft' check (state in ('draft','review','published','withdrawn')),
  position integer not null default 1 check(position between 1 and 999),
  edited_by uuid not null default auth.uid(),
  approved_by uuid,
  updated_at timestamptz not null default now(),
  check ((dilemma='' and advice='' and outcome='') or
    (btrim(dilemma)<>'' and btrim(advice)<>'' and btrim(outcome)<>'')),
  check (state <> 'published' or (permission and approved_by is not null and approved_by <> edited_by))
);
alter table public.client_stories enable row level security;
revoke all on public.client_stories from public, anon, authenticated;
grant select(id,byline,quote,dilemma,advice,outcome,position,state) on public.client_stories to anon;
grant select(id,byline,quote,dilemma,advice,outcome,position,state,permission,updated_at)
  on public.client_stories to authenticated;
grant insert(byline,quote,dilemma,advice,outcome,position,state,permission),
      update(byline,quote,dilemma,advice,outcome,position,state,permission)
  on public.client_stories to authenticated;
create policy visible_stories on public.client_stories for select to anon,authenticated
using (state='published' and permission);
create policy manage_stories on public.client_stories for all to authenticated
using (private.has_role('admin') or private.has_role('approver') or private.has_role('listings_editor'))
with check (private.has_role('admin') or private.has_role('approver') or private.has_role('listings_editor'));

create function private.guard_client_story() returns trigger language plpgsql set search_path='' as $$
declare actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Sign in to edit'; end if;
  new.updated_at := clock_timestamp();
  new.approved_by := null;
  if tg_op='INSERT' then
    if new.state <> 'draft' then raise exception 'Save a draft first'; end if;
    new.edited_by := actor;
    return new;
  end if;
  new.id := old.id;
  new.edited_by := old.edited_by;
  if new.state='draft' then
    if old.state='published' then raise exception 'Withdraw before revising'; end if;
    new.edited_by := actor;
  else
    if (new.byline,new.quote,new.dilemma,new.advice,new.outcome,new.position)
       is distinct from (old.byline,old.quote,old.dilemma,old.advice,old.outcome,old.position)
      then raise exception 'Edit the draft before submission'; end if;
    if new.state='withdrawn' then
      new.permission := false;
    elsif not (old.permission and new.permission) then
      raise exception 'Permission required';
    elsif new.state='published' then
      if old.state<>'review' or actor=old.edited_by or not (private.has_role('approver') or private.has_role('admin'))
        then raise exception 'A different approver must publish a submitted story'; end if;
      new.approved_by := actor;
    elsif new.state='review' and old.state<>'draft' then
      raise exception 'Submit a saved draft';
    end if;
  end if;
  return new;
end;
$$;
create trigger client_story_guard before insert or update on public.client_stories
for each row execute function private.guard_client_story();
notify pgrst, 'reload schema';
