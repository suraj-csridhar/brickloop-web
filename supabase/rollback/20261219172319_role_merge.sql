-- Undo the role merge (supabase/migrations/20261219172319_role_merge.sql): restores the BL-017 versions of the
-- five role functions from 20261219112844_admin_rbac.sql. No data changes either way.

create or replace function private.has_role(r public.app_role) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and (role = r or role = 'admin'))
     and private.is_active(auth.uid());
$$;

create or replace function private.is_staff() returns boolean
  language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.user_roles
                  where user_id = auth.uid() and role in ('advisor', 'listings_editor', 'approver', 'admin'))
     and private.is_active(auth.uid());
$$;

create or replace function public.assign_enquiry(item uuid, advisor uuid)
  returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.has_role('admin') then raise exception 'only an admin can assign'; end if;
  if not exists (select 1 from public.user_roles where user_id = advisor and role in ('advisor', 'admin'))
     or not private.is_active(advisor) then
    raise exception 'that person is not an active advisor';
  end if;
  update public.briefs set assigned_advisor = advisor, updated_at = now() where id = item;
  if found then
    insert into public.enquiry_events (brief_id, kind, detail) values (item, 'assignment', advisor::text);
    return;
  end if;
  update public.eois set assigned_advisor = advisor, updated_at = now() where id = item;
  if not found then raise exception 'no such enquiry'; end if;
  insert into public.enquiry_events (eoi_id, kind, detail) values (item, 'assignment', advisor::text);
end $$;

create or replace function public.grant_role(target uuid, r public.app_role)
  returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.has_role('admin') then raise exception 'only an admin can change roles'; end if;
  if not private.is_active(target) then raise exception 'this account is deactivated, reactivate it first'; end if;
  insert into public.user_roles (user_id, role, granted_by) values (target, r, auth.uid())
  on conflict do nothing;
end $$;

create or replace function public.admin_add_person(person_email text, r public.app_role)
  returns text language plpgsql security definer set search_path = ''
as $$
declare
  em text := lower(btrim(coalesce(person_email, '')));
  uid uuid;
begin
  if not private.has_role('admin') then raise exception 'only an admin can change roles'; end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(em) > 254 then raise exception 'email check failed'; end if;
  if r = 'member' then raise exception 'everyone is a member already'; end if;
  select u.id into uid from auth.users u where lower(u.email) = em and u.email_confirmed_at is not null limit 1;
  if uid is not null then
    if not private.is_active(uid) then raise exception 'this account is deactivated, reactivate it first'; end if;
    insert into public.user_roles (user_id, role, granted_by) values (uid, r, auth.uid()) on conflict do nothing;
    return 'granted';
  end if;
  -- Inviting again starts a fresh 14 days (delete and insert, so the audit log shows both).
  delete from public.pending_roles where email = em and role = r;
  insert into public.pending_roles (email, role, added_by) values (em, r, auth.uid());
  return 'waiting';
end $$;
