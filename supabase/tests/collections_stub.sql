-- Test fixture for 20270101130000_homepage_collections.sql. Not a migration: never apply this file to Supabase.
-- Runs after the enquiry chain of tests/brochure-notify-db.sh. Adds the projects columns and rules the migration reads,
-- as live on 1 Jan 2027: is_sample, home_type, the audit trigger, and the read and edit policies (editors edit drafts and
-- listings in review; a Super Admin edits published ones).
alter table public.projects add column if not exists is_sample boolean not null default false,
  add column if not exists home_type text not null default 'apartment';
drop trigger if exists projects_audit on public.projects;
create trigger projects_audit after insert or delete or update on public.projects for each row execute function public.audit_row();
alter table public.projects enable row level security;
drop policy if exists projects_read_public on public.projects;
create policy projects_read_public on public.projects for select using (listing_state = 'published' or private.has_role('listings_editor'));
drop policy if exists projects_edit on public.projects;
create policy projects_edit on public.projects for update
  using ((private.has_role('listings_editor') and listing_state in ('draft', 'in_review')) or private.has_role('approver'))
  with check (private.has_role('listings_editor') or private.has_role('approver'));
revoke all on public.projects from anon, authenticated;
grant select (id, name, listing_state, accepts_enquiries, is_sample, home_type) on public.projects to anon, authenticated;
grant update (name, listing_state, home_type) on public.projects to authenticated;
