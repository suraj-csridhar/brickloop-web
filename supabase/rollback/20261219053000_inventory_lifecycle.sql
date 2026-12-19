-- Pair with the previous account.js release. Listing data is retained.
drop trigger projects_inventory on public.projects;
drop function private.check_inventory_transition();
CREATE OR REPLACE FUNCTION public.set_listing_state(project text, new_state listing_state, reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new_state in ('published', 'delisted') and not private.has_role('approver') then
    raise exception 'only an approver or admin can publish or delist';
  end if;
  if not private.has_role('listings_editor') then raise exception 'not allowed'; end if;
  update public.projects set listing_state = new_state,
         delist_reason = case when new_state = 'delisted' then left(reason, 500) else delist_reason end
   where id = project;
  if not found then raise exception 'no such project'; end if;
end $function$;
drop function public.transition_listing(text,public.listing_state,timestamptz,text);
notify pgrst, 'reload schema';
