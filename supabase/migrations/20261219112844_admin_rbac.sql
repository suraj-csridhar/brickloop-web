-- BL-017 · Secure admin sign-in and roles
-- Reuses the existing roles (app_role), user_roles, pending_roles, audit_log and the role functions.
-- In the console: admin = Super Admin, listings_editor = Content Manager, advisor = Sales.
-- This migration adds what was missing:
--   1. Account deactivation by a Super Admin: the account loses every staff permission at once, its sign-in
--      is blocked and its sessions end. Reactivation restores the roles it already had.
--   2. Enquiry access through assignment now needs the Sales role, so removing Sales (or deactivating) ends it.
--   3. Team invitations expire after 14 days, and inviting again starts a fresh 14 days.
--   4. The last active Super Admin cannot be removed or deactivated.
-- Rollback: supabase/rollback/20261219112844_admin_rbac.sql. Tests: tests/rbac-db.cjs.

-- ===== 1. Deactivated accounts =====
create table public.user_deactivations (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  deactivated_by uuid default auth.uid() references auth.users(id) on delete set null,
  deactivated_at timestamptz not null default now()
);
comment on table public.user_deactivations is 'BL-017: accounts a Super Admin has deactivated. Written only by admin_deactivate_user and admin_reactivate_user.';
alter table public.user_deactivations enable row level security;
revoke all on public.user_deactivations from anon, authenticated;
grant select on public.user_deactivations to authenticated;
create policy deactivations_admin on public.user_deactivations for select to authenticated using (private.has_role('admin'));
create trigger user_deactivations_audit after insert or delete on public.user_deactivations
  for each row execute function public.audit_row();

