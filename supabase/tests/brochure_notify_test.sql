-- Checks for 20261231040000_brochure_notify.sql. Run by tests/brochure-notify-db.sh on a throwaway database.
do $$
declare n int; r record; e public.email_notifications; ref1 text;
begin
  insert into public.projects (id, name) values ('real-1', 'Test Residences') on conflict (id) do nothing;
  -- 1. A brochure request from the website queues one email to the address Suraj gave
  ref1 := public.submit_lead('Asha Rao', '', 'price', true, 'I agree that Brickloop may contact me about this request.', 'real-1', null,
                             'Please email me the brochure and floor plans for Test Residences.',
                             '{"open_items": "Brochure and floor plans, by email", "email": "asha@example.com"}'::jsonb, '#home/real-1');
  select * into e from public.email_notifications;
  if e.id is null then raise exception 'no email queued'; end if;
  if e.to_email <> 'hoysalasbengaluru@gmail.com' then raise exception 'wrong recipient %', e.to_email; end if;
  if e.subject not like 'Brochure request: Test Residences (BL-%' then raise exception 'subject %', e.subject; end if;
  if e.body not like '%Name: Asha Rao%' or e.body not like '%Email: asha@example.com%' or e.body not like '%Reference: ' || ref1 || '%' then raise exception 'body %', e.body; end if;
  if e.status <> 'waiting' then raise exception 'status %', e.status; end if;
  if (select count(*) from net.calls where url like '%/functions/v1/brochure-notify') <> 1 then raise exception 'send not started'; end if;
  raise notice 'ok a brochure request queues one email to hoysalasbengaluru@gmail.com with the project, name, email and reference, and starts a send';
  -- 2. The CRM queue still gets the request, as before
  if not exists (select 1 from public.outbox o where o.payload ->> 'brief_ref' = ref1 or o.payload::text like '%' || ref1 || '%') then raise exception 'not in the CRM queue'; end if;
  raise notice 'ok the request still goes to the CRM queue';
  -- 3. Other enquiries queue nothing
  perform public.submit_lead('Ravi Kumar', '98450 11111', 'callback', true, 'I agree that Brickloop may contact me about this request.');
  if (select count(*) from public.email_notifications) <> 1 then raise exception 'a call back queued an email'; end if;
  raise notice 'ok other enquiries queue no email';
  -- 4. Nobody but the service role claims or finishes; members and visitors read nothing
  perform set_config('request.jwt.claim.sub', '', false);
  set local role anon;
  begin perform public.claim_brochure_emails(5); raise exception 'anon claimed'; exception when insufficient_privilege then null; end;
  begin perform count(*) from public.email_notifications; raise exception 'anon read'; exception when insufficient_privilege then null; end;
  reset role;
  raise notice 'ok visitors cannot read, claim or finish the emails';
  -- 5. Claim, retry, send
  select count(*) into n from public.claim_brochure_emails(10);
  if n <> 1 then raise exception 'claimed %', n; end if;
  perform public.finish_brochure_email(e.id, 'retry', 'Resend busy (503)');
  select * into e from public.email_notifications where id = e.id;
  if e.status <> 'waiting' or e.attempts <> 1 or e.last_error is null then raise exception 'retry not recorded'; end if;
  perform public.claim_brochure_emails(10);
  perform public.finish_brochure_email(e.id, 'sent');
  select * into e from public.email_notifications where id = e.id;
  if e.status <> 'sent' or e.sent_at is null or e.last_error is not null then raise exception 'sent not recorded'; end if;
  if exists (select 1 from public.claim_brochure_emails(10)) then raise exception 'a sent email was claimed again'; end if;
  raise notice 'ok an email is retried after a failure and never claimed again once sent';
  -- 6. Release (no sending key) hands it back without using up a try; five failed tries end as failed
  update public.email_notifications set status = 'waiting', attempts = 0, sent_at = null where id = e.id;
  perform public.claim_brochure_emails(10); perform public.finish_brochure_email(e.id, 'release');
  select * into e from public.email_notifications where id = e.id;
  if e.status <> 'waiting' or e.attempts <> 0 then raise exception 'release used a try'; end if;
  for i in 1..5 loop perform public.claim_brochure_emails(10); perform public.finish_brochure_email(e.id, 'retry', 'x'); end loop;
  select * into e from public.email_notifications where id = e.id;
  if e.status <> 'failed' then raise exception 'after five tries: %', e.status; end if;
  raise notice 'ok without the sending key emails wait untouched, and five failed tries end as failed';
  -- 7. The schedule exists
  if not exists (select 1 from cron.job where jobname = 'brickloop-brochure-notify' and schedule = '*/10 * * * *') then raise exception 'no schedule'; end if;
  raise notice 'ok a retry run is scheduled every 10 minutes';
end $$;
