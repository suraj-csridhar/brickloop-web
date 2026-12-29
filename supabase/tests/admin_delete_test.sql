-- Tests for 20261229080000_super_admin_delete.sql. Run on a throwaway database after supabase/tests/admin_delete_stub.sql
-- and the migration (tests/admin-delete-db.sh does this). Each passing check prints a NOTICE that starts with "ok".
-- Stops at the first failure.
\set ON_ERROR_STOP on
set client_min_messages = notice;

-- People: a Super Admin, a second Super Admin, a Content Manager, a Sales person, a deactivated Super Admin, a buyer
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'boss@brickloop.test'),
  ('00000000-0000-4000-8000-00000000000b', 'boss2@brickloop.test'),
  ('00000000-0000-4000-8000-00000000000c', 'cm@brickloop.test'),
  ('00000000-0000-4000-8000-00000000000d', 'sales@brickloop.test'),
  ('00000000-0000-4000-8000-00000000000e', 'off@brickloop.test'),
  ('00000000-0000-4000-8000-0000000000b1', 'buyer@example.test');
insert into public.profiles (id, full_name) values ('00000000-0000-4000-8000-0000000000b1', 'Test Buyer'), ('00000000-0000-4000-8000-00000000000c', 'Content Person');
insert into public.user_roles (user_id, role, granted_by) values
  ('00000000-0000-4000-8000-00000000000a', 'admin', null), ('00000000-0000-4000-8000-00000000000b', 'admin', '00000000-0000-4000-8000-00000000000a'),
  ('00000000-0000-4000-8000-00000000000c', 'listings_editor', '00000000-0000-4000-8000-00000000000a'),
  ('00000000-0000-4000-8000-00000000000d', 'advisor', '00000000-0000-4000-8000-00000000000c'),
  ('00000000-0000-4000-8000-00000000000e', 'admin', '00000000-0000-4000-8000-00000000000a'),
  ('00000000-0000-4000-8000-0000000000b1', 'member', null);
insert into public.user_deactivations (user_id, reason, deactivated_by) values ('00000000-0000-4000-8000-00000000000e', 'test', null);
insert into public.pending_roles (email, role) values ('buyer@example.test', 'advisor');

-- Homes and what hangs off them
insert into public.builders (id, name) values ('00000000-0000-4000-8000-0000000000f1', 'Used Builder'), ('00000000-0000-4000-8000-0000000000f2', 'Spare Builder');
insert into public.projects (id, name, listing_state, featured, builder_id) values
  ('qa-gone', 'QA Gone Home', 'published', true, '00000000-0000-4000-8000-0000000000f1'),
  ('qa-busy', 'QA Busy Home', 'draft', false, null),
  ('qa-keep', 'QA Keep Home', 'draft', false, null);
set request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000c';  -- a Content Manager uploads the media
insert into public.listing_media (project_id, kind, path, thumb_path) values
  ('qa-gone', 'photo', 'qa-gone/p1.webp', 'qa-gone/p1-s.webp'),
  ('qa-gone', 'floor_plan', 'qa-gone/f1.webp', 'qa-gone/f1-s.webp'),
  ('qa-gone', 'brochure', 'qa-gone/b.pdf', null),
  ('qa-keep', 'photo', 'qa-keep/k.webp', 'qa-keep/k-s.webp'),
  ('qa-keep', 'photo', 'qa-gone/shared.webp', null);  -- an odd file another listing still uses: never removed
reset request.jwt.claim.sub;
insert into storage.objects (bucket_id, name) values
  ('listing-images', 'qa-gone/p1.webp'), ('listing-images', 'qa-gone/p1-s.webp'), ('listing-images', 'qa-gone/f1.webp'),
  ('listing-images', 'qa-gone/f1-s.webp'), ('listing-brochures', 'qa-gone/b.pdf'), ('listing-images', 'qa-gone/orphan.webp'),
  ('listing-images', 'qa-gone/shared.webp'), ('listing-images', 'qa-gone-two/x.webp'), ('listing-images', 'qa-keep/k.webp'),
  ('listing-images', 'testimonials/t1.webp');
