-- 29 Dec 2026: the listing journey for each role, run on the live definitions and undone at the end.
-- Creates throwaway users (qa-*@qa.invalid) and listings (qa-rb-*) inside one block that always ends with an
-- exception, so every change is rolled back: nothing is kept, nothing is sent to the CRM. The error message is the report.
-- Expected (29 Dec, live): admin creates, edits, sends and publishes; Content Manager and Sales create, edit and send,
-- and publishing is refused; a member cannot create; the Super Admin publishes what the others sent; a Content Manager
-- proposes a change to a published home and the Super Admin approves it.
do $qa$
declare
  res text := '';
  a uuid := gen_random_uuid(); cm uuid := gen_random_uuid(); sa uuid := gen_random_uuid(); mem uuid := gen_random_uuid();
  t timestamptz; ch uuid; q text;
begin
  insert into auth.users (id, email, aud, role) values (a,'qa-admin@qa.invalid','authenticated','authenticated'),(cm,'qa-cm@qa.invalid','authenticated','authenticated'),(sa,'qa-sales@qa.invalid','authenticated','authenticated'),(mem,'qa-member@qa.invalid','authenticated','authenticated');
  insert into public.user_roles (user_id, role) values (a,'admin'),(cm,'listings_editor'),(sa,'advisor') on conflict do nothing;
  perform set_config('role','authenticated',true);
  for who in 1..4 loop
    declare u uuid := (array[a,cm,sa,mem])[who]; nm text := (array['admin','cm','sales','member'])[who]; pid text := 'qa-rb-' || nm;
    begin
      perform set_config('request.jwt.claims', json_build_object('sub',u,'role','authenticated')::text, true);
      begin
        insert into public.projects (id,name,developer,locality,micro_market,home_type,sales_stage,checked_on,sources,amenities,specifications,is_sample,accepts_enquiries,eoi_open,featured,listing_state)
        values (pid,'QA RB '||nm,'QA Rollback Builder','Hebbal','North Bengaluru','apartment','new_launch','2026-12-28','["https://example.org/qa"]','[]','[]',false,true,false,false,'draft');
        select updated_at into t from public.projects where id = pid;
        res := res || nm || ': create ok; ';
        update public.projects set price_label = '₹1 Cr' where id = pid and updated_at = t;
        if not found then res := res || nm || ': edit NOT applied; '; else res := res || nm || ': edit ok; '; end if;
        select updated_at into t from public.projects where id = pid;
        perform public.transition_listing(pid, 'in_review', t, null);
        res := res || nm || ': send ok; ';
        select updated_at into t from public.projects where id = pid;
        begin perform public.transition_listing(pid, 'published', t, null); res := res || nm || ': publish ok; ';
        exception when others then res := res || nm || ': publish refused (' || sqlerrm || '); '; end;
      exception when others then res := res || nm || ': refused (' || sqlerrm || '); ';
      end;
    end;
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
  for q in select id from public.projects where id in ('qa-rb-cm','qa-rb-sales') loop
    select updated_at into t from public.projects where id = q;
    begin perform public.transition_listing(q, 'published', t, null); res := res || 'admin publishes ' || q || ' ok; ';
    exception when others then res := res || 'admin publish ' || q || ' refused (' || sqlerrm || '); '; end;
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub',cm,'role','authenticated')::text, true);
  begin
    insert into public.project_changes (project_id, proposed, reason, submitted_by, state) values ('qa-rb-cm', '{"price_label":"₹1.1 Cr"}', 'QA', cm, 'submitted') returning id into ch;
    res := res || 'cm proposes change ok; ';
  exception when others then res := res || 'cm propose refused (' || sqlerrm || '); '; end;
  perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
  begin perform public.review_project_change(ch, true); res := res || 'admin approves change ok; ';
  exception when others then res := res || 'admin approve change refused (' || sqlerrm || '); '; end;
  res := res || 'final: ' || (select string_agg(id || '=' || listing_state || coalesce(' ' || price_label, ''), ', ') from public.projects where id like 'qa-rb-%');
  raise exception 'QA RESULTS (all rolled back): %', res;
end $qa$;
