-- BL-027: close the website to CRM integration. Small compatibility fixes on the BL-025 queue; no new table, no new mechanism.
-- 1. claim_outbox hands out nothing unless CRM sending is on (settings.crm_delivery = 'on'). Before, an entry sent again
--    from the console while sending was held became Pending and would have gone out as soon as the CRM login was set.
--    The sweep that moves entries stuck in Processing to Reconciliation required still runs either way.
-- 2. finish_outbox takes a fifth outcome, 'release': the run claimed the entry but stopped before sending it (the CRM
--    refused the login, or the run reached its time limit). The entry goes back to Pending as if it was never claimed,
--    so it is not wrongly marked Reconciliation required or counted as a try.
-- 3. retry_delivery refuses while sending is held, with a message the console shows.
-- 4. set_crm_delivery('held') also moves Pending entries back to Held, so the console shows that they wait.
-- 5. enqueue_crm_lead takes the mobile saved with the enquiry first (what the visitor typed, already checked and
--    written as +country code), then the account's. The email already worked this way. The name stays the account's.
-- Rollback: supabase/rollback/20261225060000_crm_activation.sql.

create or replace function public.claim_outbox(batch integer default 10)
 returns setof public.outbox
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  update public.outbox set state = 'uncertain', updated_at = now(),
         last_error = 'The sync stopped before the CRM replied. The lead may have been created: check the CRM before sending again.'
   where state = 'sending' and coalesce(last_attempt_at, updated_at) < now() - interval '10 minutes';
  -- BL-027: nothing leaves while sending is held.
  if coalesce((select s.value #>> '{}' from public.settings s where s.key = 'crm_delivery'), 'held') <> 'on' then return; end if;
  return query
  with claimed as (
    update public.outbox o set state = 'sending', attempts = o.attempts + 1, last_attempt_at = now(), updated_at = now()
     where o.id in (select x.id from public.outbox x
                     where x.state = 'pending' and x.next_attempt_at <= now()
                     order by x.id limit greatest(1, least(batch, 50))
                     for update skip locked)
    returning o.*)
  select * from claimed order by id;
end $function$;
revoke all on function public.claim_outbox(integer) from public, anon, authenticated;
grant execute on function public.claim_outbox(integer) to service_role;

create or replace function public.finish_outbox(item bigint, outcome text, err text default null::text, crm_id text default null::text)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if outcome not in ('delivered', 'retry', 'failed', 'uncertain', 'release') then raise exception 'unknown outcome'; end if;
  -- BL-027: claimed but never sent. Back to Pending, and the claim does not count as a try.
  if outcome = 'release' then
    update public.outbox set state = 'pending', attempts = greatest(attempts - 1, 0), next_attempt_at = now(), updated_at = now()
     where id = item and state = 'sending';
    return;
  end if;
  update public.outbox set
    state = case outcome
      when 'delivered' then 'delivered'::public.outbox_state
      when 'uncertain' then 'uncertain'::public.outbox_state
      when 'retry' then case when attempts >= 6 then 'failed'::public.outbox_state else 'pending'::public.outbox_state end
      else 'failed'::public.outbox_state end,
    next_attempt_at = now() + least(interval '6 hours', interval '1 minute' * power(2, attempts)),
    delivered_at = case when outcome = 'delivered' then now() end,
    crm_lead_id = case when outcome = 'delivered' then left(nullif(btrim(crm_id), ''), 100) else crm_lead_id end,
    last_error = case when outcome = 'delivered' then null
                      when outcome = 'retry' and attempts >= 6 then left('Stopped after 6 tries. ' || coalesce(err, ''), 300)
                      else left(err, 300) end,
    updated_at = now()
  where id = item and state = 'sending';
end $function$;
revoke all on function public.finish_outbox(bigint, text, text, text) from public, anon, authenticated;
grant execute on function public.finish_outbox(bigint, text, text, text) to service_role;

create or replace function public.retry_delivery(item bigint)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare b public.outbox;
begin
  if not private.has_role('admin') then raise exception 'only an admin can retry'; end if;
  -- BL-027: sending one entry is still sending.
  if coalesce((select s.value #>> '{}' from public.settings s where s.key = 'crm_delivery'), 'held') <> 'on' then
    raise exception 'Sending to the CRM is held. Turn sending on first.';
  end if;
  select * into b from public.outbox where id = item for update;
  if not found or b.state not in ('failed', 'uncertain', 'duplicate', 'held') then raise exception 'nothing to retry'; end if;
  update public.outbox set state = 'pending', next_attempt_at = now(), last_error = null,
         duplicate_of = null, updated_at = now()
   where id = item;
  insert into public.audit_log (actor, action, table_name, row_id, before, after)
  values (auth.uid(), 'crm_retry', 'outbox', item::text, jsonb_build_object('state', b.state, 'last_error', b.last_error),
          jsonb_build_object('state', 'pending'));
end $function$;
revoke all on function public.retry_delivery(bigint) from public, anon;
grant execute on function public.retry_delivery(bigint) to authenticated;

create or replace function public.set_crm_delivery(mode text)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if not private.has_role('admin') then raise exception 'only an admin can change delivery'; end if;
  if mode not in ('held', 'on') then raise exception 'mode is held or on'; end if;
  update public.settings set value = to_jsonb(mode), updated_by = auth.uid(), updated_at = now()
   where key = 'crm_delivery';
  if mode = 'on' then
    update public.outbox set state = 'pending', next_attempt_at = now(), updated_at = now() where state = 'held';
  else
    -- BL-027: holding again puts what was waiting back on hold. Entries already Processing finish their attempt.
    update public.outbox set state = 'held', updated_at = now() where state = 'pending';
  end if;
  insert into public.audit_log (actor, action, table_name, row_id, after)
  values (auth.uid(), 'update', 'settings', 'crm_delivery', to_jsonb(mode));
end $function$;

create or replace function public.enqueue_crm_lead(src text, src_id uuid, uid uuid, lead_kind text, proj text, channel text, notes text,
  lead_name text default null::text, lead_phone text default null::text, lead_email text default null::text,
  lead_extra jsonb default null::jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  p public.profiles;
  u_email text;
  ikey text := src || ':' || src_id;
  mode text;
  nm text;
  ph text;
  x jsonb := case when jsonb_typeof(lead_extra) = 'object' then lead_extra else '{}'::jsonb end;
begin
  select * into p from public.profiles where id = uid;
  select email into u_email from auth.users where id = uid;
  nm := coalesce(nullif(p.full_name, ''), lead_name, '');
  -- BL-027: the mobile given with this enquiry first, then the account's (as the email already did).
  ph := coalesce(nullif(btrim(lead_phone), ''), nullif(p.phone, ''), '');
  select s.value #>> '{}' into mode from public.settings s where s.key = 'crm_delivery';
  insert into public.outbox (source_table, source_id, idempotency_key, enquiry_ref, payload, state)
  values (src, src_id, ikey, nullif(x -> 'context' ->> 'ref', ''),
    jsonb_build_object(
      'lead_name', nm,
      'phone', ph,
      'email', coalesce(nullif(lead_email, ''), u_email, ''),
      'property_interest', lead_kind,
      'project', coalesce(proj, ''),
      'preferred_contact', channel,
      'notes', left(coalesce(notes, ''), 1500),
      'lead_source', 'Brickloop Website',
      'brickloop_user', uid)
    || case when jsonb_typeof(x -> 'requirement') = 'object' and x -> 'requirement' <> '{}'::jsonb
            then jsonb_build_object('requirement', x -> 'requirement') else '{}'::jsonb end
    || case when jsonb_typeof(x -> 'attribution') = 'object' and x -> 'attribution' <> '{}'::jsonb
            then jsonb_build_object('attribution', x -> 'attribution') else '{}'::jsonb end
    || case when jsonb_typeof(x -> 'context') = 'object'
            then jsonb_build_object('context', x -> 'context') else '{}'::jsonb end,
    case when mode = 'on' then 'pending'::public.outbox_state else 'held'::public.outbox_state end)
  on conflict (idempotency_key) do nothing;
end $function$;
revoke all on function public.enqueue_crm_lead(text, uuid, uuid, text, text, text, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.enqueue_crm_lead(text, uuid, uuid, text, text, text, text, text, text, text, jsonb) to service_role;

notify pgrst, 'reload schema';