insert into public.project_changes (project_id, proposed, submitted_by) values ('qa-gone', '{"price_label":"x"}', '00000000-0000-4000-8000-00000000000c');
insert into public.shortlist_items (user_id, project_id) values ('00000000-0000-4000-8000-0000000000b1', 'qa-gone');
insert into public.market_areas (id, name) values ('qa-north', 'QA North'), ('qa-south', 'QA South');
insert into public.project_markets (project_id, market_area_id) values ('qa-gone', 'qa-north'), ('qa-keep', 'qa-north');
insert into public.market_snapshots (id, market_area_id, as_of, state) values
  ('00000000-0000-4000-8000-0000000005a1', 'qa-north', '2026-12-01', 'approved'), ('00000000-0000-4000-8000-0000000005b1', 'qa-south', '2026-12-01', 'approved');
insert into public.infra_projects (id, name, kind, status, official_source, last_checked) values ('00000000-0000-4000-8000-0000000001f1', 'QA Metro', 'metro', 'operating', 'BMRCL', '2026-12-01');
insert into public.infra_areas (infra_id, market_area_id) values ('00000000-0000-4000-8000-0000000001f1', 'qa-north');
insert into public.assessment_checks (n, area_no, area, title, short, what, apartment, villa, plot, feeds, green, yellow, red)
  select g, 1, 'a', 't', 's', 'w', 'yes', 'yes', 'yes', 'f', 'g', 'y', 'r' from generate_series(1, 3) g;
insert into public.assessments (id, project_id, phase, property_kind) values
  ('00000000-0000-4000-8000-0000000000a1', 'qa-gone', 'Phase 1', 'apartment'),
  ('00000000-0000-4000-8000-0000000000a2', 'qa-keep', 'Phase 1', 'apartment'),
  ('00000000-0000-4000-8000-0000000000a3', 'qa-keep', 'Phase 2', 'apartment');
insert into public.assessment_versions (id, assessment_id, version_no, state) values
  ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000a1', 1, 'approved'),
  ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000a2', 1, 'approved'),
  ('00000000-0000-4000-8000-0000000000c3', '00000000-0000-4000-8000-0000000000a3', 1, 'draft');
