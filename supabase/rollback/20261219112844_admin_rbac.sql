-- Undo BL-017 (supabase/migrations/20261219112844_admin_rbac.sql). Pair with the previous account.js release.
-- Restores the role functions and enquiry rules exactly as they were live on 19 Dec 2026.
-- Accounts deactivated under BL-017 stay blocked from signing in (auth.users.banned_until is left as is), so
-- rolling back never lets a removed person back in. To let one back in, clear their ban in
-- Supabase Dashboard > Authentication > Users after the rollback.
drop function public.my_access();
drop function public.admin_deactivate_user(uuid, text);
drop function public.admin_reactivate_user(uuid);
drop function public.admin_users();
drop policy briefs_read on public.briefs;
drop policy eois_read on public.eois;
drop policy events_read on public.enquiry_events;

CREATE OR REPLACE FUNCTION private.has_role(r app_role)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and (role = r or role = 'admin'));
$function$;

CREATE OR REPLACE FUNCTION private.is_staff()
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role in ('advisor', 'listings_editor', 'approver', 'admin'));
$function$;

CREATE OR REPLACE FUNCTION private.can_see_user(uid uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select uid = auth.uid()
      or private.has_role('admin')
      or exists (select 1 from public.briefs where user_id = uid and assigned_advisor = auth.uid())
      or exists (select 1 from public.eois where user_id = uid and assigned_advisor = auth.uid());
$function$;

CREATE OR REPLACE FUNCTION public.apply_pending_roles()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if new.email_confirmed_at is not null and new.email is not null then
    insert into public.user_roles (user_id, role, granted_by)
      select new.id, p.role, p.added_by from public.pending_roles p where p.email = lower(new.email)
      on conflict do nothing;
    delete from public.pending_roles where email = lower(new.email);
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.grant_role(target uuid, r app_role)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if not private.has_role('admin') then raise exception 'only an admin can change roles'; end if;
  insert into public.user_roles (user_id, role, granted_by) values (target, r, auth.uid())
  on conflict do nothing;
end $function$;

CREATE OR REPLACE FUNCTION public.revoke_role(target uuid, r app_role)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if not private.has_role('admin') then raise exception 'only an admin can change roles'; end if;
  if r = 'member' then raise exception 'everyone keeps the member role'; end if;
  if r = 'admin' and target = auth.uid() then raise exception 'you cannot remove your own admin role'; end if;
  if r = 'admin' and (select count(*) from public.user_roles where role = 'admin') <= 1 then
    raise exception 'Brickloop needs at least one admin';
  end if;
  delete from public.user_roles where user_id = target and role = r;
end $function$;

CREATE OR REPLACE FUNCTION public.admin_add_person(person_email text, r app_role)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare
  em text := lower(btrim(coalesce(person_email, '')));
  uid uuid;
begin
  if not private.has_role('admin') then raise exception 'only an admin can change roles'; end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(em) > 254 then raise exception 'email check failed'; end if;
  if r = 'member' then raise exception 'everyone is a member already'; end if;
  select u.id into uid from auth.users u where lower(u.email) = em and u.email_confirmed_at is not null limit 1;
  if uid is not null then
    insert into public.user_roles (user_id, role, granted_by) values (uid, r, auth.uid()) on conflict do nothing;
    return 'granted';
  end if;
  insert into public.pending_roles (email, role) values (em, r) on conflict do nothing;
  return 'waiting';
end $function$;

CREATE OR REPLACE FUNCTION public.admin_users()
 RETURNS TABLE(id uuid, email text, full_name text, phone text, created_at timestamp with time zone, last_sign_in_at timestamp with time zone, roles text[])
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if not private.has_role('admin') then raise exception 'only an admin can see this'; end if;
  return query
    select u.id, u.email::text, p.full_name, p.phone, u.created_at, u.last_sign_in_at,
           coalesce((select array_agg(r.role::text order by r.role) from public.user_roles r where r.user_id = u.id), '{}')
    from auth.users u left join public.profiles p on p.id = u.id
    order by u.created_at desc
    limit 2000;
end $function$;

CREATE OR REPLACE FUNCTION public.assign_enquiry(item uuid, advisor uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if not private.has_role('admin') then raise exception 'only an admin can assign'; end if;
  if not exists (select 1 from public.user_roles where user_id = advisor and role in ('advisor', 'admin')) then
    raise exception 'that person is not an advisor';
  end if;
  update public.briefs set assigned_advisor = advisor, updated_at = now() where id = item;
  if found then
    insert into public.enquiry_events (brief_id, kind, detail) values (item, 'assignment', advisor::text);
    return;
  end if;
  update public.eois set assigned_advisor = advisor, updated_at = now() where id = item;
  if not found then raise exception 'no such enquiry'; end if;
  insert into public.enquiry_events (eoi_id, kind, detail) values (item, 'assignment', advisor::text);
end $function$;

CREATE OR REPLACE FUNCTION public.log_enquiry_event(item uuid, event_kind text, note text, tell_client boolean DEFAULT false)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare is_brief boolean;
begin
  if event_kind not in ('note', 'visit', 'follow_up') then raise exception 'unknown event'; end if;
  select true into is_brief from public.briefs
   where id = item and (assigned_advisor = auth.uid() or private.has_role('admin'));
  if found then
    insert into public.enquiry_events (brief_id, kind, detail, visible_to_client)
    values (item, event_kind, left(note, 2000), tell_client);
    return;
  end if;
  perform 1 from public.eois where id = item and (assigned_advisor = auth.uid() or private.has_role('admin'));
  if not found then raise exception 'not allowed'; end if;
  insert into public.enquiry_events (eoi_id, kind, detail, visible_to_client)
  values (item, event_kind, left(note, 2000), tell_client);
end $function$;

CREATE OR REPLACE FUNCTION public.set_brief_status(brief uuid, new_status brief_status, note text DEFAULT NULL::text, tell_client boolean DEFAULT false)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  update public.briefs set status = new_status, updated_at = now()
   where id = brief and (assigned_advisor = auth.uid() or private.has_role('admin'));
  if not found then raise exception 'not allowed'; end if;
  insert into public.enquiry_events (brief_id, kind, detail, visible_to_client)
  values (brief, 'status', new_status::text || coalesce(': ' || left(note, 1500), ''), tell_client);
end $function$;

CREATE OR REPLACE FUNCTION public.set_eoi_status(eoi uuid, new_status eoi_status, receipt text DEFAULT NULL::text, note text DEFAULT NULL::text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  update public.eois set status = new_status,
         developer_receipt = coalesce(receipt, developer_receipt),
         withdrawn_at = case when new_status in ('withdrawn', 'not_interested') then now() else withdrawn_at end,
         updated_at = now()
   where id = eoi and (assigned_advisor = auth.uid() or private.has_role('admin'));
  if not found then raise exception 'not allowed'; end if;
  insert into public.enquiry_events (eoi_id, kind, detail, visible_to_client)
  values (eoi, 'status',
          new_status::text || case when new_status = 'not_interested'
            then ': We have closed this EOI and will not contact you about it again.'
            else coalesce(': ' || left(note, 1500), '') end,
          true);
end $function$;

revoke execute on function public.admin_users() from public, anon;
grant execute on function public.admin_users() to authenticated;

create policy briefs_read on public.briefs for select to authenticated using
  ((user_id = (select auth.uid())) or (assigned_advisor = (select auth.uid())) or private.has_role('admin'));
create policy eois_read on public.eois for select to authenticated using
  ((user_id = (select auth.uid())) or (assigned_advisor = (select auth.uid())) or private.has_role('admin'));
create policy events_read on public.enquiry_events for select to authenticated using
  (private.has_role('admin')
   or exists (select 1 from public.briefs b where b.id = enquiry_events.brief_id
              and (b.assigned_advisor = (select auth.uid()) or (b.user_id = (select auth.uid()) and enquiry_events.visible_to_client)))
   or exists (select 1 from public.eois e where e.id = enquiry_events.eoi_id
              and (e.assigned_advisor = (select auth.uid()) or (e.user_id = (select auth.uid()) and enquiry_events.visible_to_client))));

drop function private.advises(uuid);
drop table public.user_deactivations;
drop function private.is_active(uuid);
