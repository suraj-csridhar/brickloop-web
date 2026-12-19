-- Evaluate staff membership once per statement. Keep a single read policy per role.
drop policy visible_stories on public.client_stories;
drop policy manage_stories on public.client_stories;
create policy visible_stories on public.client_stories for select to anon using (state='published' and permission);
create policy authenticated_stories on public.client_stories for select to authenticated
using ((state='published' and permission) or (select private.has_role('admin') or private.has_role('approver') or private.has_role('listings_editor')));
create policy create_stories on public.client_stories for insert to authenticated
with check ((select private.has_role('admin') or private.has_role('approver') or private.has_role('listings_editor')));
create policy edit_stories on public.client_stories for update to authenticated
using ((select private.has_role('admin') or private.has_role('approver') or private.has_role('listings_editor')));