-- An approved title check (green, with the lawyer's opinion): the everyday rules refuse to remove its opinion
insert into public.assessment_findings (id, version_id, check_no, rating, evidence_status) values
  ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000c1', 2, 'green', 'source_document'),
  ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000c2', 2, 'green', 'source_document'),
  ('00000000-0000-4000-8000-0000000000d3', '00000000-0000-4000-8000-0000000000c3', 3, null, 'market_data');
update public.assessment_findings set snapshot_id = '00000000-0000-4000-8000-0000000005b1' where id = '00000000-0000-4000-8000-0000000000d3';
insert into public.assessment_finding_internal (finding_id, specialist_name, opinion_ref, opinion_on, updated_by) values
  ('00000000-0000-4000-8000-0000000000d1', 'Adv. QA', 'OP-1', '2026-12-01', '00000000-0000-4000-8000-00000000000c'),
  ('00000000-0000-4000-8000-0000000000d2', 'Adv. QA', 'OP-2', '2026-12-01', '00000000-0000-4000-8000-00000000000c');
insert into public.assessment_costs (version_id, label, kind) values ('00000000-0000-4000-8000-0000000000c1', 'Base', 'base_price');

-- Enquiries, an EOI, a second opinion and the CRM queue
insert into public.briefs (id, ref, user_id, kind, project_id, contact_channel, contact_name, contact_phone, assigned_advisor) values
  ('00000000-0000-4000-8000-0000000000e1', 'BL-TEST0001', null, 'second_opinion', null, 'phone', 'Private Name', '+919900000001', '00000000-0000-4000-8000-00000000000d'),
  ('00000000-0000-4000-8000-0000000000e2', 'BL-TEST0002', null, 'general_enquiry', 'qa-busy', 'phone', 'Busy', '+919900000002', null),
  ('00000000-0000-4000-8000-0000000000e3', 'BL-TEST0003', '00000000-0000-4000-8000-0000000000b1', 'general_enquiry', null, 'phone', 'Buyer', '+919900000003', '00000000-0000-4000-8000-00000000000c');
insert into public.eois (id, ref, user_id, project_id, eoi_type, contact_channel) values
  ('00000000-0000-4000-8000-0000000000e4', 'EOI-TEST0004', '00000000-0000-4000-8000-0000000000b1', 'qa-keep', 'online', 'phone'),
  ('00000000-0000-4000-8000-0000000000e5', 'EOI-TEST0005', '00000000-0000-4000-8000-00000000000d', 'qa-keep', 'online', 'phone');
insert into public.enquiry_events (brief_id, kind, detail) values ('00000000-0000-4000-8000-0000000000e1', 'note', 'n'), ('00000000-0000-4000-8000-0000000000e1', 'assignment', 'x');
insert into public.enquiry_events (eoi_id, kind) values ('00000000-0000-4000-8000-0000000000e4', 'note');
insert into public.second_opinions (id, brief_id, state) values
  ('00000000-0000-4000-8000-0000000000a9', '00000000-0000-4000-8000-0000000000e1', 'draft'),
  ('00000000-0000-4000-8000-0000000000a8', '00000000-0000-4000-8000-0000000000e3', 'shared');
insert into public.second_opinion_homes (id, opinion_id, project_id, assessment_id) values
  ('00000000-0000-4000-8000-0000000000b9', '00000000-0000-4000-8000-0000000000a9', 'qa-keep', '00000000-0000-4000-8000-0000000000a2'),
  ('00000000-0000-4000-8000-0000000000b8', '00000000-0000-4000-8000-0000000000a8', 'qa-keep', '00000000-0000-4000-8000-0000000000a3');
insert into public.second_opinion_checks (home_id, check_key) values ('00000000-0000-4000-8000-0000000000b9', 'budget');
insert into public.second_opinion_recs (home_id, kind, action, reason) values ('00000000-0000-4000-8000-0000000000b9', 'negotiate', 'a', 'r');
insert into public.outbox (source_table, source_id, idempotency_key, payload, state, crm_lead_id, enquiry_ref) values
  ('briefs', '00000000-0000-4000-8000-0000000000e1', 'k1', '{}', 'delivered', 'CRM-1', 'BL-TEST0001'),
  ('briefs', '00000000-0000-4000-8000-0000000000e1', 'k2', '{}', 'pending', null, 'BL-TEST0001'),
  ('briefs', '00000000-0000-4000-8000-0000000000e3', 'k3', '{}', 'held', null, 'BL-TEST0003'),
  ('eois', '00000000-0000-4000-8000-0000000000e4', 'k4', '{}', 'delivered', 'CRM-4', 'EOI-TEST0004'),
  ('briefs', '00000000-0000-4000-8000-0000000000e2', 'k5', '{}', 'failed', null, 'BL-TEST0002');
update public.outbox set duplicate_of = (select id from public.outbox where idempotency_key = 'k1') where idempotency_key = 'k5';
insert into public.consents (user_id, purpose, granted, wording, wording_version) values ('00000000-0000-4000-8000-0000000000b1', 'contact_phone', true, 'w', 'v1');

-- Testimonials: one published with a photograph naming qa-gone, one that shares a file with a listing
set request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000a';
insert into public.client_stories (id, byline, quote, permission, consent_note, project_id, photo_path, service, given_on) values
  ('00000000-0000-4000-8000-0000000007a1', 'A. Client', 'Words', true, 'Agreed on a call', 'qa-gone', 'testimonials/t1.webp', 'home', '2026-12-01'),
  ('00000000-0000-4000-8000-0000000007a2', 'B. Client', 'Words', false, '', null, 'qa-keep/k.webp', 'home', '2026-12-01');
update public.client_stories set state = 'review' where id = '00000000-0000-4000-8000-0000000007a1';
set request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000b';  -- a different Super Admin publishes it
update public.client_stories set state = 'published' where id = '00000000-0000-4000-8000-0000000007a1';
reset request.jwt.claim.sub;

grant usage on schema public to authenticated;
-- helper: run as a signed-in person, the way the website calls the database
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false); $$;

