-- BL-030 tests. Run on a scratch database after brochure_possession_stub.sql and the BL-030 migration. Ends with ALL PASSED.
\set ON_ERROR_STOP on
create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', msg; end if; raise notice 'ok %', msg; end $$;
create or replace function pg_temp.fails(stmt text, msg text, needle text default null) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then
    if needle is not null and position(needle in sqlerrm) = 0 then raise exception 'FAILED: % (wrong error: %)', msg, sqlerrm; end if;
    raise notice 'ok %', msg; return; end;
  raise exception 'FAILED: % (no error)', msg;
end $$;

-- ---------- Possession: what the migration did with older values ----------
select pg_temp.ok((select possession_status = 'expected' and possession_year = 2028 and possession_month = 12 and possession_quarter is null and possession_review is null from projects where id = 'p01'),
  '"Possession Dec 2028" becomes expected, Dec 2028');
select pg_temp.ok((select possession_status is null and possession_review like '%Occupancy certificate received%' from projects where id = 'p02'),
  '"Occupancy certificate received" is flagged for review, never guessed as ready');
select pg_temp.ok((select possession_status = 'not_applicable' and possession_review is null from projects where id = 'p04'),
  'an empty plot becomes not applicable, as the site already showed');
select pg_temp.ok((select possession_status is null and possession_review = 'No possession was stated. Choose a status.' from projects where id = 'qa'),
  'a listing with no possession is flagged for review');
select pg_temp.ok((select bool_and(possession_status is null and possession_review is not null) from projects where id in ('odd1', 'odd2', 'odd3')),
  'unusual text ("December", "by Q3", "Ready") is flagged, not parsed');
select pg_temp.ok((select possession_status = 'expected' and possession_year = 2027 and possession_month = 3 from projects where id = 'plot2'),
  'a plot with a stated date keeps it');
select pg_temp.ok((select possession = 'Occupancy certificate received' from projects where id = 'p02'), 'the older text is kept for reference');
select pg_temp.ok((select count(*) = 0 from projects where possession_status = 'ready'), 'nothing became ready to move by itself');

-- ---------- Possession: the rules ----------
select pg_temp.fails($$update projects set possession_status = 'expected' where id = 'qa'$$, 'expected needs a year', 'expected possession year');
select pg_temp.fails($$update projects set possession_status = 'expected', possession_year = 2029, possession_month = 3, possession_quarter = 1 where id = 'qa'$$,
  'not both a month and a quarter', 'not both');
select pg_temp.fails($$update projects set possession_status = 'expected', possession_year = 2029, possession_month = 13 where id = 'qa'$$, 'month 13 refused');
select pg_temp.fails($$update projects set possession_status = 'expected', possession_year = 2029, possession_quarter = 5 where id = 'qa'$$, 'quarter 5 refused');
select pg_temp.fails($$update projects set possession_status = 'ready', possession_year = 2029 where id = 'qa'$$, 'ready takes no date', 'Only an expected');
select pg_temp.fails($$update projects set possession_status = 'not_applicable' where id = 'qa'$$, 'not applicable only for plots', 'only for plots');
select pg_temp.fails($$update projects set home_type = 'villa' where id = 'p04'$$, 'a plot set to not applicable cannot quietly become a villa', 'only for plots');
select pg_temp.fails($$update projects set possession_status = 'soon' where id = 'qa'$$, 'unknown status refused');
update projects set possession_status = 'expected', possession_year = 2030, possession_quarter = 2 where id = 'qa';
select pg_temp.ok((select possession_review is null and possession_quarter = 2 from projects where id = 'qa'), 'choosing a status clears the review flag; a quarter is allowed');
update projects set possession_status = 'expected', possession_year = 2031, possession_quarter = null where id = 'qa';
select pg_temp.ok((select possession_year = 2031 and possession_month is null and possession_quarter is null from projects where id = 'qa'), 'a year on its own is allowed');
update projects set possession_status = 'tbc', possession_year = null where id = 'odd1';
select pg_temp.ok((select possession_status = 'tbc' and possession_review is null from projects where id = 'odd1'), 'to be confirmed clears the flag');
update projects set name = 'Odd text two, renamed' where id = 'odd2';
select pg_temp.ok((select possession_review is not null from projects where id = 'odd2'), 'an unrelated edit keeps the review flag');

-- A proposed change applies the possession as one group, so a month can be cleared
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'admin@example.org'),
  ('00000000-0000-0000-0000-0000000000b1', 'buyer@example.org');
