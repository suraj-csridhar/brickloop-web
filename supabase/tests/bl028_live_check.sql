-- BL-028 live check. Runs as one DO block that always ends with an error, so Postgres rolls back everything it did:
-- test accounts, the test listing, testimonial, change request and enquiry are never kept.
-- Run it on the Brickloop project only after the BL-028 migration is applied. The error message lists each check:
-- "ok ..." passed, "FAIL ..." did not.
do $bltest$
declare r text := ''; t text; t2 text; v uuid; n int; p jsonb; s1 uuid; c1 uuid; b1 uuid;
  u_admin uuid; u_admin2 uuid := '0b028000-0000-4000-8000-000000000006'; u_cm uuid := '0b028000-0000-4000-8000-000000000002';
  u_sales uuid := '0b028000-0000-4000-8000-000000000003'; u_mem uuid := '0b028000-0000-4000-8000-000000000004'; u_gone uuid := '0b028000-0000-4000-8000-000000000005';
begin
  -- users
  insert into auth.users (id, email, aud, role, email_confirmed_at) values
    (u_admin2, 'qa-bl028-admin2@example.invalid', 'authenticated', 'authenticated', now()),
    (u_cm, 'qa-bl028-cm@example.invalid', 'authenticated', 'authenticated', now()),
    (u_sales, 'qa-bl028-sales@example.invalid', 'authenticated', 'authenticated', now()),
    (u_mem, 'qa-bl028-member@example.invalid', 'authenticated', 'authenticated', now()),
    (u_gone, 'qa-bl028-gone@example.invalid', 'authenticated', 'authenticated', now());
  insert into public.user_roles (user_id, role) values (u_cm, 'listings_editor'), (u_sales, 'advisor'), (u_gone, 'advisor')
    on conflict do nothing;
  insert into public.user_deactivations (user_id, reason) values (u_gone, 'QA');
  select user_id into u_admin from public.user_roles where role = 'admin' limit 1;

  -- 1. Sales = Content Manager
  perform set_config('request.jwt.claims', json_build_object('sub', u_sales, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  if private.can_manage_media() then r := r || 'ok sales media; '; else r := r || 'FAIL sales media; '; end if;
  insert into public.client_stories (byline, quote, state, permission, consent_note, service, given_on, position)
    values ('QA BL-028 client', 'QA words', 'draft', true, 'QA consent by phone', 'home_search', current_date, 990) returning id into s1;
  r := r || 'ok sales drafts testimonial; ';
  perform set_config('request.jwt.claims', json_build_object('sub', u_mem, 'role', 'authenticated')::text, true);
  if not private.can_manage_media() then r := r || 'ok member no media; '; else r := r || 'FAIL member media; '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_gone, 'role', 'authenticated')::text, true);
  if not private.can_manage_media() then r := r || 'ok deactivated no media; '; else r := r || 'FAIL deactivated media; '; end if;

  -- 2. Listing lifecycle with reasons (sample record, never published publicly outside this rolled-back block)
  perform set_config('request.jwt.claims', json_build_object('sub', u_cm, 'role', 'authenticated')::text, true);
  insert into public.projects (id, name, developer, locality, micro_market, home_type, is_sample, listing_state) values ('qa-bl028', 'QA BL-028 test home', 'QA Developer', 'Hebbal', 'North Bengaluru', 'apartment', true, 'draft');
  update public.projects set review_note = 'sneaky', submitted_by = u_mem where id = 'qa-bl028';
  select review_note, submitted_by into t, v from public.projects where id = 'qa-bl028';
  if t is null and v is null then r := r || 'ok review fields not writable; '; else r := r || 'FAIL review fields writable; '; end if;
  perform public.set_listing_state('qa-bl028', 'in_review', null);
  select submitted_by into v from public.projects where id = 'qa-bl028';
  if v = u_cm then r := r || 'ok submitted_by; '; else r := r || 'FAIL submitted_by; '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  begin perform public.set_listing_state('qa-bl028', 'draft', null); r := r || 'FAIL return without reason; ';
  exception when others then r := r || case when sqlerrm ~ 'needs correcting' then 'ok return needs reason; ' else 'FAIL ' || sqlerrm || '; ' end; end;
  perform public.set_listing_state('qa-bl028', 'draft', 'QA: add the RERA number');
  select review_note, reviewed_by into t, v from public.projects where id = 'qa-bl028';
  if t = 'QA: add the RERA number' and v = u_admin then r := r || 'ok returned with reason; '; else r := r || 'FAIL return note; '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_sales, 'role', 'authenticated')::text, true);
  perform public.set_listing_state('qa-bl028', 'in_review', null);
  select review_note, submitted_by into t, v from public.projects where id = 'qa-bl028';
  if t is null and v = u_sales then r := r || 'ok resubmit by sales clears note; '; else r := r || 'FAIL resubmit; '; end if;
  perform public.set_listing_state('qa-bl028', 'draft', null);
  r := r || 'ok submitter takes back without reason; ';
  perform public.set_listing_state('qa-bl028', 'in_review', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform public.set_listing_state('qa-bl028', 'published', null);
  update public.projects set featured = true, featured_order = 5 where id = 'qa-bl028';
  select reviewed_by into v from public.projects where id = 'qa-bl028';
  if v = u_admin then r := r || 'ok approved_by recorded; '; else r := r || 'FAIL approver; '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_cm, 'role', 'authenticated')::text, true);
  begin perform public.set_listing_state('qa-bl028', 'draft', 'QA'); r := r || 'FAIL cm unpublished; ';
  exception when others then r := r || case when sqlerrm ~ 'Super Admin can unpublish' then 'ok cm cannot unpublish; ' else 'FAIL ' || sqlerrm || '; ' end; end;
  begin update public.projects set listing_state = 'draft', review_note = 'x' where id = 'qa-bl028';
    if found then r := r || 'FAIL cm direct unpublish; '; else r := r || 'ok cm direct unpublish blocked by row rules; '; end if;
  exception when others then r := r || 'ok cm direct unpublish refused; '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  begin perform public.set_listing_state('qa-bl028', 'draft', null); r := r || 'FAIL unpublish without reason; ';
  exception when others then r := r || case when sqlerrm ~ 'reason is needed to unpublish' then 'ok unpublish needs reason; ' else 'FAIL ' || sqlerrm || '; ' end; end;
  perform public.set_listing_state('qa-bl028', 'draft', 'QA: price sheet out of date');
  select listing_state::text || '|' || featured::text || '|' || coalesce(review_note, '') into t from public.projects where id = 'qa-bl028';
  if t = 'draft|false|QA: price sheet out of date' then r := r || 'ok unpublished, unfeatured, reason kept; '; else r := r || 'FAIL unpublish: ' || t || '; '; end if;
  perform set_config('role', 'none', true);
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  if not exists (select 1 from public.projects where id = 'qa-bl028') then r := r || 'ok visitors cannot see unpublished; '; else r := r || 'FAIL visitor sees; '; end if;
  perform set_config('role', 'none', true);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform public.set_listing_state('qa-bl028', 'in_review', null);
  perform public.set_listing_state('qa-bl028', 'published', null);
  perform public.set_listing_state('qa-bl028', 'delisted', 'QA sold out');
  perform public.set_listing_state('qa-bl028', 'draft', null);
  r := r || 'ok republish, delist, restore; ';
  select count(*) into n from public.audit_log where table_name = 'projects' and row_id = 'qa-bl028';
  r := r || 'audit rows for test listing ' || n || '; ';

  -- 3. Change request rejection reason
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform public.set_listing_state('qa-bl028', 'in_review', null);
  perform public.set_listing_state('qa-bl028', 'published', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_cm, 'role', 'authenticated')::text, true);
  insert into public.project_changes (project_id, proposed, reason) values ('qa-bl028', '{"price_label":"QA price"}', 'QA') returning id into c1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  begin perform public.review_project_change(c1, false); r := r || 'FAIL reject without reason; ';
  exception when others then r := r || case when sqlerrm ~ 'Say why' then 'ok reject needs reason; ' else 'FAIL ' || sqlerrm || '; ' end; end;
  perform public.review_project_change(c1, false, 'QA: no source');
  select review_note into t from public.project_changes where id = c1;
  if t = 'QA: no source' then r := r || 'ok reject reason kept; '; else r := r || 'FAIL reject note; '; end if;

  -- 4. Testimonial return with reason, four-eyes unchanged
  perform set_config('request.jwt.claims', json_build_object('sub', u_sales, 'role', 'authenticated')::text, true);
  update public.client_stories set state = 'review' where id = s1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  begin update public.client_stories set state = 'draft' where id = s1; r := r || 'FAIL testimonial return without reason; ';
  exception when others then r := r || case when sqlerrm ~ 'needs correcting' then 'ok testimonial return needs reason; ' else 'FAIL ' || sqlerrm || '; ' end; end;
  update public.client_stories set state = 'draft', review_note = 'QA: check the name spelling' where id = s1;
  select review_note into t from public.client_stories where id = s1;
  if t = 'QA: check the name spelling' then r := r || 'ok testimonial reason kept; '; else r := r || 'FAIL testimonial note; '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_cm, 'role', 'authenticated')::text, true);
  update public.client_stories set quote = 'QA words, corrected' where id = s1;
  update public.client_stories set state = 'review' where id = s1;
  select review_note into t from public.client_stories where id = s1;
  if t is null then r := r || 'ok resubmit clears testimonial note; '; else r := r || 'FAIL testimonial resubmit; '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  update public.client_stories set state = 'published' where id = s1;
  r := r || 'ok super admin publishes a content manager testimonial; ';
  update public.client_stories set state = 'draft' where id = s1;
  update public.client_stories set quote = 'QA edited by admin' where id = s1;
  update public.client_stories set state = 'review' where id = s1;
  begin update public.client_stories set state = 'published' where id = s1; r := r || 'FAIL self publish allowed; ';
  exception when others then r := r || case when sqlerrm ~ 'different approver' then 'ok four-eyes kept for own edits; ' else 'FAIL ' || sqlerrm || '; ' end; end;
  update public.client_stories set state = 'draft' where id = s1;
  r := r || 'ok editor takes back own testimonial without reason; ';
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin2, 'role', 'authenticated')::text, true);

  -- 5. Inbox email and assignment
  perform set_config('role', 'none', true);
  select jsonb_object_agg(k, 'QA') into p from unnest(public.brief_required_keys('general_enquiry')) k;
  insert into public.briefs (user_id, kind, contact_channel, payload, source) values (u_mem, 'general_enquiry', 'email', coalesce(p, '{}'::jsonb), 'qa') returning id into b1;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  select email, phone into t, t2 from public.advisor_inbox where id = b1;
  if t = 'qa-bl028-member@example.invalid' and t2 is null then r := r || 'ok email-only enquiry shows email; '; else r := r || 'FAIL inbox email ' || coalesce(t, 'null') || '; '; end if;
  perform public.assign_enquiry(b1, u_cm);
  r := r || 'ok assign to content manager; ';
  perform set_config('request.jwt.claims', json_build_object('sub', u_sales, 'role', 'authenticated')::text, true);
  if not exists (select 1 from public.advisor_inbox where id = b1) then r := r || 'ok unassigned sales cannot see; '; else r := r || 'FAIL sales sees other; '; end if;
  if private.contact_email(u_mem) is null then r := r || 'ok email hidden from unassigned; '; else r := r || 'FAIL email leak; '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_cm, 'role', 'authenticated')::text, true);
  select email into t from public.advisor_inbox where id = b1;
  if t = 'qa-bl028-member@example.invalid' then r := r || 'ok assigned content manager sees email; '; else r := r || 'FAIL cm email; '; end if;
  perform public.set_brief_status(b1, 'in_review', 'QA', false);
  r := r || 'ok assigned content manager updates status; ';
  perform set_config('request.jwt.claims', json_build_object('sub', u_sales, 'role', 'authenticated')::text, true);
  begin perform public.set_brief_status(b1, 'closed', 'QA', false); r := r || 'FAIL unassigned status; ';
  exception when others then r := r || 'ok unassigned cannot update; '; end;
  begin perform public.grant_role(u_sales, 'admin'); r := r || 'FAIL self elevate; ';
  exception when others then r := r || 'ok no self elevation; '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_mem, 'role', 'authenticated')::text, true);
  select count(*) into n from public.advisor_inbox where user_id is distinct from u_mem;
  if n = 0 then r := r || 'ok member sees only own; '; else r := r || 'FAIL member sees ' || n || '; '; end if;
  if private.contact_email(u_cm) is null then r := r || 'ok member cannot read staff email; '; else r := r || 'FAIL; '; end if;
  raise exception 'BLTEST DONE (rolled back): %', r;
end $bltest$;