do $$ begin
  -- Only an active Super Admin may look or delete
  perform pg_temp.as_user('00000000-0000-4000-8000-00000000000c');
  begin perform public.admin_delete('enquiry', '00000000-0000-4000-8000-0000000000e1'); raise exception 'a Content Manager deleted';
  exception when others then if sqlerrm <> 'only a Super Admin can delete' then raise; end if; end;
  begin perform public.admin_delete_preview('enquiry', '00000000-0000-4000-8000-0000000000e1'); raise exception 'a Content Manager previewed';
  exception when others then if sqlerrm <> 'only a Super Admin can delete' then raise; end if; end;
  perform pg_temp.as_user('00000000-0000-4000-8000-00000000000d');
  begin perform public.admin_delete('crm', '1'); raise exception 'Sales deleted';
  exception when others then if sqlerrm <> 'only a Super Admin can delete' then raise; end if; end;
  perform pg_temp.as_user('00000000-0000-4000-8000-00000000000e');
  begin perform public.admin_delete('crm', '1'); raise exception 'a deactivated Super Admin deleted';
  exception when others then if sqlerrm <> 'only a Super Admin can delete' then raise; end if; end;
  perform pg_temp.as_user('');
  begin perform public.admin_delete('crm', '1'); raise exception 'a signed-out visitor deleted';
  exception when others then if sqlerrm <> 'only a Super Admin can delete' then raise; end if; end;
  if (select count(*) from public.outbox) <> 5 then raise exception 'something was deleted by someone not allowed'; end if;
  raise notice 'ok only an active Super Admin can preview or delete; Content Manager, Sales, a deactivated Super Admin and visitors are refused';
end $$;

-- The website's anonymous role cannot even call it
do $$ begin
  if has_function_privilege('anon', 'public.admin_delete(text, text)', 'execute') then raise exception 'anon may call admin_delete'; end if;
  if has_function_privilege('anon', 'public.admin_delete_preview(text, text)', 'execute') then raise exception 'anon may call the preview'; end if;
  if not has_function_privilege('authenticated', 'public.admin_delete(text, text)', 'execute') then raise exception 'signed-in people cannot reach the check'; end if;
  if has_function_privilege('authenticated', 'private.delete_plan(text, text)', 'execute') then raise exception 'the inner plan is callable'; end if;
  raise notice 'ok visitors cannot call the delete at all; the inner helpers are not callable from the website';
end $$;

do $$ declare p jsonb; begin
  perform pg_temp.as_user('00000000-0000-4000-8000-00000000000a');
  begin perform public.admin_delete_preview('enquiry', 'not-a-uuid'); raise exception 'bad id accepted';
  exception when others then if sqlerrm <> 'not found' then raise; end if; end;
  begin perform public.admin_delete_preview('enquiry', '00000000-0000-4000-8000-000000000999'); raise exception 'missing record accepted';
  exception when others then if sqlerrm <> 'not found' then raise; end if; end;
  begin perform public.admin_delete_preview('table', 'x'); raise exception 'unknown kind accepted';
  exception when others then if sqlerrm <> 'unknown kind of record' then raise; end if; end;
  begin perform public.admin_delete('crm', '1; drop table x'); raise exception 'bad queue id accepted';
  exception when others then if sqlerrm <> 'not found' then raise; end if; end;
  raise notice 'ok a bad id, a missing record or an unknown kind is refused as not found';
end $$;

