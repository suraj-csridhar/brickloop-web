-- Storage rule checks. Run against a real Supabase project only, inside a transaction that
-- is rolled back, after rls_test.sql has created the test people (see supabase/README.md).
select t.act('00000000-0000-0000-0000-000000000001');
insert into storage.objects (bucket_id, name) values ('brief-files', '00000000-0000-0000-0000-000000000001/survey.pdf');
select t.fails($$insert into storage.objects (bucket_id, name) values ('brief-files', '00000000-0000-0000-0000-000000000002/x.pdf')$$,
  'buyer writes into another person''s folder');
select t.fails($$insert into storage.objects (bucket_id, name) values ('listing-images', 'live-one/cover.webp')$$,
  'buyer uploads a listing picture');
select t.ok((select count(*) from storage.objects where bucket_id = 'brief-files') = 1, 'buyer sees own file');
select t.act('00000000-0000-0000-0000-000000000002');
select t.ok((select count(*) from storage.objects where bucket_id = 'brief-files') = 0, 'buyer 2 cannot see buyer 1 files');
select t.act(null);
select t.ok((select count(*) from storage.objects) = 0, 'anon lists no files');
select t.act('00000000-0000-0000-0000-00000000000c');
insert into storage.objects (bucket_id, name) values ('listing-images', 'live-one/cover.webp');
select t.ok((select count(*) from storage.objects where bucket_id = 'brief-files') = 0, 'listings editor cannot see brief files');
select t.act('00000000-0000-0000-0000-00000000000a');
select t.ok((select count(*) from storage.objects where bucket_id = 'brief-files') = 1, 'admin can see brief files');
reset role;
select 'STORAGE PASSED' as result;
