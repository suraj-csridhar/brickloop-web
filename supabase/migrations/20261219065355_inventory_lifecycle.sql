-- Keep the existing projects_guard trigger for attribution, EOI and delisting.
-- Also enforce the workflow on direct table writes and approved change requests.
create function private.check_inventory_transition() returns trigger
language plpgsql set search_path='' as $$
begin
  if tg_op='INSERT' then
    if new.listing_state <> 'draft' then raise exception 'Save a draft first.'; end if;
  elsif old.listing_state <> new.listing_state then
    if not (
      (old.listing_state='draft' and new.listing_state='in_review') or
      (old.listing_state='in_review' and new.listing_state in ('draft','published')) or
      (old.listing_state='published' and new.listing_state='delisted') or
      (old.listing_state='delisted' and new.listing_state='draft')
    ) then raise exception 'Invalid listing transition. Refresh and review the listing first.'; end if;
    if new.listing_state='delisted' and nullif(btrim(new.delist_reason),'') is null then
      raise exception 'A reason is needed to delist.';
    end if;
  end if;
  if new.listing_state='delisted' then
    new.accepts_enquiries := false;
    new.eoi_open := false;
  end if;
  if new.listing_state in ('in_review','published') and not new.is_sample and
    (new.checked_on is null or new.checked_on > (now() at time zone 'Asia/Kolkata')::date
     or not exists(select 1 from jsonb_array_elements(new.sources) s
       where jsonb_typeof(s)='string' and nullif(btrim(s #>> '{}'),'') is not null)) then
    raise exception 'Add a source and a checked-on date no later than today.';
  end if;
  new.updated_at := clock_timestamp();
  return new;
end $$;
create trigger projects_inventory before insert or update on public.projects
for each row execute function private.check_inventory_transition();

-- Run as the signed-in staff member so existing projects RLS still applies.
create function public.transition_listing(project text, new_state public.listing_state, expected_at timestamptz, reason text default null)
returns void language plpgsql security invoker set search_path='' as $$
begin
  if not (private.has_role('listings_editor') or private.has_role('approver')) then
    raise exception 'Staff access required.';
  end if;
  if new_state in ('published','delisted') and not private.has_role('approver') then
    raise exception 'Only an approver or admin can publish or delist.';
  end if;
  update public.projects set listing_state=new_state,
    delist_reason=case when new_state='delisted' then left(btrim(reason),500) else delist_reason end
    where id=project and updated_at=expected_at and listing_state<>new_state;
  if not found then raise exception 'Listing changed or unavailable. Refresh before continuing.'; end if;
end $$;
revoke all on function public.transition_listing(text,public.listing_state,timestamptz,text) from public,anon;
grant execute on function public.transition_listing(text,public.listing_state,timestamptz,text) to authenticated;

create or replace function public.set_listing_state(project text,new_state public.listing_state,reason text default null)
returns void language plpgsql security invoker set search_path='' as $$
begin
  perform public.transition_listing(project,new_state,
    (select updated_at from public.projects where id=project),reason);
end $$;
notify pgrst, 'reload schema';