-- Enquiry: the request, its timeline, its second opinion (homes, checks, recommendations) and its CRM queue entries go
do $$ declare p jsonb; r jsonb; begin
  perform pg_temp.as_user('00000000-0000-4000-8000-00000000000a');
  p := public.admin_delete_preview('enquiry', '00000000-0000-4000-8000-0000000000e1');
  if p ->> 'label' <> 'BL-TEST0001' or (p -> 'counts' ->> 'timeline')::int <> 2 or (p -> 'counts' ->> 'opinions')::int <> 1
     or (p -> 'crm' ->> 'delivered')::int <> 1 or (p -> 'crm' ->> 'waiting')::int <> 1 or jsonb_array_length(p -> 'blockers') <> 0 then
    raise exception 'enquiry preview wrong: %', p; end if;
  r := public.admin_delete('enquiry', '00000000-0000-4000-8000-0000000000e1');
  if exists (select 1 from public.briefs where id = '00000000-0000-4000-8000-0000000000e1') then raise exception 'brief left'; end if;
  if exists (select 1 from public.enquiry_events where brief_id = '00000000-0000-4000-8000-0000000000e1') then raise exception 'timeline left'; end if;
  if exists (select 1 from public.second_opinions where id = '00000000-0000-4000-8000-0000000000a9') or exists (select 1 from public.second_opinion_homes where id = '00000000-0000-4000-8000-0000000000b9')
     or exists (select 1 from public.second_opinion_checks) or exists (select 1 from public.second_opinion_recs) then raise exception 'second opinion left'; end if;
  if exists (select 1 from public.outbox where source_id = '00000000-0000-4000-8000-0000000000e1') then raise exception 'queue entries left'; end if;
  if (select duplicate_of from public.outbox where idempotency_key = 'k5') is not null then raise exception 'duplicate link left'; end if;
  if not exists (select 1 from public.audit_log where action = 'admin_delete' and row_id = '00000000-0000-4000-8000-0000000000e1' and actor = '00000000-0000-4000-8000-00000000000a') then raise exception 'no audit line'; end if;
  if (select count(*) from public.audit_log where action = 'admin_delete' and (before::text like '%Private Name%' or before::text like '%9900000001%')) > 0 then raise exception 'client details in the audit log'; end if;
  raise notice 'ok an enquiry goes with its timeline, second opinion and CRM queue entries; the audit log names the ref and who, never the client';
end $$;

-- EOI
do $$ begin
  perform pg_temp.as_user('00000000-0000-4000-8000-00000000000a');
  perform public.admin_delete('eoi', '00000000-0000-4000-8000-0000000000e4');
  if exists (select 1 from public.eois where id = '00000000-0000-4000-8000-0000000000e4') or exists (select 1 from public.enquiry_events where eoi_id = '00000000-0000-4000-8000-0000000000e4')
     or exists (select 1 from public.outbox where idempotency_key = 'k4') then raise exception 'EOI left'; end if;
  raise notice 'ok an EOI goes with its timeline and queue entry';
end $$;

-- Listing with an enquiry: refused, nothing removed
do $$ declare p jsonb; begin
  perform pg_temp.as_user('00000000-0000-4000-8000-00000000000a');
  p := public.admin_delete_preview('listing', 'qa-busy');
  if jsonb_array_length(p -> 'blockers') <> 1 or p -> 'blockers' -> 0 ->> 'what' <> 'enquiries' or p -> 'blockers' -> 0 ->> 'refs' <> 'BL-TEST0002' then raise exception 'blocker wrong: %', p; end if;
  begin perform public.admin_delete('listing', 'qa-busy'); raise exception 'deleted a listing with an enquiry';
  exception when others then if sqlerrm not like 'cannot delete yet: enquiries%' then raise; end if; end;
  if not exists (select 1 from public.projects where id = 'qa-busy') then raise exception 'listing gone'; end if;
  p := public.admin_delete_preview('listing', 'qa-keep');
  if p -> 'blockers' -> 0 ->> 'what' <> 'enquiries' or p -> 'blockers' -> 1 ->> 'what' <> 'opinions' then raise exception 'EOI or opinion blocker missing: %', p; end if;
  raise notice 'ok a listing that enquiries, EOIs or second opinions name is refused, and the preview names them';
end $$;

