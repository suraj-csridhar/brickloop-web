-- Tests for 20270101170000_defect_resolution.sql on a throwaway database (tests/defects-db.sh). Never run against Supabase.
-- Each block raises on failure; success prints "ok ..." notices and ends with ALL PASSED.
\set ON_ERROR_STOP 1
set client_min_messages = notice;
create or replace function pg_temp.as_user(u uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', coalesce(u::text, ''), false) $$;
create or replace function pg_temp.fails(q text, pat text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm !~* pat then raise exception 'expected error like "%" but got "%"', pat, sqlerrm; end if;
    return;
  end;
  raise exception 'expected an error like "%" from: %', pat, q;
end $$;

-- 1. Reading the old text: none of these is ever Ready to move; each gets the right date and precision
do $$ declare r record; begin
  for r in select * from (values
    ('Dec 2030', 'expected', '2030-12-31', 'month'), ('December 2030', 'expected', '2030-12-31', 'month'),
    ('31/12/2030', 'expected', '2030-12-31', 'day'), ('Q4 2030', 'expected', '2030-12-31', 'quarter'),
    ('Possession Sept 2031', 'expected', '2031-09-30', 'month'), ('2030', 'expected', '2030-12-31', 'year'),
    ('Possession Jun 2032', 'expected', '2032-06-30', 'month'), ('Possession July 2032', 'expected', '2032-07-31', 'month'),
    ('Phase 1 (Wings 1 & 2): Possession July 2032 (31-07-2032)', 'expected', '2032-07-31', 'day'),
    ('', 'not_confirmed', null, null), ('Ready to move', null, null, null), ('soon, ask the builder', null, null, null),
    ('Possession Dec 2028 to Dec 2031, by phase', null, null, null)) v(t, st, d, p) loop
    if (select row(status, d::text, prec) from private.parse_possession(r.t, 'under_construction'))
       is distinct from row(r.st, r.d, r.p) then
      raise exception 'parse of "%" gave %', r.t, (select row(status, d, prec) from private.parse_possession(r.t, 'under_construction'));
    end if;
  end loop;
  if (select status from private.parse_possession('Dec 2030', 'ready_to_move')) <> 'ready_to_move' then raise exception 'confirmed stage'; end if;
  if (select review from private.parse_possession('Dec 2030', 'ready_to_move')) is null then raise exception 'contradiction not flagged'; end if;
  if (select review from private.parse_possession('soon, ask the builder')) is null then raise exception 'unreadable not flagged'; end if;
  if (select phases -> 0 ->> 'label' from private.parse_possession('Phase 1 (Wings 1 & 2): Possession July 2032 (31-07-2032)')) <> 'Phase 1 (Wings 1 & 2)' then raise exception 'phase label'; end if;
  raise notice 'ok old possession text: no date, quarter, exact date or unreadable text becomes Ready to move; ranges are left for review';
end $$;

-- 2. The backfill: structured fields filled, the old text and every publication kept
do $$ begin
  if (select string_agg(id || '=' || coalesce(possession_status, '-') || '/' || coalesce(possession_date::text, '-'), ' ' order by id) from public.projects where id not in ('p-new', 'p-eoi'))
     <> 'p-pub-jul=expected/2032-07-31 p-pub-jun=expected/2032-06-30 p-range=-/- p-ready=ready_to_move/- p-readytext=-/- p-unset=not_confirmed/-' then
    raise exception 'backfill: %', (select string_agg(id || '=' || coalesce(possession_status, '-') || '/' || coalesce(possession_date::text, '-'), ' ' order by id) from public.projects where id not in ('p-new', 'p-eoi'));
  end if;
  if exists (select 1 from public.projects where id not in ('p-new', 'p-eoi') and possession_legacy is distinct from possession) then raise exception 'legacy copy'; end if;
  if (select possession from public.projects where id = 'p-pub-jul') <> 'Phase 1 (Wings 1 & 2): Possession July 2032 (31-07-2032)' then raise exception 'old text changed'; end if;
  if (select count(*) from public.projects where listing_state = 'published') <> 3 then raise exception 'publication changed'; end if;
  if (select possession_review from public.projects where id = 'p-range') is null then raise exception 'range not flagged'; end if;
  raise notice 'ok the migration keeps the old text and every publication, and flags what it cannot read';
end $$;

-- 3. Chronological order: ready first, then dated homes by date, unknown last
do $$ begin
  update public.projects set possession_status = 'expected', possession_date = '2031-12-31', possession_precision = 'month' where id = 'p-range';
  if (select string_agg(id, ' ' order by case possession_status when 'ready_to_move' then 0 when 'expected' then 1 else 2 end,
        possession_date nulls last, case possession_precision when 'day' then 0 when 'month' then 1 when 'quarter' then 2 else 3 end, name)
      from public.projects where id in ('p-ready', 'p-range', 'p-pub-jun', 'p-pub-jul', 'p-unset'))
     <> 'p-ready p-range p-pub-jun p-pub-jul p-unset' then raise exception 'sort order'; end if;
  raise notice 'ok stored dates sort as Ready to move, Dec 2031, Jun 2032, Jul 2032, Not yet confirmed';
end $$;

-- 4. Publication rules
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');   -- Super Admin
do $$ begin
  perform pg_temp.fails($q$update public.projects set possession_status = 'expected' where id = 'p-new'$q$, 'possession_dated');
  perform pg_temp.fails($q$update public.projects set possession_status = 'not_applicable' where id = 'p-new'$q$, 'only for plots');
  update public.projects set possession_status = 'expected', possession_date = '2030-12-31', possession_precision = 'quarter' where id = 'p-new';
  update public.projects set listing_state = 'in_review' where id = 'p-new';
  perform pg_temp.fails($q$update public.projects set listing_state = 'published' where id = 'p-new'$q$, 'Verify the K-RERA');
  update public.projects set rera_verified_on = current_date where id = 'p-new';
  if (select rera_verified_by from public.projects where id = 'p-new') <> '00000000-0000-0000-0000-00000000000a' then raise exception 'verified by'; end if;
  perform pg_temp.fails($q$update public.projects set listing_state = 'published' where id = 'p-new'$q$, 'cover image');
  insert into public.listing_media (project_id, kind, path) values ('p-new', 'brochure', 'b.pdf');
  perform pg_temp.fails($q$update public.projects set listing_state = 'published' where id = 'p-new'$q$, 'cover image');
  insert into public.listing_media (project_id, kind, path) values ('p-new', 'photo', 'cover.webp');
  update public.projects set listing_state = 'published' where id = 'p-new';
  raise notice 'ok a new listing publishes only with a possession status, verified K-RERA and an approved cover image';
  perform pg_temp.fails($q$update public.projects set sales_stage = 'ready_to_move' where id = 'p-new'$q$, 'Stage and possession disagree');
  perform pg_temp.fails($q$update public.projects set possession_status = 'ready_to_move', possession_date = null, possession_precision = null where id = 'p-new'$q$, 'Stage and possession disagree');
  update public.projects set sales_stage = 'ready_to_move', possession_status = 'ready_to_move', possession_date = null, possession_precision = null where id = 'p-new';
  raise notice 'ok a published listing is Ready to move only when its stage and possession both say so';
  -- Listings published before this change stay published, and show up for review
  update public.projects set name = name || ' ' where id = 'p-pub-jun';
  if (select listing_state from public.projects where id = 'p-pub-jun') <> 'published' then raise exception 'old listing unpublished'; end if;
end $$;

-- 5. Sign-offs only a Super Admin gives
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');   -- Content Manager
do $$ begin
  perform pg_temp.fails($q$update public.projects set rera_verified_on = current_date where id = 'p-eoi'$q$, 'Only a Super Admin');
  perform pg_temp.fails($q$update public.projects set possession_registered = true where id = 'p-new'$q$, 'Only a Super Admin');
  update public.projects set display_location = 'Hoskote' where id = 'p-eoi';
  perform pg_temp.fails($q$update public.projects set display_location = 'Hoskote, East' where id = 'p-eoi'$q$, 'display_location_text');
  if exists (select 1 from public.listing_review_list() where project_id = 'p-pub-jun' and issue = 'cover_image') is not true then raise exception 'review list'; end if;
  if not exists (select 1 from public.listing_review_list() where project_id = 'p-range' and issue = 'possession') then raise exception 'review possession'; end if;
  raise notice 'ok K-RERA verification and EOI approval are a Super Admin''s; the review list shows published homes without a cover image';
end $$;
select pg_temp.as_user(null) \gset x_
do $$ begin perform pg_temp.fails($q$select * from public.listing_review_list()$q$, 'not allowed'); raise notice 'ok visitors cannot read the review list'; end $$;

-- 6. Official EOIs: separate from the launch label, only inside an approved, open window
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a') \gset x_
do $$ begin
  perform pg_temp.fails($q$update public.projects set developer_eoi_status = 'open' where id = 'p-eoi'$q$, 'eoi_open_needs_rera');
  update public.projects set rera_number = 'PRM/KA/RERA/TEST', rera_verified_on = current_date, developer_eoi_status = 'open' where id = 'p-eoi';
  if (select eoi_open from public.projects where id = 'p-eoi') then raise exception 'open without approval'; end if;
  update public.projects set eoi_opens_on = current_date - 1, eoi_closes_on = current_date + 30 where id = 'p-eoi';
  update public.projects set eoi_approved_at = now() where id = 'p-eoi';
  update public.projects set possession_status = 'not_confirmed', checked_on = current_date, sources = '["s"]' where id = 'p-eoi';
  insert into public.listing_media (project_id, kind, path) values ('p-eoi', 'render', 'r.webp');
  update public.projects set listing_state = 'in_review' where id = 'p-eoi';
  update public.projects set listing_state = 'published' where id = 'p-eoi';
  if not (select eoi_open from public.projects where id = 'p-eoi') then raise exception 'not open after approval'; end if;
  insert into public.eois (user_id, project_id, contact_channel) values ('00000000-0000-0000-0000-00000000000b', 'p-eoi', 'phone');
  insert into public.briefs (project_id, payload) values ('p-eoi', '{"open_items": "EOI requested"}');
  perform pg_temp.fails($q$insert into public.briefs (project_id, payload) values ('p-new', '{"open_items": "EOI requested"}')$q$, 'not taking EOIs');
  insert into public.briefs (project_id, payload) values ('p-new', '{"open_items": "Notify when EOIs open"}');
  update public.projects set eoi_closes_on = current_date - 1, eoi_opens_on = current_date - 10 where id = 'p-eoi';
  if (select eoi_open from public.projects where id = 'p-eoi') then raise exception 'moved window kept approval'; end if;
  update public.projects set eoi_approved_at = now() where id = 'p-eoi';
  perform pg_temp.fails($q$insert into public.eois (user_id, project_id, contact_channel) values ('00000000-0000-0000-0000-00000000000b', 'p-eoi', 'phone')$q$, 'not taking EOIs');
  perform pg_temp.fails($q$insert into public.briefs (project_id, payload) values ('p-eoi', '{"open_items": "EOI requested"}')$q$, 'not taking EOIs');
  update public.projects set developer_eoi_status = 'closed' where id = 'p-eoi';
  if (select eoi_open or eoi_approved_at is not null from public.projects where id = 'p-eoi') then raise exception 'closed window'; end if;
  perform pg_temp.fails($q$update public.eois set status = 'receipt_confirmed' where project_id = 'p-eoi'$q$, 'acknowledgement');
  update public.eois set status = 'receipt_confirmed', developer_receipt = 'DEV-ACK-1' where project_id = 'p-eoi';
  -- the homepage launch label alone never opens EOIs
  update public.projects set developer_eoi_status = 'not_open' where id = 'p-eoi';
  if (select eoi_open from public.projects where id = 'p-eoi') then raise exception 'label opened EOIs'; end if;
  raise notice 'ok EOIs (and website EOI requests) open only with verified K-RERA, the developer''s open window and a Super Admin''s approval; expired windows refuse them; notify-me requests stay separate';
  raise notice 'ok a developer acknowledgement needs the receipt recorded';
end $$;

-- 7. Brochure and layout requests, tracked one per document with the version on file
do $$ declare b uuid; begin
  insert into public.listing_media (project_id, kind, path) values ('p-pub-jun', 'brochure', 'bro-v2.pdf');
  insert into public.briefs (project_id, payload) values ('p-pub-jun', '{"open_items": "Brochure, by email"}') returning id into b;
  if (select string_agg(doc_kind || ':' || availability || ':' || state || ':' || (doc_version like 'bro-v2.pdf @ %'), ',') from public.document_requests where brief_id = b)
     <> 'brochure:available:pending:true' then raise exception 'brochure request: %', (select string_agg(doc_kind || availability || doc_version, ',') from public.document_requests where brief_id = b); end if;
  insert into public.briefs (project_id, payload) values ('p-pub-jun', '{"open_items": "Brochure and floor plans, by email"}') returning id into b;
  if (select string_agg(doc_kind || ':' || availability, ',' order by doc_kind) from public.document_requests where brief_id = b) <> 'brochure:available,layout:via_advisor' then raise exception 'two docs'; end if;
  insert into public.briefs (project_id, payload) values ('p-pub-jun', '{"open_items": "Interest before launch"}');
  if (select count(*) from public.document_requests where project_id = 'p-pub-jun') <> 3 then raise exception 'other enquiries made requests'; end if;
  perform pg_temp.fails($q$update public.document_requests set state = 'sent'$q$, 'mark a request sent by hand');
  update public.document_requests set state = 'fulfilled_manually', note = 'Sent from info@' where doc_kind = 'layout';
  if (select fulfilled_by from public.document_requests where doc_kind = 'layout') is null then raise exception 'who sent it'; end if;
  perform pg_temp.fails($q$update public.document_requests set state = 'pending' where doc_kind = 'layout'$q$, 'retry a failed one');
  raise notice 'ok brochure and layout requests are tracked apart, with the version on file; only the service marks one sent';
end $$;

do $$ begin raise notice 'ALL PASSED'; end $$;
