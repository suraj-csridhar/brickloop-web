-- 31 Dec 2026 (Suraj): "If a cx clicks and brochure is not available, we should show a message stating, it will be mailed to
-- his/her email on request, and then we get a notification for that in a email to hoysalasbengaluru@gmail.com".
-- The buyer's request itself is unchanged: submit_lead saves it as a `price` request with open_items
-- "Brochure and floor plans, by email" and it still goes to the CRM as before. This adds only the team email:
--   1. public.email_notifications: one row per email to send, readable by admins only, written only by this trigger.
--   2. A trigger on briefs that queues one email for each new brochure request, to the address in
--      settings.brochure_notify_email (set here to the address Suraj gave).
--   3. private functions the Edge Function brochure-notify calls with the service role to claim and finish emails.
--   4. A call to brochure-notify right after a request, and every 10 minutes for retries (pg_cron and pg_net, as crm-sync).
-- Sending needs the secret RESEND_API_KEY on the Edge Function (and brickloop.co.in verified in Resend for the sender
-- info@brickloop.co.in). Until then nothing is sent: emails wait as `waiting` and are sent once the key is set.
-- Rollback: supabase/rollback/20261231040000_brochure_notify.sql.

create table if not exists public.email_notifications (
  id bigint generated always as identity primary key,
  brief_id uuid references public.briefs(id) on delete cascade,
  kind text not null default 'brochure_request' check (kind in ('brochure_request')),
  to_email text not null check (char_length(to_email) between 5 and 200),
  subject text not null check (char_length(subject) <= 200),
  body text not null check (char_length(body) <= 4000),
  status text not null default 'waiting' check (status in ('waiting', 'sending', 'sent', 'failed')),
  attempts integer not null default 0,
  last_error text check (char_length(last_error) <= 300),
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz
);
create unique index if not exists email_notifications_brief_kind_idx on public.email_notifications (brief_id, kind);
alter table public.email_notifications enable row level security;
revoke all on public.email_notifications from anon, authenticated;
grant select on public.email_notifications to authenticated;
drop policy if exists email_notifications_admin_read on public.email_notifications;
create policy email_notifications_admin_read on public.email_notifications for select to authenticated using (private.has_role('admin'));

insert into public.settings (key, value, updated_at) values ('brochure_notify_email', to_jsonb('hoysalasbengaluru@gmail.com'::text), now())
on conflict (key) do nothing;

-- One email per brochure request. Plain text, built here so the Edge Function cannot be told what to send or to whom.
create or replace function private.queue_brochure_email() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  to_addr text;
  pname text;
  pl jsonb := coalesce(new.payload, '{}'::jsonb);
begin
  if coalesce(pl ->> 'open_items', '') <> 'Brochure and floor plans, by email' then return new; end if;
  select s.value #>> '{}' into to_addr from public.settings s where s.key = 'brochure_notify_email';
  if nullif(btrim(to_addr), '') is null then return new; end if;
  select p.name into pname from public.projects p where p.id = new.project_id;
  insert into public.email_notifications (brief_id, to_email, subject, body)
  values (new.id, btrim(to_addr),
    left('Brochure request: ' || coalesce(pname, 'a project') || ' (' || coalesce(new.ref, '') || ')', 200),
    left(concat_ws(E'\n',
      'A customer asked for the brochure on the Brickloop website. It is not on the site yet, so please email it to them.',
      '',
      'Project: ' || coalesce(pname, 'Not given') || coalesce(' (' || new.project_id || ')', ''),
      'Name: ' || coalesce(nullif(new.contact_name, ''), 'Not given'),
      'Email: ' || coalesce(nullif(pl ->> 'email', ''), 'Not given'),
      'Mobile: ' || coalesce(nullif(new.contact_phone, ''), 'Not given'),
      'Reference: ' || coalesce(new.ref, ''),
      'Asked at: ' || to_char(new.created_at at time zone 'Asia/Kolkata', 'DD Mon YYYY, HH24:MI') || ' IST',
      '',
      'The request is also in the team console under Enquiries, Brochure requests.'), 4000))
  on conflict (brief_id, kind) do nothing;
  -- Start a send straight away (best effort; the 10-minute schedule picks up anything this misses).
  begin
    perform net.http_post(url := 'https://ddgjrgcjdhcnwpkpmsrf.supabase.co/functions/v1/brochure-notify',
                          headers := '{"Content-Type": "application/json"}'::jsonb, body := '{}'::jsonb, timeout_milliseconds := 30000);
  exception when others then null;
  end;
  return new;
exception when others then
  -- The team email must never stop the buyer's request from being saved.
  return new;
end $$;
revoke all on function private.queue_brochure_email() from public;

drop trigger if exists briefs_brochure_email on public.briefs;
create trigger briefs_brochure_email after insert on public.briefs
  for each row execute function private.queue_brochure_email();

-- Claim up to `batch` waiting emails (and any left in `sending` for over 10 minutes), at most 5 tries each.
create or replace function public.claim_brochure_emails(batch integer default 10)
returns table (id bigint, to_email text, subject text, body text)
language sql security definer set search_path = '' as $$
  update public.email_notifications e set status = 'sending', claimed_at = now(), attempts = e.attempts + 1
   where e.id in (select x.id from public.email_notifications x
                   where x.attempts < 5 and (x.status = 'waiting' or (x.status = 'sending' and x.claimed_at < now() - interval '10 minutes'))
                   order by x.id limit least(greatest(coalesce(batch, 10), 1), 25)
                   for update skip locked)
  returning e.id, e.to_email, e.subject, e.body;
$$;

-- Record the result. 'release' hands an email back untouched (used when the sending key is not set).
create or replace function public.finish_brochure_email(item bigint, outcome text, err text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if outcome not in ('sent', 'retry', 'failed', 'release') then raise exception 'unknown outcome'; end if;
  update public.email_notifications e set
    status = case outcome when 'sent' then 'sent' when 'failed' then 'failed'
                          else case when outcome = 'retry' and e.attempts >= 5 then 'failed' else 'waiting' end end,
    attempts = case when outcome = 'release' then greatest(e.attempts - 1, 0) else e.attempts end,
    sent_at = case when outcome = 'sent' then now() else e.sent_at end,
    last_error = case when outcome = 'sent' then null else left(err, 300) end
  where e.id = item and e.status = 'sending';
end $$;
revoke all on function public.claim_brochure_emails(integer) from public, anon, authenticated;
revoke all on function public.finish_brochure_email(bigint, text, text) from public, anon, authenticated;
grant execute on function public.claim_brochure_emails(integer) to service_role;
grant execute on function public.finish_brochure_email(bigint, text, text) to service_role;

create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule(jobid) from cron.job where jobname = 'brickloop-brochure-notify';
select cron.schedule('brickloop-brochure-notify', '*/10 * * * *', $job$
  select net.http_post(url := 'https://ddgjrgcjdhcnwpkpmsrf.supabase.co/functions/v1/brochure-notify',
                       headers := '{"Content-Type": "application/json"}'::jsonb, body := '{}'::jsonb, timeout_milliseconds := 30000)
   where exists (select 1 from public.email_notifications where status in ('waiting', 'sending') and attempts < 5);
$job$);