-- Listing: media rows, its files (not one another record uses), assessments, changes, saves, corridor link; testimonial kept
do $$ declare p jsonb; r jsonb; n int; begin
  perform pg_temp.as_user('00000000-0000-4000-8000-00000000000a');
  p := public.admin_delete_preview('listing', 'qa-gone');
  if (p -> 'counts' ->> 'photos')::int <> 2 or (p -> 'counts' ->> 'brochures')::int <> 1 or (p -> 'counts' ->> 'assessments')::int <> 1
     or (p -> 'counts' ->> 'testimonials')::int <> 1 or (p -> 'flags' ->> 'published')::boolean is not true then raise exception 'listing preview wrong: %', p; end if;
  n := (select count(*) from storage.objects);
  r := public.admin_delete('listing', 'qa-gone');
  if exists (select 1 from public.projects where id = 'qa-gone') or exists (select 1 from public.listing_media where project_id = 'qa-gone')
     or exists (select 1 from public.assessments where project_id = 'qa-gone') or exists (select 1 from public.assessment_versions where id = '00000000-0000-4000-8000-0000000000c1')
     or exists (select 1 from public.assessment_finding_internal where finding_id = '00000000-0000-4000-8000-0000000000d1')
     or exists (select 1 from public.project_changes where project_id = 'qa-gone') or exists (select 1 from public.shortlist_items where project_id = 'qa-gone')
     or exists (select 1 from public.project_markets where project_id = 'qa-gone') then raise exception 'listing parts left'; end if;
  if (select project_id from public.client_stories where id = '00000000-0000-4000-8000-0000000007a1') is not null
     or (select state from public.client_stories where id = '00000000-0000-4000-8000-0000000007a1') <> 'published' then raise exception 'testimonial changed beyond its link'; end if;
  if (select string_agg(bucket || ':' || path, ',' order by bucket, path) from public.file_deletions)
     <> 'listing-brochures:qa-gone/b.pdf,listing-images:qa-gone/f1-s.webp,listing-images:qa-gone/f1.webp,listing-images:qa-gone/orphan.webp,listing-images:qa-gone/p1-s.webp,listing-images:qa-gone/p1.webp'
    then raise exception 'files queued wrong: %', (select string_agg(path, ',') from public.file_deletions); end if;
  if jsonb_array_length(r -> 'files') <> 6 then raise exception 'files not returned: %', r; end if;
  if (select count(*) from storage.objects) <> n then raise exception 'the database touched storage'; end if;
  if not exists (select 1 from public.market_areas where id = 'qa-north') then raise exception 'corridor went with the listing'; end if;
  raise notice 'ok a listing goes with its photos, floor plans, brochure, leftover uploads, assessment (approved title opinion included), changes and saves';
  raise notice 'ok its files are listed for Storage, a file another listing uses and the other listing''s folder are not, and a testimonial that named it stays published';
end $$;

-- The everyday rules still hold outside a delete
do $$ begin
  perform pg_temp.as_user('00000000-0000-4000-8000-00000000000a');
  begin delete from public.assessment_finding_internal where finding_id = '00000000-0000-4000-8000-0000000000d2'; raise exception 'title opinion removed';
  exception when others then if sqlerrm not like 'change the title colour%' then raise; end if; end;
  perform pg_temp.as_user('00000000-0000-4000-8000-00000000000c');
  begin update public.client_stories set quote = 'Changed' where id = '00000000-0000-4000-8000-0000000007a1'; raise exception 'published testimonial edited';
  exception when others then if sqlerrm not like 'Unpublish or return to draft%' then raise; end if; end;
  begin update public.listing_media set review_state = 'approved' where project_id = 'qa-keep'; raise exception 'Content Manager approved media';
  exception when others then if sqlerrm <> 'only a Super Admin can approve or reject media' then raise; end if; end;
  if current_setting('bl.admin_delete', true) = 'on' then raise exception 'the delete setting leaked out of its transaction'; end if;
  raise notice 'ok the title-opinion, testimonial and media rules still apply everywhere else';
end $$;

-- Assessment on its own; a second opinion that used it keeps its home
do $$ begin
  perform pg_temp.as_user('00000000-0000-4000-8000-00000000000a');
  perform public.admin_delete('assessment', '00000000-0000-4000-8000-0000000000a3');
  if exists (select 1 from public.assessments where id = '00000000-0000-4000-8000-0000000000a3') or exists (select 1 from public.assessment_findings where id = '00000000-0000-4000-8000-0000000000d3') then raise exception 'assessment left'; end if;
  if not exists (select 1 from public.second_opinion_homes where id = '00000000-0000-4000-8000-0000000000b8') then raise exception 'second opinion home lost'; end if;
  raise notice 'ok an assessment goes with its versions and findings; a second opinion that used it keeps the home';
end $$;

