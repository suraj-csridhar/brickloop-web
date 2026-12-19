-- BL-017 · Role merge (Suraj, 19 Dec 2026): "Let Approver be merged to Super Admin, all approvals will go through
-- Super Admin." and "Sales and Content Management will be done by the same team, so let them have the same accesses".
-- 1. Approver is part of Super Admin: the approver role grants nothing and can no longer be given, so every
--    approval check (publish, delist, listing changes, assessments, market figures, client stories, second opinions)
--    passes only for a Super Admin. Nobody holds the approver role today.
-- 2. Sales (advisor) and Content Manager (listings_editor) have the same access: each counts as the other in every
--    role check. Enquiries stay assigned-only: a team member sees the enquiries a Super Admin assigns to them.
-- Every rule reads roles through private.has_role and private.is_staff, so only these functions change.
-- Rollback: supabase/rollback/20261219170000_role_merge.sql. Tests: tests/rbac-db.cjs.

create or replace function private.has_role(r public.app_role) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
     where user_id = auth.uid()
       and (role = 'admin'
            or (role = r and r <> 'approver')
            or (r in ('advisor', 'listings_editor') and role in ('advisor', 'listings_editor'))))
     and private.is_active(auth.uid());
$$;

create or replace function private.is_staff() returns boolean
  language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.user_roles
                  where user_id = auth.uid() and role in ('advisor', 'listings_editor', 'admin'))
     and private.is_active(auth.uid());
$$;

create or replace function public.grant_role(target uuid, r public.app_role)
  returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.has_role('admin') then raise exception 'only an admin can change roles'; end if;
  if r = 'approver' then raise exception 'approvals are part of Super Admin now'; end if;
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
  if r = 'approver' then raise exception 'approvals are part of Super Admin now'; end if;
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

-- Enquiries can be assigned to anyone on the Sales and Content team, or a Super Admin.
create or replace function public.assign_enquiry(item uuid, advisor uuid)
  returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.has_role('admin') then raise exception 'only an admin can assign'; end if;
  if not exists (select 1 from public.user_roles where user_id = advisor and role in ('advisor', 'listings_editor', 'admin'))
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