create function private.is_active(uid uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select uid is not null and not exists (select 1 from public.user_deactivations d where d.user_id = uid);
$$;
revoke execute on function private.is_active(uuid) from public, anon, authenticated;

-- Every role check in the database goes through these two functions, so a deactivated account
-- loses every staff permission in the same moment, even before its current access token runs out.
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

-- ===== 2. Enquiry access through assignment needs the Sales role =====
create function private.advises(assignee uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select coalesce(assignee = auth.uid(), false) and private.has_role('advisor');
$$;
revoke execute on function private.advises(uuid) from public, anon;
grant execute on function private.advises(uuid) to authenticated;

drop policy briefs_read on public.briefs;
create policy briefs_read on public.briefs for select to authenticated using
  ((user_id = (select auth.uid())) or private.advises(assigned_advisor) or private.has_role('admin'));
drop policy eois_read on public.eois;
create policy eois_read on public.eois for select to authenticated using
  ((user_id = (select auth.uid())) or private.advises(assigned_advisor) or private.has_role('admin'));
drop policy events_read on public.enquiry_events;
create policy events_read on public.enquiry_events for select to authenticated using
  (private.has_role('admin')
   or exists (select 1 from public.briefs b where b.id = enquiry_events.brief_id
              and (private.advises(b.assigned_advisor) or (b.user_id = (select auth.uid()) and enquiry_events.visible_to_client)))
   or exists (select 1 from public.eois e where e.id = enquiry_events.eoi_id
              and (private.advises(e.assigned_advisor) or (e.user_id = (select auth.uid()) and enquiry_events.visible_to_client))));

create or replace function private.can_see_user(uid uuid) returns boolean
  language sql stable security definer set search_path = ''
as $$
  select uid = auth.uid()
      or private.has_role('admin')
      or (private.has_role('advisor')
          and (exists (select 1 from public.briefs where user_id = uid and assigned_advisor = auth.uid())
               or exists (select 1 from public.eois where user_id = uid and assigned_advisor = auth.uid())));
$$;

create or replace function public.set_brief_status(brief uuid, new_status public.brief_status, note text default null, tell_client boolean default false)
  returns void language plpgsql security definer set search_path = ''
as $$
begin
  update public.briefs set status = new_status, updated_at = now()
   where id = brief and (private.advises(assigned_advisor) or private.has_role('admin'));
  if not found then raise exception 'not allowed'; end if;
  insert into public.enquiry_events (brief_id, kind, detail, visible_to_client)
  values (brief, 'status', new_status::text || coalesce(': ' || left(note, 1500), ''), tell_client);
end $$;

create or replace function public.set_eoi_status(eoi uuid, new_status public.eoi_status, receipt text default null, note text default null)
  returns void language plpgsql security definer set search_path = ''
as $$
begin
  update public.eois set status = new_status,
         developer_receipt = coalesce(receipt, developer_receipt),
         withdrawn_at = case when new_status in ('withdrawn', 'not_interested') then now() else withdrawn_at end,
         updated_at = now()
   where id = eoi and (private.advises(assigned_advisor) or private.has_role('admin'));
  if not found then raise exception 'not allowed'; end if;
  insert into public.enquiry_events (eoi_id, kind, detail, visible_to_client)
  values (eoi, 'status',
          new_status::text || case when new_status = 'not_interested'
            then ': We have closed this EOI and will not contact you about it again.'
            else coalesce(': ' || left(note, 1500), '') end,
          true);
end $$;

create or replace function public.log_enquiry_event(item uuid, event_kind text, note text, tell_client boolean default false)
  returns void language plpgsql security definer set search_path = ''
as $$
declare is_brief boolean;
begin
  if event_kind not in ('note', 'visit', 'follow_up') then raise exception 'unknown event'; end if;
  select true into is_brief from public.briefs
   where id = item and (private.advises(assigned_advisor) or private.has_role('admin'));
  if found then
    insert into public.enquiry_events (brief_id, kind, detail, visible_to_client)
    values (item, event_kind, left(note, 2000), tell_client);
    return;
  end if;
  perform 1 from public.eois where id = item and (private.advises(assigned_advisor) or private.has_role('admin'));
  if not found then raise exception 'not allowed'; end if;
  insert into public.enquiry_events (eoi_id, kind, detail, visible_to_client)
  values (item, event_kind, left(note, 2000), tell_client);
end $$;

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

-- ===== 3. Roles and invitations (Super Admin only, as before) =====
create or replace function public.grant_role(target uuid, r public.app_role)
  returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.has_role('admin') then raise exception 'only an admin can change roles'; end if;
  if not private.is_active(target) then raise exception 'this account is deactivated, reactivate it first'; end if;
  insert into public.user_roles (user_id, role, granted_by) values (target, r, auth.uid())
  on conflict do nothing;
end $$;

create or replace function public.revoke_role(target uuid, r public.app_role)
  returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.has_role('admin') then raise exception 'only an admin can change roles'; end if;
  if r = 'member' then raise exception 'everyone keeps the member role'; end if;
  if r = 'admin' and target = auth.uid() then raise exception 'you cannot remove your own admin role'; end if;
  if r = 'admin' and (select count(*) from public.user_roles x
                       where x.role = 'admin' and x.user_id <> target and private.is_active(x.user_id)) < 1 then
    raise exception 'Brickloop needs at least one active admin';
  end if;
  delete from public.user_roles where user_id = target and role = r;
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

-- An invitation applies only when the invited person confirms that email address within 14 days.
create or replace function public.apply_pending_roles()
  returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.email_confirmed_at is not null and new.email is not null then
    if private.is_active(new.id) then
      insert into public.user_roles (user_id, role, granted_by)
        select new.id, p.role, p.added_by from public.pending_roles p
         where p.email = lower(new.email) and p.added_at > now() - interval '14 days'
        on conflict do nothing;
    end if;
    delete from public.pending_roles where email = lower(new.email);
  end if;
  return new;
end $$;

-- ===== 4. Deactivate and reactivate =====
create function public.admin_deactivate_user(target uuid, reason text)
  returns void language plpgsql security definer set search_path = ''
as $$
declare why text := btrim(coalesce(reason, ''));
begin
  if not private.has_role('admin') then raise exception 'only an admin can deactivate accounts'; end if;
  if target is null or target = auth.uid() then raise exception 'you cannot deactivate your own account'; end if;
  if char_length(why) not between 1 and 500 then raise exception 'give a reason of up to 500 characters'; end if;
  if not exists (select 1 from auth.users where id = target) then raise exception 'no such account'; end if;
  if not private.is_active(target) then raise exception 'this account is already deactivated'; end if;
  if exists (select 1 from public.user_roles where user_id = target and role = 'admin')
     and (select count(*) from public.user_roles x
           where x.role = 'admin' and x.user_id <> target and private.is_active(x.user_id)) < 1 then
    raise exception 'Brickloop needs at least one active admin';
  end if;
  insert into public.user_deactivations (user_id, reason, deactivated_by) values (target, why, auth.uid());
  -- Block new sign-ins and token refreshes (the same column Supabase's own ban sets), then end every session.
  update auth.users set banned_until = now() + interval '100 years' where id = target;
  update auth.refresh_tokens set revoked = true where user_id = target::text and not revoked;
  delete from auth.sessions where user_id = target;
end $$;

create function public.admin_reactivate_user(target uuid)
  returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.has_role('admin') then raise exception 'only an admin can reactivate accounts'; end if;
  delete from public.user_deactivations where user_id = target;
  if not found then raise exception 'this account is not deactivated'; end if;
  -- Lift only the block set by deactivation, never a shorter ban set elsewhere.
  update auth.users set banned_until = null where id = target and banned_until > now() + interval '50 years';
end $$;

-- ===== 5. What the console reads =====
drop function public.admin_users();
create function public.admin_users()
  returns table (id uuid, email text, full_name text, phone text, created_at timestamptz, last_sign_in_at timestamptz,
                 roles text[], deactivated_at timestamptz, deactivation_reason text)
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.has_role('admin') then raise exception 'only an admin can see this'; end if;
  return query
    select u.id, u.email::text, p.full_name, p.phone, u.created_at, u.last_sign_in_at,
           coalesce((select array_agg(r.role::text order by r.role) from public.user_roles r where r.user_id = u.id), '{}'),
           d.deactivated_at, d.reason
    from auth.users u
    left join public.profiles p on p.id = u.id
    left join public.user_deactivations d on d.user_id = u.id
    order by u.created_at desc
    limit 2000;
end $$;

-- The signed-in person's own roles and whether the account is active, for the console's menus.
create function public.my_access() returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'active', private.is_active(auth.uid()),
    'roles', coalesce((select jsonb_agg(r.role::text order by r.role) from public.user_roles r where r.user_id = auth.uid()), '[]'::jsonb))
  where auth.uid() is not null;
$$;

do $$
declare f text;
begin
  foreach f in array array['public.admin_deactivate_user(uuid, text)', 'public.admin_reactivate_user(uuid)',
                           'public.admin_users()', 'public.my_access()'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