-- Corridor: refused while an assessment uses its figures, then removed with its figures and links
do $$ declare p jsonb; begin
  perform pg_temp.as_user('00000000-0000-4000-8000-00000000000a');
  perform set_config('bl.assess_action', 'on', true);
  insert into public.assessment_findings (id, version_id, check_no, evidence_status, snapshot_id) values
    ('00000000-0000-4000-8000-0000000000d4', '00000000-0000-4000-8000-0000000000c2', 3, 'market_data', '00000000-0000-4000-8000-0000000005a1');
  perform set_config('bl.assess_action', '', true);
  p := public.admin_delete_preview('corridor', 'qa-north');
  if p -> 'blockers' -> 0 ->> 'what' <> 'findings' then raise exception 'corridor blocker missing: %', p; end if;
  begin perform public.admin_delete('corridor', 'qa-north'); raise exception 'deleted a corridor in use';
  exception when others then if sqlerrm not like 'cannot delete yet: findings%' then raise; end if; end;
  perform set_config('bl.assess_action', 'on', true);
  delete from public.assessment_findings where id = '00000000-0000-4000-8000-0000000000d4';
  perform set_config('bl.assess_action', '', true);
  perform public.admin_delete('corridor', 'qa-north');
  if exists (select 1 from public.market_areas where id = 'qa-north') or exists (select 1 from public.market_snapshots where market_area_id = 'qa-north')
     or exists (select 1 from public.infra_areas where market_area_id = 'qa-north') or exists (select 1 from public.project_markets where market_area_id = 'qa-north') then raise exception 'corridor left'; end if;
  if not exists (select 1 from public.projects where id = 'qa-keep') or not exists (select 1 from public.infra_projects) then raise exception 'shared data went with the corridor'; end if;
  raise notice 'ok a corridor whose figures an assessment uses is refused; otherwise it goes with its approved figures and links, and its homes and metro lines stay';
end $$;

-- Testimonial with a photograph; a photograph a listing also uses stays
do $$ declare r jsonb; begin
  perform pg_temp.as_user('00000000-0000-4000-8000-00000000000a');
  delete from public.file_deletions;
  r := public.admin_delete('testimonial', '00000000-0000-4000-8000-0000000007a1');
  if exists (select 1 from public.client_stories where id = '00000000-0000-4000-8000-0000000007a1') then raise exception 'testimonial left'; end if;
  if (select string_agg(path, ',') from public.file_deletions) <> 'testimonials/t1.webp' then raise exception 'photo not queued'; end if;
  delete from public.file_deletions;
  r := public.admin_delete('testimonial', '00000000-0000-4000-8000-0000000007a2');
  if exists (select 1 from public.file_deletions) then raise exception 'a listing photo was queued with a testimonial'; end if;
  raise notice 'ok a published testimonial goes with its photograph; a photograph a listing still uses is kept';
end $$;

-- CRM queue entry
do $$ declare p jsonb; begin
  perform pg_temp.as_user('00000000-0000-4000-8000-00000000000a');
  p := public.admin_delete_preview('crm', (select id::text from public.outbox where idempotency_key = 'k5'));
  if (p -> 'crm' ->> 'waiting')::int <> 1 then raise exception 'crm preview wrong: %', p; end if;
  perform public.admin_delete('crm', (select id::text from public.outbox where idempotency_key = 'k5'));
  if exists (select 1 from public.outbox where idempotency_key = 'k5') then raise exception 'queue entry left'; end if;
  if not exists (select 1 from public.briefs where id = '00000000-0000-4000-8000-0000000000e2') then raise exception 'the enquiry went with its queue entry'; end if;
  raise notice 'ok a CRM queue entry goes on its own; the enquiry stays';
end $$;

