-- Tests for 20270101130000_homepage_collections.sql on a throwaway database (tests/collections-db.sh). Ends with ALL PASSED.
\set ON_ERROR_STOP 1
do $$
declare n int; t text; r record; raised boolean;
  ed uuid := gen_random_uuid(); adm uuid := gen_random_uuid();
begin
  insert into auth.users (id, email) values (ed, 'ed@example.com'), (adm, 'adm@example.com');
  insert into public.user_roles values (ed, 'listings_editor'), (adm, 'admin');

  -- The seven collections, First Look first
  select string_agg(key, ',' order by display_order) into t from public.homepage_collections;
  if t <> 'first_look,first_address,closer_to_life,room_to_grow,world_of_your_own,beyond_the_city,long_view' then raise exception 'collections: %', t; end if;
  raise notice 'ok seven collections, First Look first, in the spec''s order';

  -- First Look cannot be hidden or moved
  begin update public.homepage_collections set visible = false where key = 'first_look'; raised := false; exception when check_violation then raised := true; end;
  if not raised then raise exception 'First Look was hidden'; end if;
  begin update public.homepage_collections set display_order = 3 where key = 'first_look'; raised := false; exception when check_violation then raised := true; end;
  if not raised then raise exception 'First Look was moved'; end if;
  begin update public.homepage_collections set display_order = 0 where key = 'long_view'; raised := false; exception when check_violation then raised := true; end;
  if not raised then raise exception 'a lifestyle collection took the top place'; end if;
  raise notice 'ok First Look always shows and always comes first';

  -- Subtypes were filled from the old project type; nothing was put in a collection
  insert into public.projects (id, name, listing_state, home_type) values ('p-after', 'After', 'draft', 'villa');
  select count(*) into n from public.projects where homepage_collection is not null;
  if n <> 0 then raise exception 'a listing was put in a collection'; end if;
  raise notice 'ok the migration puts no listing in a collection';

  -- Publishing needs a collection (real listings); samples are exempt; listings published before keep their state
  select count(*) into n from public.projects where id = 'old-pub' and listing_state = 'published' and homepage_collection is null;
  if n <> 1 then raise exception 'old published listing changed'; end if;
  begin update public.projects set listing_state = 'published' where id = 'p-draft'; raised := false; exception when raise_exception then raised := true; end;
  if not raised then raise exception 'published without a collection'; end if;
  update public.projects set listing_state = 'published' where id = 'p-sample';
  update public.projects set homepage_collection = 'room_to_grow' where id = 'p-draft';
  update public.projects set listing_state = 'published' where id = 'p-draft';
  begin update public.projects set homepage_collection = null where id = 'p-draft'; raised := false; exception when raise_exception then raised := true; end;
  if not raised then raise exception 'a published listing lost its collection'; end if;
  raise notice 'ok a real listing is published only with a collection, keeps one, and older published listings stay as they were';

  -- First Look needs a launch classification; other collections cannot have one; leaving First Look clears it
  begin update public.projects set homepage_collection = 'first_look' where id = 'p-draft2'; raised := false; exception when check_violation then raised := true; end;
  if not raised then raise exception 'First Look without a classification'; end if;
  update public.projects set launch_classification = 'eoi' where id = 'p-draft2';
  if (select launch_classification from public.projects where id = 'p-draft2') is not null then raise exception 'a classification outside First Look'; end if;
  begin update public.projects set homepage_collection = 'first_look', launch_classification = 'accepting' where id = 'p-draft2'; raised := false; exception when check_violation then raised := true; end;
  if not raised then raise exception 'an unknown classification'; end if;
  update public.projects set homepage_collection = 'first_look', launch_classification = 'eoi', collection_order = 4 where id = 'p-draft2';
  update public.projects set homepage_collection = 'long_view' where id = 'p-draft2';
  select * into r from public.projects where id = 'p-draft2';
  if r.launch_classification is not null or r.collection_order is not null then raise exception 'move kept classification or order: %', row_to_json(r); end if;
  update public.projects set collection_order = 2 where id = 'p-draft2';
  update public.projects set name = 'Draft Two B' where id = 'p-draft2';
  if (select collection_order from public.projects where id = 'p-draft2') <> 2 then raise exception 'order lost on an ordinary edit'; end if;
  raise notice 'ok First Look needs EOI or Newly launched, no other collection keeps one; moving a home clears its classification and puts it at the end; edits keep the order';

  -- One collection per listing, same row: moving never copies it
  select count(*) into n from public.projects where name like 'Draft Two%';
  if n <> 1 then raise exception 'moving made a copy'; end if;
  raise notice 'ok a listing sits in one collection only, and moving it keeps the same record';

  -- The subtype sets the project type the site reads
  update public.projects set property_subtype = 'penthouse' where id = 'p-after';
  if (select home_type from public.projects where id = 'p-after') <> 'apartment' then raise exception 'penthouse type'; end if;
  update public.projects set property_subtype = 'managed_farmland' where id = 'p-after';
  if (select home_type from public.projects where id = 'p-after') <> 'farm' then raise exception 'farm type'; end if;
  update public.projects set property_subtype = 'row_villa' where id = 'p-after';
  if (select home_type from public.projects where id = 'p-after') <> 'rowvilla' then raise exception 'row villa type'; end if;
  begin update public.projects set property_subtype = 'castle' where id = 'p-after'; raised := false; exception when check_violation then raised := true; end;
  if not raised then raise exception 'unknown subtype'; end if;
  raise notice 'ok the subtype sets the project type (apartment, villa, rowvilla, villament, plot, farm) and unknown subtypes are refused';

  -- Every change is audited
  select count(*) into n from public.audit_log where table_name = 'projects' and row_id = 'p-draft2';
  if n < 3 then raise exception 'audit rows: %', n; end if;
  raise notice 'ok listing changes are written to the audit log';

  -- The CRM queue carries the listing's context
  update public.projects set homepage_collection = 'first_look', launch_classification = 'newly_launched', property_subtype = 'apartment' where id = 'p-sample';
  perform public.submit_lead('Asha Rao', '98450 11111', 'site_visit', true, 'I agree that Brickloop may contact me about this request.', 'p-sample');
  select payload -> 'context' into r from (select payload from public.outbox order by id desc limit 1) o;
  select payload -> 'context' ->> 'homepage_collection' || '|' || (payload -> 'context' ->> 'launch_classification') || '|' ||
         (payload -> 'context' ->> 'listing_type') || '|' || (payload -> 'context' ->> 'lead_source') into t
    from public.outbox order by id desc limit 1;
  if t is distinct from 'First Look|Newly launched|Apartment|website: site_visit' then raise exception 'crm context: %', t; end if;
  perform public.submit_lead('Ravi Kumar', '98450 22222', 'callback', true, 'I agree that Brickloop may contact me about this request.', null, null, null,
    '{"open_items": "Upcoming Launch Interest", "property_type": "Apartment", "configuration": "3 BHK", "budget": "₹1 to 2 Cr", "locations": ["Whitefield"]}'::jsonb);
  select (payload -> 'context' ? 'homepage_collection')::text || '|' || (payload -> 'context' ->> 'open_items') || '|' || (payload -> 'requirement' ->> 'configuration') into t
    from public.outbox order by id desc limit 1;
  if t is distinct from 'false|Upcoming Launch Interest|3 BHK' then raise exception 'launch interest: %', t; end if;
  raise notice 'ok enquiries reach the CRM queue with collection, launch classification, property type and lead source; launch alerts keep their answers';
