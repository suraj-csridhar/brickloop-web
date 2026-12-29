-- 29 Dec 2026: a permanent Delete for Super Admins on each Team console tab (Suraj's ask the same day: "an option to Delete
-- as well on each tabs in Admin Console. Only Super Admins can see the option, once they delete its removed for good -
-- including Brochures, Images etc to free up DB space").
--
-- What it adds
-- 1. public.admin_delete_preview(kind, target): what a delete would remove, for the console's confirmation. Super Admin only.
-- 2. public.admin_delete(kind, target): removes the record and everything that belongs only to it, in one transaction.
--    Super Admin only, checked here in the database, so the button being hidden is not the only protection.
--    Kinds: enquiry, eoi, opinion, listing, assessment, corridor, testimonial, crm, person, builder.
-- 3. public.file_deletions: the photos, floor plans and brochures a delete freed. Supabase does not let the database remove
--    stored files itself (Storage keeps the file bytes outside Postgres), so the console removes them through Storage right
--    after the delete and then clears them from this list. Anything left here is retried the next time a Super Admin
--    deletes or opens the Overview. A file another record still uses is never listed.
-- 4. The three checks that would stop a delete half way (media, testimonial and title-opinion rules) are skipped only
--    while admin_delete runs (the transaction-local setting bl.admin_delete). Their rules are unchanged otherwise.
--
-- What a delete leaves alone
-- - Leads already sent to the Brickloop CRM (crm.brickloop.co.in) stay in the CRM. Only the website's copy goes.
-- - The audit log keeps its history, plus one line saying who deleted what and when (no client details).
-- - A listing with enquiries, EOIs or second opinions, a corridor whose figures an assessment uses, a builder that listings
--   use, a Super Admin's account and your own account cannot be deleted. The preview says what to delete first.
-- Rollback: supabase/rollback/20261229080000_super_admin_delete.sql.

create table if not exists public.file_deletions (
  id bigint generated always as identity primary key,
  bucket text not null check (bucket in ('listing-images', 'listing-brochures', 'brief-files')),
  path text not null check (char_length(path) between 1 and 1024),
  reason text,
  queued_by uuid default auth.uid(),
  queued_at timestamptz not null default now(),
  unique (bucket, path));
alter table public.file_deletions enable row level security;
revoke all on public.file_deletions from public, anon, authenticated;
grant select, delete on public.file_deletions to authenticated;
drop policy if exists file_deletions_read on public.file_deletions;
create policy file_deletions_read on public.file_deletions for select to authenticated using (private.has_role('admin'));
drop policy if exists file_deletions_clear on public.file_deletions;
create policy file_deletions_clear on public.file_deletions for delete to authenticated using (private.has_role('admin'));

-- Is a stored file still used by a record? Used after the delete, so the record being removed no longer counts.
create or replace function private.file_in_use(b text, p text)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $$
  select exists (select 1 from public.listing_media m
                  where (m.path = p and b = case when m.kind::text = 'brochure' then 'listing-brochures' else 'listing-images' end)
                     or (m.thumb_path = p and b = 'listing-images'))
      or exists (select 1 from public.client_stories s where s.photo_path = p and b = 'listing-images');
$$;
revoke all on function private.file_in_use(text, text) from public, anon, authenticated;

-- Stored files under a listing's own folder (photos and brochures are saved as <listing id>/<file>), including any left
-- behind by an upload that failed half way.
create or replace function private.listing_files(pid text)
 returns jsonb
 language sql
 stable security definer
 set search_path to ''
as $$
  select coalesce(jsonb_agg(distinct jsonb_build_object('bucket', f.bucket, 'path', f.path)), '[]'::jsonb) from (
    select case when m.kind::text = 'brochure' then 'listing-brochures' else 'listing-images' end as bucket, m.path
      from public.listing_media m where m.project_id = pid
    union select 'listing-images', m.thumb_path from public.listing_media m where m.project_id = pid and m.thumb_path is not null
    union select o.bucket_id, o.name from storage.objects o
     where o.bucket_id in ('listing-images', 'listing-brochures') and pid <> 'testimonials'
       and o.name like replace(replace(replace(pid, '\', '\\'), '%', '\%'), '_', '\_') || '/%'
  ) f where f.path is not null;
$$;
revoke all on function private.listing_files(text) from public, anon, authenticated;

-- What a delete removes. Raises 'not found' for a record that does not exist (or was already deleted).
create or replace function private.delete_plan(kind text, target text)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  rid uuid;
  label text;
  counts jsonb := '{}'::jsonb;
  blockers jsonb := '[]'::jsonb;
  flags jsonb := '{}'::jsonb;
  files jsonb := '[]'::jsonb;
  crm jsonb := null;
  src uuid[];
  n int;
  refs text;
begin
  if target is null or char_length(target) = 0 or char_length(target) > 200 then raise exception 'not found'; end if;
  if kind in ('enquiry', 'eoi', 'opinion', 'assessment', 'testimonial', 'person', 'builder') then
    if target !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'not found'; end if;
    rid := target::uuid;
  elsif kind = 'crm' and target !~ '^[0-9]{1,18}$' then
    raise exception 'not found';
  end if;

  if kind = 'enquiry' then
    select b.ref into label from public.briefs b where b.id = rid;
    if not found then raise exception 'not found'; end if;
    src := array[rid];
    counts := jsonb_build_object(
      'timeline', (select count(*) from public.enquiry_events e where e.brief_id = rid),
      'opinions', (select count(*) from public.second_opinions o where o.brief_id = rid));
  elsif kind = 'eoi' then
    select e.ref into label from public.eois e where e.id = rid;
    if not found then raise exception 'not found'; end if;
    src := array[rid];
    counts := jsonb_build_object('timeline', (select count(*) from public.enquiry_events e where e.eoi_id = rid));
  elsif kind = 'opinion' then
    select coalesce(b.ref, 'Second opinion') into label
      from public.second_opinions o left join public.briefs b on b.id = o.brief_id where o.id = rid;
    if not found then raise exception 'not found'; end if;
    counts := jsonb_build_object('homes', (select count(*) from public.second_opinion_homes h where h.opinion_id = rid));
    flags := jsonb_build_object('shared', exists (select 1 from public.second_opinions o where o.id = rid and o.state = 'shared'));
  elsif kind = 'listing' then
    select p.name into label from public.projects p where p.id = target;
    if not found then raise exception 'not found'; end if;
    select jsonb_build_object('published', p.listing_state = 'published', 'featured', p.featured, 'sample', p.is_sample)
      into flags from public.projects p where p.id = target;
    files := private.listing_files(target);
    counts := jsonb_build_object(
      'photos', (select count(*) from public.listing_media m where m.project_id = target and m.kind::text <> 'brochure'),
      'brochures', (select count(*) from public.listing_media m where m.project_id = target and m.kind::text = 'brochure'),
      'assessments', (select count(*) from public.assessments a where a.project_id = target),
      'changes', (select count(*) from public.project_changes c where c.project_id = target),
      'saved', (select count(*) from public.shortlist_items s where s.project_id = target),
      'testimonials', (select count(*) from public.client_stories s where s.project_id = target));
    select count(*), string_agg(r, ', ') into n, refs from (
      select b.ref as r from public.briefs b where b.project_id = target
      union all select e.ref from public.eois e where e.project_id = target order by 1 limit 50) x;
    if n > 0 then blockers := blockers || jsonb_build_object('what', 'enquiries', 'n',
      (select count(*) from public.briefs b where b.project_id = target) + (select count(*) from public.eois e where e.project_id = target), 'refs', refs); end if;
    n := (select count(distinct h.opinion_id) from public.second_opinion_homes h where h.project_id = target);
    if n > 0 then blockers := blockers || jsonb_build_object('what', 'opinions', 'n', n); end if;
  elsif kind = 'assessment' then
    select coalesce(p.name, a.project_id) || ', ' || a.phase into label
      from public.assessments a left join public.projects p on p.id = a.project_id where a.id = rid;
    if not found then raise exception 'not found'; end if;
    counts := jsonb_build_object('versions', (select count(*) from public.assessment_versions v where v.assessment_id = rid));
    flags := jsonb_build_object(
      'public', exists (select 1 from public.assessment_versions v where v.assessment_id = rid and v.state = 'approved'),
      'qa', (select a.is_qa from public.assessments a where a.id = rid),
      'opinions', (select count(*) from public.second_opinion_homes h where h.assessment_id = rid));
  elsif kind = 'corridor' then
    select a.name into label from public.market_areas a where a.id = target;
    if not found then raise exception 'not found'; end if;
    counts := jsonb_build_object(
      'figures', (select count(*) from public.market_snapshots s where s.market_area_id = target),
      'projects', (select count(*) from public.project_markets m where m.market_area_id = target),
      'infra', (select count(*) from public.infra_areas i where i.market_area_id = target));
    flags := jsonb_build_object('qa', (select a.is_qa from public.market_areas a where a.id = target));
    n := (select count(*) from public.assessment_findings f join public.market_snapshots s on s.id = f.snapshot_id where s.market_area_id = target);
    if n > 0 then blockers := blockers || jsonb_build_object('what', 'findings', 'n', n); end if;
  elsif kind = 'testimonial' then
    select s.byline into label from public.client_stories s where s.id = rid;
    if not found then raise exception 'not found'; end if;
    select coalesce(jsonb_agg(jsonb_build_object('bucket', 'listing-images', 'path', s.photo_path)), '[]'::jsonb) into files
      from public.client_stories s where s.id = rid and s.photo_path is not null;
    flags := jsonb_build_object('published', exists (select 1 from public.client_stories s where s.id = rid and s.state = 'published'));
  elsif kind = 'crm' then
    select coalesce(o.enquiry_ref, 'Queue entry ' || o.id) into label from public.outbox o where o.id = target::bigint;
    if not found then raise exception 'not found'; end if;
    select jsonb_build_object('delivered', count(*) filter (where o.state = 'delivered' or o.crm_lead_id is not null),
                              'uncertain', count(*) filter (where o.state in ('uncertain', 'sending')),
                              'waiting', count(*) filter (where o.state in ('held', 'pending', 'failed')))
      into crm from public.outbox o where o.id = target::bigint;
  elsif kind = 'person' then
    select coalesce(nullif(btrim(pr.full_name), ''), u.email, 'This account') into label
      from auth.users u left join public.profiles pr on pr.id = u.id where u.id = rid;
    if not found then raise exception 'not found'; end if;
    if rid = auth.uid() then blockers := blockers || jsonb_build_object('what', 'self', 'n', 1); end if;
    if exists (select 1 from public.user_roles r where r.user_id = rid and r.role = 'admin') then
      blockers := blockers || jsonb_build_object('what', 'super_admin', 'n', 1);
    end if;
    src := coalesce((select array_agg(b.id) from public.briefs b where b.user_id = rid), '{}')
        || coalesce((select array_agg(e.id) from public.eois e where e.user_id = rid), '{}');
    counts := jsonb_build_object(
      'enquiries', (select count(*) from public.briefs b where b.user_id = rid),
      'eois', (select count(*) from public.eois e where e.user_id = rid),
      'saved', (select count(*) from public.shortlist_items s where s.user_id = rid),
      'roles', (select count(*) from public.user_roles r where r.user_id = rid and r.role <> 'member'),
      'assigned', (select count(*) from public.briefs b where b.assigned_advisor = rid)
                + (select count(*) from public.eois e where e.assigned_advisor = rid));
  elsif kind = 'builder' then
    select b.name into label from public.builders b where b.id = rid;
    if not found then raise exception 'not found'; end if;
    n := (select count(*) from public.projects p where p.builder_id = rid);
    if n > 0 then blockers := blockers || jsonb_build_object('what', 'listings', 'n', n); end if;
  else
    raise exception 'unknown kind of record';
  end if;

  -- The CRM queue entries of the enquiries that go with this record
  if src is not null and cardinality(src) > 0 then
    select jsonb_build_object('delivered', count(*) filter (where o.state = 'delivered' or o.crm_lead_id is not null),
                              'uncertain', count(*) filter (where o.state in ('uncertain', 'sending')),
                              'waiting', count(*) filter (where o.state in ('held', 'pending', 'failed')),
                              'entries', count(*))
      into crm from public.outbox o where o.source_id = any (src);
  end if;
  return jsonb_build_object('kind', kind, 'target', target, 'label', coalesce(label, target), 'counts', counts,
    'files', files, 'crm', crm, 'blockers', blockers, 'flags', flags);
end $function$;
revoke all on function private.delete_plan(text, text) from public, anon, authenticated;

create or replace function public.admin_delete_preview(kind text, target text)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $$
begin
  if not private.has_role('admin') then raise exception 'only a Super Admin can delete'; end if;
  return private.delete_plan(kind, target);
end $$;
revoke all on function public.admin_delete_preview(text, text) from public, anon;
grant execute on function public.admin_delete_preview(text, text) to authenticated;

create or replace function public.admin_delete(kind text, target text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  plan jsonb;
  rid uuid;
  src uuid[];
  queued jsonb;
  tbl text;
begin
  if not private.has_role('admin') then raise exception 'only a Super Admin can delete'; end if;
  plan := private.delete_plan(kind, target);
  if jsonb_array_length(plan -> 'blockers') > 0 then
    raise exception 'cannot delete yet: %', (select string_agg(b ->> 'what', ', ') from jsonb_array_elements(plan -> 'blockers') b);
  end if;
  -- Transaction-local: lets the record's own rows go even where the everyday rules would stop a change half way.
  perform set_config('bl.admin_delete', 'on', true);
  perform set_config('bl.assess_action', 'on', true);
  if kind not in ('listing', 'corridor', 'crm') then rid := target::uuid; end if;

  if kind in ('enquiry', 'eoi') then
    src := array[rid];
    tbl := case kind when 'enquiry' then 'briefs' else 'eois' end;
  elsif kind = 'person' then
    src := coalesce((select array_agg(b.id) from public.briefs b where b.user_id = rid), '{}')
        || coalesce((select array_agg(e.id) from public.eois e where e.user_id = rid), '{}');
  end if;
  if src is not null and cardinality(src) > 0 then
    update public.outbox o set duplicate_of = null where o.duplicate_of in (select x.id from public.outbox x where x.source_id = any (src));
    delete from public.outbox o where o.source_id = any (src);
  end if;

  case kind
    when 'enquiry' then delete from public.briefs b where b.id = rid;
    when 'eoi' then delete from public.eois e where e.id = rid;
    when 'opinion' then delete from public.second_opinions o where o.id = rid; tbl := 'second_opinions';
    when 'listing' then
      update public.client_stories s set project_id = null where s.project_id = target;
      delete from public.project_markets m where m.project_id = target;
      delete from public.projects p where p.id = target; tbl := 'projects';
    when 'assessment' then delete from public.assessments a where a.id = rid; tbl := 'assessments';
    when 'corridor' then
      delete from public.project_markets m where m.market_area_id = target;
      delete from public.market_areas a where a.id = target; tbl := 'market_areas';
    when 'testimonial' then delete from public.client_stories s where s.id = rid; tbl := 'client_stories';
    when 'crm' then
      update public.outbox o set duplicate_of = null where o.duplicate_of = target::bigint;
      delete from public.outbox o where o.id = target::bigint; tbl := 'outbox';
    when 'person' then
      update public.user_roles r set granted_by = null where r.granted_by = rid;
      update public.briefs b set assigned_advisor = null where b.assigned_advisor = rid;
      update public.eois e set assigned_advisor = null where e.assigned_advisor = rid;
      delete from public.pending_roles p where p.email = (select lower(u.email) from auth.users u where u.id = rid);
      delete from auth.users u where u.id = rid; tbl := 'auth.users';
    when 'builder' then delete from public.builders b where b.id = rid; tbl := 'builders';
  end case;

  with f as (
    insert into public.file_deletions (bucket, path, reason)
    select x ->> 'bucket', x ->> 'path', kind || ' ' || left(target, 120)
      from jsonb_array_elements(plan -> 'files') x
     where not private.file_in_use(x ->> 'bucket', x ->> 'path')
    on conflict (bucket, path) do update set reason = excluded.reason
    returning file_deletions.id, file_deletions.bucket, file_deletions.path)
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'bucket', f.bucket, 'path', f.path)), '[]'::jsonb) into queued from f;

  -- One line in the audit log: who deleted what. Counts only, never what a client wrote.
  insert into public.audit_log (actor, action, table_name, row_id, before, after)
  values (auth.uid(), 'admin_delete', tbl, target,
          jsonb_build_object('kind', kind, 'label', case when kind in ('enquiry', 'eoi', 'opinion', 'crm', 'listing', 'assessment', 'corridor', 'builder') then plan ->> 'label' end,
                             'removed', plan -> 'counts', 'files', jsonb_array_length(queued)), null);
  return jsonb_build_object('label', plan ->> 'label', 'files', queued, 'crm', plan -> 'crm');
end $function$;
revoke all on function public.admin_delete(text, text) from public, anon;
grant execute on function public.admin_delete(text, text) to authenticated;

-- The everyday rules on media, testimonials and the title opinion stay in force except inside admin_delete.
drop trigger if exists listing_media_guard on public.listing_media;
create trigger listing_media_guard before insert or update on public.listing_media for each row
  when (coalesce(current_setting('bl.admin_delete', true), '') <> 'on') execute function public.listing_media_guard();
drop trigger if exists client_story_guard on public.client_stories;
create trigger client_story_guard before insert or update on public.client_stories for each row
  when (coalesce(current_setting('bl.admin_delete', true), '') <> 'on') execute function private.guard_client_story();
drop trigger if exists assessment_title_opinion_kept on public.assessment_finding_internal;
create trigger assessment_title_opinion_kept before delete or update on public.assessment_finding_internal for each row
  when (coalesce(current_setting('bl.admin_delete', true), '') <> 'on') execute function public.assessment_title_opinion_kept();