insert into user_roles values ('00000000-0000-0000-0000-0000000000a1', 'admin');
insert into project_changes (id, project_id, proposed) values
  ('00000000-0000-0000-0000-00000000c001', 'p01', '{"possession_status":"expected","possession_year":"2029","possession_quarter":"1","possession_month":""}'),
  ('00000000-0000-0000-0000-00000000c002', 'p07', '{"checked_on":"2026-12-20"}');
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select review_project_change('00000000-0000-0000-0000-00000000c001', true);
select review_project_change('00000000-0000-0000-0000-00000000c002', true);
reset request.jwt.claim.sub;
select pg_temp.ok((select possession_year = 2029 and possession_quarter = 1 and possession_month is null from projects where id = 'p01'),
  'an approved change replaces the month with a quarter');
select pg_temp.ok((select possession_status = 'expected' and possession_year = 2029 and possession_month = 12 from projects where id = 'p07'),
  'a change without possession leaves it as it was');

-- ---------- Brochures ----------
select pg_temp.ok((select not public from storage.buckets where id = 'listing-brochures'), 'the brochure bucket is private');
select pg_temp.ok((select public from storage.buckets where id = 'listing-images'), 'floor plans and photos stay public');
select pg_temp.ok(not has_function_privilege('anon', 'public.brochure_request_start(text, text, uuid, text, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.brochure_request_start(text, text, uuid, text, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.brochure_request_finish(uuid, boolean, text, text, timestamptz)', 'execute'),
  'only the server can start or finish a request');

insert into listing_media (id, project_id, kind, path, file_name, bytes, review_state) values
  ('00000000-0000-0000-0000-00000000d001', 'p01', 'brochure', 'p01/a.pdf', 'Raintree brochure.pdf', 2400000, 'approved'),
  ('00000000-0000-0000-0000-00000000d002', 'p07', 'brochure', 'p07/b.pdf', 'Basavanagudi.pdf', 900000, 'pending'),
  ('00000000-0000-0000-0000-00000000d003', 'shut', 'brochure', 'shut/c.pdf', 'Shut.pdf', 900000, 'approved'),
  ('00000000-0000-0000-0000-00000000d004', 'p01', 'floor_plan', 'p01/fp.webp', null, null, 'approved');
set role service_role;
select pg_temp.ok((select brochure_request_start('p07', 'a@example.org') ->> 'status' = 'no_brochure'), 'an unapproved brochure cannot be requested');
select pg_temp.ok((select brochure_request_start('p04', 'a@example.org') ->> 'status' = 'no_brochure'), 'a home with no brochure cannot be requested');
select pg_temp.ok((select brochure_request_start('qa', 'a@example.org') ->> 'status' = 'no_brochure'), 'an unpublished home cannot be requested');
select pg_temp.ok((select brochure_request_start('shut', 'a@example.org') ->> 'status' = 'no_brochure'), 'a home not taking enquiries cannot be requested');
select pg_temp.ok((select brochure_request_start('p01', 'not an email') ->> 'status' = 'bad_email'), 'a wrong address is refused');
create temp table r1 as select brochure_request_start('p01', '  Guest@Example.ORG ', '00000000-0000-0000-0000-0000000000e1', 'iphash1') j;
select pg_temp.ok((select j ->> 'status' = 'ok' and j ->> 'path' = 'p01/a.pdf' and j ->> 'file_name' = 'Raintree brochure.pdf' and j ->> 'project_name' = 'Raintree Court' from r1),
  'a guest with only an email gets the approved brochure to send');
select pg_temp.ok((select b.user_id is null and b.contact_name is null and b.contact_phone is null and b.contact_channel = 'email'
    and b.payload ->> 'email' = 'guest@example.org' and b.payload ->> 'intent' = 'brochure_request' and b.project_id = 'p01'
    and b.consent_version = 'brochure-1' and b.payload ->> 'consent_scope' like '%no calls, follow-up or marketing%'
  from briefs b where b.ref = (select j ->> 'ref' from r1)),
  'the request is a brief against the home and the email, with no name, mobile or marketing consent');
select pg_temp.ok((select count(*) = 0 from outbox), 'a brochure request does not go to the CRM queue');
select pg_temp.ok((select brochure_request_start('p01', 'guest@example.org', '00000000-0000-0000-0000-0000000000e1') ->> 'status' = 'sending'),
  'the same request again answers what happened the first time');