end $$;

-- Roles: visitors read collections; only a Super Admin edits them; editors cannot change a published listing's collection
select set_config('bl.ed', (select id::text from auth.users where email = 'ed@example.com'), false),
       set_config('bl.adm', (select id::text from auth.users where email = 'adm@example.com'), false) \g /dev/null
set role authenticated;
do $$
declare n int; ed uuid := current_setting('bl.ed')::uuid; adm uuid := current_setting('bl.adm')::uuid;
begin
  perform set_config('request.jwt.claim.sub', '', true);
  select count(*) into n from public.homepage_collections;
  if n <> 7 then raise exception 'visitor sees % collections', n; end if;
  update public.homepage_collections set name = 'Hacked' where key = 'long_view';
  perform set_config('request.jwt.claim.sub', ed::text, true);
  update public.homepage_collections set name = 'Editor' where key = 'long_view';
  if exists (select 1 from public.homepage_collections where name in ('Hacked', 'Editor')) then raise exception 'non-admin edited a collection'; end if;
  update public.projects set homepage_collection = 'long_view' where id = 'p-draft';
  if (select homepage_collection from public.projects where id = 'p-draft') <> 'room_to_grow' then raise exception 'editor moved a published listing'; end if;
  update public.projects set homepage_collection = 'closer_to_life' where id = 'p-draft2';
  if (select homepage_collection from public.projects where id = 'p-draft2') <> 'closer_to_life' then raise exception 'editor could not set a draft''s collection'; end if;
  perform set_config('request.jwt.claim.sub', adm::text, true);
  update public.homepage_collections set write_up = 'A new line.' where key = 'long_view';
  update public.projects set homepage_collection = 'long_view' where id = 'p-draft';
  if (select write_up from public.homepage_collections where key = 'long_view') <> 'A new line.' then raise exception 'admin could not edit a collection'; end if;
  if (select homepage_collection from public.projects where id = 'p-draft') <> 'long_view' then raise exception 'admin could not move a published listing'; end if;
  if (select updated_by from public.homepage_collections where key = 'long_view') <> adm then raise exception 'updated_by'; end if;
  raise notice 'ok visitors read collections, only a Super Admin edits them or moves a published home, editors set drafts';
end $$;
reset role;
do $$ begin raise notice 'ALL PASSED'; end $$;
