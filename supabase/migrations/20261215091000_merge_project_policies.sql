-- One policy per role and action on projects (Supabase performance advisor). Same rules as before:
-- visitors see published listings; signed-in staff also see drafts; listings editors edit drafts
-- and those in review; approvers and admins edit any listing.
drop policy projects_public on public.projects;
drop policy projects_staff_read on public.projects;
drop policy projects_edit_drafts on public.projects;
drop policy projects_edit_any on public.projects;

create policy projects_read_public on public.projects for select to anon
  using (listing_state = 'published');
create policy projects_read on public.projects for select to authenticated
  using (listing_state = 'published'
         or private.has_role('listings_editor') or private.has_role('approver') or private.has_role('advisor'));
create policy projects_edit on public.projects for update to authenticated
  using ((private.has_role('listings_editor') and listing_state in ('draft', 'in_review'))
         or private.has_role('approver'))
  with check (private.has_role('listings_editor') or private.has_role('approver'));