select pg_temp.ok((select brochure_request_start('p01', 'guest@example.org') ->> 'status' = 'sending'), 'a second tap while sending does not send twice');
select brochure_request_finish((select (j ->> 'delivery')::uuid from r1), true, 'msg_1', null, now() + interval '7 days');
select pg_temp.ok((select state = 'sent' and provider_id = 'msg_1' and link_expires_at > now() from brochure_deliveries where id = (select (j ->> 'delivery')::uuid from r1)),
  'a successful send is recorded');
select pg_temp.ok((select brochure_request_start('p01', 'GUEST@example.org') ->> 'status' = 'already_sent'), 'no second copy to the same address within a day');
select brochure_request_finish((select (j ->> 'delivery')::uuid from r1), false, null, 'late failure');
select pg_temp.ok((select state = 'sent' from brochure_deliveries where id = (select (j ->> 'delivery')::uuid from r1)), 'a finished attempt cannot be rewritten');

-- A failed send can be tried again, on the same brief
create temp table r2 as select brochure_request_start('p01', 'other@example.org', null, 'iphash2') j;
select brochure_request_finish((select (j ->> 'delivery')::uuid from r2), false, null, 'provider refused');
create temp table r3 as select brochure_request_start('p01', 'other@example.org', null, 'iphash2') j;
select pg_temp.ok((select j ->> 'status' = 'ok' and j ->> 'ref' = (select j ->> 'ref' from r2) from r3), 'after a failure a retry sends again, on the same brief');
select pg_temp.ok((select count(*) = 1 from briefs where payload ->> 'email' = 'other@example.org'), 'one brief per address and home per day');
select brochure_request_finish((select (j ->> 'delivery')::uuid from r3), false, null, 'provider refused');

-- Limits
do $$ begin for i in 1..3 loop
  perform brochure_request_finish((brochure_request_start('p01', 'other@example.org') ->> 'delivery')::uuid, false, null, 'x');
end loop; end $$;
select pg_temp.ok((select brochure_request_start('p01', 'other@example.org') ->> 'status' = 'rate_limited'), 'five attempts an hour per address');
do $$ begin for i in 1..8 loop
  perform brochure_request_finish((brochure_request_start('p01', 'n' || i || '@example.org', null, 'iphash3') ->> 'delivery')::uuid, true, 'm', null, now());
end loop; end $$;
select brochure_request_start('p01', 'n9@example.org', null, 'iphash3');
select pg_temp.ok((select brochure_request_start('p01', 'n10@example.org', null, 'iphash3') ->> 'status' = 'ok'), 'the tenth from one network is allowed');
select pg_temp.ok((select brochure_request_start('p01', 'n11@example.org', null, 'iphash3') ->> 'status' = 'rate_limited'), 'the eleventh from one network in an hour is refused');
select pg_temp.ok((select brochure_request_start('p01', 'n11@example.org', null, 'iphash4') ->> 'status' = 'ok'), 'another network is not held up');
reset role;

-- A signed-in buyer's request is recorded against their account
set role service_role;
create temp table r4 as select brochure_request_start('p01', 'buyer@example.org', null, 'iphash5', '00000000-0000-0000-0000-0000000000b1') j;
create temp table r5 as select brochure_request_start('p01', 'x@example.org', null, 'iphash6', '00000000-0000-0000-0000-00000000ffff') j;
reset role;
select pg_temp.ok((select user_id = '00000000-0000-0000-0000-0000000000b1' from briefs where ref = (select j ->> 'ref' from r4)), 'a signed-in request carries the account');
select pg_temp.ok((select user_id is null from briefs where ref = (select j ->> 'ref' from r5)), 'an unknown account id is ignored');

-- Other enquiries still go to the CRM queue
insert into briefs (kind, project_id, payload, contact_channel, contact_name, contact_phone, consent_wording, user_id)
values ('general_enquiry', 'p01', '{"intent":"site_visit"}', 'phone', 'Asha', '+919800000000', 'ok', null);
select pg_temp.ok((select count(*) = 1 from outbox), 'other enquiries still go to the CRM queue');
select pg_temp.fails($$insert into briefs (kind, payload, contact_channel, consent_wording, user_id) values ('general_enquiry', '{"intent":"site_visit","email":"a@b.co"}', 'email', 'ok', null)$$,
  'other guest enquiries still need a name', 'briefs_has_person');

-- Staff read the delivery attempts; visitors cannot
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
set role authenticated;
select pg_temp.ok((select count(*) = 0 from brochure_deliveries), 'a buyer cannot read delivery attempts');
reset role;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
set role authenticated;
select pg_temp.ok((select count(*) > 0 from brochure_deliveries), 'staff read delivery attempts');
reset role;
reset request.jwt.claim.sub;

do $$ begin raise notice 'ALL PASSED'; end $$;
