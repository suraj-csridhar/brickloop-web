-- Run only as a transaction. A generated project is never visible outside this session.
begin;
do $$
declare
  staff uuid := (select user_id from public.user_roles where role='admin' limit 1);
  pid text := 'qa-' || gen_random_uuid()::text;
  ver timestamptz;
  proposal uuid;
begin
  if staff is null then raise exception 'Missing test admin'; end if;
  perform set_config('request.jwt.claim.sub',staff::text,true);
  set local role authenticated;
  insert into public.projects(id,name,developer,locality,micro_market,home_type,is_sample,listing_state,sales_stage,accepts_enquiries)
  values(pid,'Inventory QA','Fixture','Test','East Bengaluru','apartment',false,'draft','new_launch',true) returning updated_at into ver;
  set local role anon;
  if exists(select id from public.projects where id=pid) then raise exception 'Draft visible'; end if;
  set local role authenticated;
  begin
    perform public.transition_listing(pid,'published',ver);
    raise exception 'Skipped review';
  exception when raise_exception then if sqlerrm not like 'Invalid listing%' and sqlerrm not like 'a listing needs%' then raise; end if; end;
  begin
    perform public.transition_listing(pid,'in_review',ver);
    raise exception 'Missing evidence allowed';
  exception when raise_exception then if sqlerrm not like 'Add a source%' then raise; end if; end;
  update public.projects set name='Updated fixture',checked_on=current_date,sources='["https://example.org/fixture"]' where id=pid;
  begin
    perform public.transition_listing(pid,'in_review',ver);
    raise exception 'Stale action accepted';
  exception when raise_exception then if sqlerrm not like 'Listing changed%' then raise; end if; end;
  perform public.set_listing_state(pid,'in_review');
  set local role anon;
  if exists(select id from public.projects where id=pid) then raise exception 'Review visible'; end if;
  set local role authenticated;
  perform public.set_listing_state(pid,'draft');
  perform public.set_listing_state(pid,'in_review');
  perform public.set_listing_state(pid,'published');
  set local role anon;
  if not exists(select id from public.projects where id=pid and name='Updated fixture') then raise exception 'Published missing'; end if;
  set local role authenticated;
  insert into public.project_changes(project_id,proposed) values(pid,'{"price_label":"Fixture price"}') returning id into proposal;
  perform public.review_project_change(proposal,true);
  if not exists(select 1 from public.projects where id=pid and price_label='Fixture price') then raise exception 'Change missing'; end if;
  begin
    perform public.set_listing_state(pid,'delisted','   ');
    raise exception 'Blank reason accepted';
  exception when raise_exception then if sqlerrm not like 'A reason%' then raise; end if; end;
  perform public.set_listing_state(pid,'delisted','QA withdrawal');
  if not exists(select 1 from public.projects where id=pid and not accepts_enquiries and not eoi_open and delist_reason='QA withdrawal') then raise exception 'Delist failed'; end if;
  set local role anon;
  if exists(select id from public.projects where id=pid) then raise exception 'Delisted still visible'; end if;
  set local role authenticated;
  perform public.set_listing_state(pid,'draft');
  update public.projects set accepts_enquiries=true where id=pid;
  perform public.set_listing_state(pid,'in_review');
  perform public.set_listing_state(pid,'published');
  if not exists(select 1 from public.projects where id=pid and accepts_enquiries and delisted_at is null and delist_reason is null) then raise exception 'Relist failed'; end if;
  reset role;
end $$;
select 'inventory lifecycle passed' as result;
rollback;
