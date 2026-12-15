-- Security tests for the phase 1 schema. Run locally against Postgres with supabase_stub.sql
-- and the migration applied. Every check raises on failure; the script ends with ALL PASSED.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

create schema t;
create function t.act(uid uuid) returns void language plpgsql as $$
begin
  if uid is null then
    perform set_config('request.jwt.claim.sub', '', false);
    perform set_config('request.jwt.claim.role', 'anon', false);
    execute 'set role anon';
  else
    perform set_config('request.jwt.claim.sub', uid::text, false);
    perform set_config('request.jwt.claim.role', 'authenticated', false);
    execute 'set role authenticated';
  end if;
end $$;
create function t.fails(q text, label text) returns void language plpgsql as $$
begin
  begin
    execute q;
  exception when others then
    return;
  end;
  raise exception 'FAIL (should have been refused): %', label;
end $$;
create function t.ok(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', label; end if;
end $$;
grant usage on schema t to anon, authenticated;
grant execute on all functions in schema t to anon, authenticated;

-- People
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'advisor@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'editor@example.test'),
  ('00000000-0000-0000-0000-000000000001', 'buyer1@example.test'),
  ('00000000-0000-0000-0000-000000000002', 'buyer2@example.test');
insert into public.user_roles (user_id, role) values
  ('00000000-0000-0000-0000-00000000000a', 'admin'),
  ('00000000-0000-0000-0000-00000000000b', 'advisor'),
  ('00000000-0000-0000-0000-00000000000c', 'listings_editor');
update public.profiles set full_name = 'Buyer One', phone = '+91 98450 00001'
 where id = '00000000-0000-0000-0000-000000000001';

select t.ok((select count(*) from public.user_roles where role = 'member') = 5, 'every sign-up gets the member role');

-- Listings: an editor drafts, cannot publish
select t.act('00000000-0000-0000-0000-00000000000c');
insert into public.projects (id, name, developer, locality, micro_market, home_type)
values ('draft-one', 'Draft One', 'Dev', 'Hebbal', 'North Bengaluru', 'apartment');
select t.fails($$update public.projects set listing_state = 'published' where id = 'draft-one'$$, 'editor publishes');
select t.fails($$select public.set_listing_state('draft-one', 'published')$$, 'editor publishes via action');
select public.set_listing_state('draft-one', 'in_review');

-- Admin lists and delists directly
select t.act('00000000-0000-0000-0000-00000000000a');
select t.fails($$insert into public.projects (id, name, developer, locality, micro_market, home_type, listing_state)
  values ('no-sources', 'No Sources', 'Dev', 'Hebbal', 'North Bengaluru', 'apartment', 'published')$$,
  'publish without sources or checked-on date');
insert into public.projects (id, name, developer, locality, micro_market, home_type, listing_state,
  sources, checked_on, eoi_open, eoi_route, price_label)
values ('live-one', 'Live One', 'Dev', 'Hebbal', 'North Bengaluru', 'apartment', 'published',
  '["https://rera.karnataka.gov.in/"]', '2026-12-15', true, 'Refundable EOI', '₹1.2 Cr'),
       ('live-two', 'Live Two', 'Dev', 'Whitefield', 'East Bengaluru', 'villa', 'published',
  '["https://example.test/brochure"]', '2026-12-15', false, null, '₹3 Cr');
select t.ok((select published_by from public.projects where id = 'live-one') = '00000000-0000-0000-0000-00000000000a',
  'publisher recorded');
select t.fails($$select public.set_listing_state('draft-one', 'published')$$, 'admin publishes a draft with no sources');

-- Anonymous visitors see published listings only
select t.act(null);
select t.ok((select count(*) from public.projects) = 2, 'anon sees only the two published listings');
select t.fails($$insert into public.briefs (kind, contact_channel, payload) values ('general_enquiry', 'email', '{"message":"hi"}')$$,
  'anon writes a brief');
select t.fails($$select * from public.outbox$$, 'anon reads the CRM queue');

-- A buyer submits briefs; staff fields they try to set are ignored
select t.act('00000000-0000-0000-0000-000000000001');
insert into public.briefs (kind, project_id, contact_channel, payload, status, assigned_advisor, source)
values ('second_opinion', 'live-one', 'whatsapp', '{"projects":["live-one","live-two"]}', 'closed',
        '00000000-0000-0000-0000-00000000000b', 'homes page');
select t.ok((select status = 'received' and assigned_advisor is null from public.briefs where kind = 'second_opinion'),
  'buyer cannot set status or advisor');
select t.fails($$insert into public.briefs (kind, contact_channel, payload) values ('landowner', 'phone', '{"locality":"Yelahanka"}')$$,
  'landowner brief missing required answers');
select t.fails($$insert into public.briefs (kind, contact_channel, payload) values ('second_opinion', 'phone', '{"projects":[]}')$$,
  'empty shortlist counts as missing');
insert into public.briefs (kind, contact_channel, payload)
values ('landowner', 'phone', '{"relationship":"owner","locality":"Yelahanka","extent":"3 acres","objective":"jd"}');
select t.fails($$insert into public.briefs (kind, user_id, contact_channel, payload)
  values ('general_enquiry', '00000000-0000-0000-0000-000000000002', 'email', '{"message":"x"}')$$, 'buyer files in another person''s name');
select t.fails($$update public.briefs set status = 'matched'$$, 'buyer edits status directly');
select t.fails($$select public.grant_role('00000000-0000-0000-0000-000000000001', 'admin')$$, 'buyer makes self admin');
select t.fails($$select public.claim_outbox(5)$$, 'buyer drains the CRM queue');
select t.fails($$insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-000000000001', 'admin')$$, 'buyer inserts a role');
select t.ok((select count(*) from public.outbox) = 0, 'buyer sees no CRM queue rows');
select t.ok((select count(*) from public.audit_log) = 0, 'buyer sees no audit log');

-- Shortlist is private to its owner
insert into public.shortlist_items (project_id) values ('live-one'), ('live-two');
select t.fails($$insert into public.shortlist_items (project_id) values ('draft-one')$$, 'shortlisting an unpublished project');

-- EOIs: register once, see status, withdraw
insert into public.eois (project_id, eoi_type, contact_channel, status) values ('live-one', '', 'phone', 'receipt_confirmed');
select t.ok((select status = 'registered' and eoi_type = 'Refundable EOI' from public.eois), 'EOI starts registered with the project route');
select t.fails($$insert into public.eois (project_id, eoi_type, contact_channel) values ('live-one', '', 'phone')$$, 'second active EOI');
select t.fails($$insert into public.eois (project_id, eoi_type, contact_channel) values ('live-two', '', 'phone')$$, 'EOI where none is offered');

-- Another buyer sees none of it
select t.act('00000000-0000-0000-0000-000000000002');
select t.ok((select count(*) from public.briefs) = 0, 'buyer 2 cannot see buyer 1 briefs');
select t.ok((select count(*) from public.eois) = 0, 'buyer 2 cannot see buyer 1 EOIs');
select t.ok((select count(*) from public.shortlist_items) = 0, 'buyer 2 cannot see buyer 1 shortlist');
select t.ok((select count(*) from public.profiles) = 1, 'buyer 2 sees only own profile');
select t.fails($$select public.withdraw_eoi((select id from public.eois limit 1))$$, 'buyer 2 withdraws buyer 1 EOI');

-- Advisor sees nothing until assigned
select t.act('00000000-0000-0000-0000-00000000000b');
select t.ok((select count(*) from public.advisor_inbox) = 0, 'unassigned advisor sees no enquiries');
select t.fails($$select public.assign_enquiry((select id from public.briefs limit 1), '00000000-0000-0000-0000-00000000000b')$$, 'advisor assigns self');

-- Admin sees the queue and assigns
select t.act('00000000-0000-0000-0000-00000000000a');
select t.ok((select count(*) from public.outbox where state = 'held') = 3, 'leads wait in the queue while delivery is held');
select t.ok((select o.payload ->> 'notes' from public.outbox o join public.briefs b on b.id = o.source_id where b.kind = 'landowner')
  not like '%Yelahanka%', 'confidential answers are not sent to the CRM');
select public.assign_enquiry(id, '00000000-0000-0000-0000-00000000000b') from public.briefs;
select public.assign_enquiry(id, '00000000-0000-0000-0000-00000000000b') from public.eois;

select t.act('00000000-0000-0000-0000-00000000000b');
select t.ok((select count(*) from public.advisor_inbox) = 3, 'assigned advisor sees the three enquiries');
select t.ok((select full_name from public.advisor_inbox where kind = 'eoi') = 'Buyer One', 'advisor sees the buyer contact');
select public.set_brief_status((select id from public.briefs where kind = 'second_opinion'), 'in_review', 'Looking at both', true);
select public.log_enquiry_event((select id from public.briefs where kind = 'landowner'), 'visit', 'Site visit Friday', false);
select public.set_eoi_status((select id from public.eois), 'sent_to_developer', 'sent', 'Sent to developer');

-- Buyer sees client-visible events only, then withdraws
select t.act('00000000-0000-0000-0000-000000000001');
select t.ok((select count(*) from public.enquiry_events) = 2, 'buyer sees the two client-visible updates only');
select public.withdraw_eoi((select id from public.eois), 'Plans changed');
select t.ok((select status = 'withdrawn' from public.eois), 'EOI withdrawn');

-- Delisting: no new enquiries or EOIs, existing records kept
select t.act('00000000-0000-0000-0000-00000000000a');
select public.set_listing_state('live-one', 'delisted', 'Sold out');
select t.ok((select not accepts_enquiries and not eoi_open and delisted_by is not null from public.projects where id = 'live-one'),
  'delisting closes enquiries and EOIs and records who did it');
select t.act('00000000-0000-0000-0000-000000000002');
select t.fails($$insert into public.briefs (kind, project_id, contact_channel, payload) values ('second_opinion', 'live-one', 'email', '{"projects":["live-one"]}')$$,
  'enquiry on a delisted project');
select t.fails($$insert into public.eois (project_id, eoi_type, contact_channel) values ('live-one', '', 'email')$$, 'EOI on a delisted project');
select t.ok((select count(*) from public.projects where id = 'live-one') = 0, 'delisted project hidden from discovery');
select t.act('00000000-0000-0000-0000-00000000000a');
select t.ok((select count(*) from public.briefs where project_id = 'live-one') = 1, 'existing brief kept after delisting');
select t.ok((select count(*) from public.eois where project_id = 'live-one') = 1, 'existing EOI kept after delisting');

-- Duplicates and retries
select t.act('00000000-0000-0000-0000-000000000001');
insert into public.briefs (kind, contact_channel, payload) values ('landowner', 'phone',
  '{"relationship":"owner","locality":"Yelahanka","extent":"3 acres","objective":"jd"}');
select t.act('00000000-0000-0000-0000-00000000000a');
select t.ok((select count(*) from public.outbox where state = 'duplicate' and duplicate_of is not null) = 1,
  'repeat landowner brief within a day is held as a duplicate');
select public.set_crm_delivery('on');
select public.retry_delivery((select id from public.outbox where state = 'duplicate'));
select t.ok((select count(*) from public.outbox where state = 'pending') = 1, 'admin releases a duplicate');
reset role;
select t.ok((select count(*) from public.claim_outbox(10)) = 1, 'delivery worker claims due rows');
select public.finish_outbox(id, 'uncertain', 'timeout') from public.outbox where state = 'sending';
select t.ok((select count(*) from public.outbox where state = 'uncertain') = 1, 'timeouts wait for an admin, not an automatic resend');

-- Listing change review
select t.act('00000000-0000-0000-0000-00000000000c');
insert into public.project_changes (project_id, proposed, reason)
values ('live-two', '{"price_label":"₹3.2 Cr","checked_on":"2026-12-16","availability":"6 units left"}', 'Developer price sheet');
select t.fails($$select public.review_project_change((select id from public.project_changes), true)$$, 'editor approves own change');
select t.act('00000000-0000-0000-0000-00000000000a');
select public.review_project_change((select id from public.project_changes), true);
select t.ok((select price_label = '₹3.2 Cr' and availability = '6 units left' from public.projects where id = 'live-two'), 'approved change applied');

-- Roles and audit
select t.fails($$select public.revoke_role('00000000-0000-0000-0000-00000000000a', 'admin')$$, 'removing the last admin');
select t.ok((select count(*) from public.audit_log where table_name = 'projects' and after ->> 'listing_state' = 'delisted') = 1,
  'delisting is in the audit log');
select t.ok((select count(*) from public.audit_log where table_name = 'briefs' and (after ? 'payload' or before ? 'payload')) = 0,
  'brief answers never enter the audit log');

reset role;
select 'ALL PASSED' as result;