-- People
do $$ declare p jsonb; begin
  perform pg_temp.as_user('00000000-0000-4000-8000-00000000000a');
  p := public.admin_delete_preview('person', '00000000-0000-4000-8000-00000000000a');
  if p -> 'blockers' @> '[{"what":"self"}]' is not true then raise exception 'self not blocked: %', p; end if;
  begin perform public.admin_delete('person', '00000000-0000-4000-8000-00000000000a'); raise exception 'deleted own account';
  exception when others then if sqlerrm not like 'cannot delete yet: self%' then raise; end if; end;
  begin perform public.admin_delete('person', '00000000-0000-4000-8000-00000000000b'); raise exception 'deleted a Super Admin';
  exception when others then if sqlerrm not like 'cannot delete yet: super_admin%' then raise; end if; end;
  -- A buyer: their account, roles, saved homes, consents, enquiries, EOIs and queue entries go; their invite is cleared
  p := public.admin_delete_preview('person', '00000000-0000-4000-8000-0000000000b1');
  if (p -> 'counts' ->> 'enquiries')::int <> 1 or (p -> 'crm' ->> 'waiting')::int <> 1 then raise exception 'buyer preview wrong: %', p; end if;
  perform public.admin_delete('person', '00000000-0000-4000-8000-0000000000b1');
  if exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000b1') or exists (select 1 from public.briefs where user_id = '00000000-0000-4000-8000-0000000000b1')
     or exists (select 1 from public.consents) or exists (select 1 from public.outbox where idempotency_key = 'k3')
     or exists (select 1 from public.pending_roles where email = 'buyer@example.test') or exists (select 1 from public.second_opinions where id = '00000000-0000-4000-8000-0000000000a8') then raise exception 'buyer data left'; end if;
  -- A team member who uploaded media, gave a role, owns an assigned enquiry and an EOI: the work they did stays, unassigned
  perform public.admin_delete('person', '00000000-0000-4000-8000-00000000000c');
  if exists (select 1 from auth.users where id = '00000000-0000-4000-8000-00000000000c') then raise exception 'team account left'; end if;
  if (select count(*) from public.listing_media where project_id = 'qa-keep') <> 2 or exists (select 1 from public.listing_media where created_by = '00000000-0000-4000-8000-00000000000c') then raise exception 'media lost or still linked'; end if;
  if (select granted_by from public.user_roles where user_id = '00000000-0000-4000-8000-00000000000d') is not null then raise exception 'role grant still linked'; end if;
  if not exists (select 1 from public.assessment_finding_internal where finding_id = '00000000-0000-4000-8000-0000000000d2' and updated_by is null) then raise exception 'assessment note lost'; end if;
  raise notice 'ok you cannot delete your own account or a Super Admin''s; a buyer''s account goes with their enquiries, saves, consents and queue entries';
  raise notice 'ok a former team member''s account goes and the listings, media and assessments they worked on stay';
end $$;

-- Builder
do $$ begin
  perform pg_temp.as_user('00000000-0000-4000-8000-00000000000a');
  update public.projects set builder_id = '00000000-0000-4000-8000-0000000000f1' where id = 'qa-keep';
  begin perform public.admin_delete('builder', '00000000-0000-4000-8000-0000000000f1'); raise exception 'deleted a builder in use';
  exception when others then if sqlerrm not like 'cannot delete yet: listings%' then raise; end if; end;
  perform public.admin_delete('builder', '00000000-0000-4000-8000-0000000000f2');
  if exists (select 1 from public.builders where id = '00000000-0000-4000-8000-0000000000f2') then raise exception 'builder left'; end if;
  raise notice 'ok a builder that listings use is refused; an unused one goes';
end $$;

-- The file list: only a Super Admin reads or clears it
reset request.jwt.claim.sub;
insert into public.file_deletions (bucket, path) values ('listing-images', 'x/y.webp');
grant select on public.user_roles, public.user_deactivations to authenticated;
set role authenticated;
select pg_temp.as_user('00000000-0000-4000-8000-00000000000d');
do $$ begin
  if exists (select 1 from public.file_deletions) then raise exception 'Sales sees the file list'; end if;
  delete from public.file_deletions;
  begin insert into public.file_deletions (bucket, path) values ('listing-images', 'z'); raise exception 'Sales added to the file list';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.as_user('00000000-0000-4000-8000-00000000000a');
do $$ begin
  if (select count(*) from public.file_deletions) <> 1 then raise exception 'Super Admin cannot read the file list'; end if;
  delete from public.file_deletions;
  if exists (select 1 from public.file_deletions) then raise exception 'Super Admin cannot clear the file list'; end if;
  raise notice 'ok only a Super Admin reads and clears the list of files waiting to be removed; nobody adds to it by hand';
end $$;
reset role;
do $$ begin raise notice 'ALL PASSED'; end $$;
