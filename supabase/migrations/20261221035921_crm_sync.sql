-- BL-025: website enquiries to the Brickloop CRM. Reuses public.outbox (the CRM queue), its states and its two
-- service-role functions; the Edge Function "crm-sync" does the sending. No new table.
-- Outbox state       Console name
--   held             Held (sending is off)
--   pending          Pending
--   sending          Processing
--   delivered        Synced
--   failed           Failed
--   uncertain        Reconciliation required (a timeout or unclear reply: the lead may exist; never retried by itself)
--   duplicate        (no longer set; kept so older entries still read)
-- Changes:
-- 1. outbox gains the CRM lead id, the last attempt time, the website reference and who reconciled an entry.
-- 2. enqueue_crm_lead no longer marks entries as duplicates: every consented enquiry goes to the CRM, which handles
--    duplicates itself (BL-025 section 7). It also stores a "context" object (reference, type, project name, unit,
--    timeline, message, consent record, submission time) that the Edge Function turns into the CRM notes.
-- 3. claim_outbox records the attempt time and first moves entries stuck in Processing for 10 minutes to
--    Reconciliation required (the run stopped mid-way, so the lead may exist).
-- 4. finish_outbox stores the CRM lead id and takes the outcomes delivered, retry, failed and uncertain.
-- 5. retry_delivery (Super Admin) also writes the audit log; reconcile_delivery (Super Admin) marks an entry as found
--    in the CRM, with its CRM lead id when known.
-- 6. set_crm_delivery('on') releases entries held while sending was off.

alter table public.outbox
  add column if not exists crm_lead_id text,
  add column if not exists last_attempt_at timestamptz,
  add column if not exists enquiry_ref text,
  add column if not exists reconciled_by uuid references auth.users(id) on delete set null,
  add column if not exists reconciled_at timestamptz;
create index if not exists outbox_enquiry_ref_idx on public.outbox (enquiry_ref);
create index if not exists outbox_crm_lead_id_idx on public.outbox (crm_lead_id) where crm_lead_id is not null;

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
  ph := coalesce(nullif(p.phone, ''), lead_phone, '');
  select s.value #>> '{}' into mode from public.settings s where s.key = 'crm_delivery';
  insert into public.outbox (source_table, source_id, idempotency_key, enquiry_ref, payload, state)
  values (src, src_id, ikey, nullif(x -> 'context' ->> 'ref', ''),
    jsonb_build_object(
      'lead_name', nm,
      'phone', ph,
      -- The address typed with this enquiry first, then the account's.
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

-- The consent behind an enquiry made while signed in: the newest granted consent of that kind, before or at the enquiry.
create or replace function private.consent_record(uid uuid, purpose_name text, at_time timestamptz)
 returns jsonb
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  select jsonb_build_object('version', c.wording_version, 'recorded_at', c.created_at, 'record', 'consent #' || c.id)
    from public.consents c
   where uid is not null and c.user_id = uid and c.purpose::text = purpose_name and c.granted
     and c.created_at <= at_time + interval '1 minute'
   order by c.created_at desc limit 1;
$function$;
revoke all on function private.consent_record(uuid, text, timestamptz) from public, anon, authenticated;

create or replace function public.briefs_enqueue()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  pl jsonb := coalesce(new.payload, '{}'::jsonb);
  req jsonb := '{}'::jsonb;
  summary text := '';
  consent jsonb;
  ctx jsonb;
begin
  if not new.confidential then
    req := jsonb_strip_nulls(jsonb_build_object(
      'purpose', pl -> 'purpose', 'locations', pl -> 'locations', 'area', pl -> 'area',
      'property_type', pl -> 'property_type', 'configuration', pl -> 'configuration', 'home', pl -> 'home',
      'budget', pl -> 'budget', 'timeline', pl -> 'timeline'));
    summary := concat_ws(' · ',
      case pl ->> 'purpose' when 'self_use' then 'Buying to live in' when 'investment' then 'Buying as an investment' end,
      'Budget: ' || (pl ->> 'budget'),
      'Areas: ' || nullif(concat_ws(', ', (select string_agg(x, ', ') from jsonb_array_elements_text(
                      case when jsonb_typeof(pl -> 'locations') = 'array' then pl -> 'locations' else '[]' end) as t(x)), pl ->> 'area'), ''),
      'Type: ' || (pl ->> 'property_type'),
      'Size: ' || (pl ->> 'configuration'),
      'Home: ' || (pl ->> 'home'),
      'Buying: ' || (pl ->> 'timeline'));
  end if;
  -- Consent: the wording stored with the enquiry (no-account forms), else the consent row saved just before it.
  consent := case when new.consent_wording is not null
    then jsonb_strip_nulls(jsonb_build_object('version', coalesce(new.consent_version, 'unversioned'), 'recorded_at', new.created_at,
                                              'record', 'enquiry ' || new.ref))
    else private.consent_record(new.user_id, 'contact_' || new.contact_channel::text, new.created_at) end;
  ctx := jsonb_strip_nulls(jsonb_build_object(
    'ref', new.ref, 'kind', new.kind::text, 'intent', pl ->> 'intent', 'project_id', new.project_id,
    'project_name', (select pr.name from public.projects pr where pr.id = new.project_id),
    'submitted_at', new.created_at, 'confidential', new.confidential, 'consent', consent))
    || case when new.confidential then '{}'::jsonb else jsonb_strip_nulls(jsonb_build_object(
      'message', left(pl ->> 'message', 2000), 'unit', pl ->> 'unit', 'visit_day', pl ->> 'visit_day',
      'preferred_time', new.contact_time, 'open_items', pl ->> 'open_items',
      'call_opt_in', case when jsonb_typeof(pl -> 'call_opt_in') = 'boolean' then pl -> 'call_opt_in' end)) end;
  perform public.enqueue_crm_lead('briefs', new.id, new.user_id,
    coalesce(pl ->> 'intent', new.kind::text), new.project_id,
    new.contact_channel::text, 'Brickloop ref ' || new.ref ||
    case when new.confidential then ' (confidential brief, open in the Brickloop console)'
         else ': ' || coalesce(pl ->> 'message', '') end ||
    case when summary <> '' then ' · ' || summary else '' end ||
    case when pl ->> 'call_opt_in' = 'true' then ' · Calls allowed'
         when pl ->> 'call_opt_in' = 'false' then ' · No calls: WhatsApp only'
         else '' end,
    new.contact_name, new.contact_phone,
    case when new.confidential then null else pl ->> 'email' end,
    case when new.confidential then jsonb_build_object('context', ctx)
         else jsonb_build_object('requirement', req, 'attribution', coalesce(pl -> 'attribution', '{}'::jsonb), 'context', ctx) end);
  return new;
end $function$;

create or replace function public.eois_enqueue()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  share jsonb := private.consent_record(new.user_id, 'share_with_developer', new.created_at);
  contact jsonb := private.consent_record(new.user_id, 'contact_' || new.contact_channel::text, new.created_at);
begin
  perform public.enqueue_crm_lead('eois', new.id, new.user_id, 'eoi', new.project_id,
    new.contact_channel::text, 'Brickloop ref ' || new.ref || ', EOI type ' || new.eoi_type,
    null, null, null,
    jsonb_build_object('context', jsonb_strip_nulls(jsonb_build_object(
      'ref', new.ref, 'kind', 'eoi', 'intent', 'eoi', 'eoi_type', new.eoi_type, 'project_id', new.project_id,
      'project_name', (select pr.name from public.projects pr where pr.id = new.project_id),
      'submitted_at', new.created_at,
      'consent', case when contact is not null then contact
                      || jsonb_build_object('record', concat_ws(' and ', contact ->> 'record', share ->> 'record')) end))));
  return new;
end $function$;

create or replace function public.claim_outbox(batch integer default 10)
 returns setof public.outbox
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  -- A run that stopped after sending but before recording the reply leaves entries in Processing.
  update public.outbox set state = 'uncertain', updated_at = now(),
         last_error = 'The sync stopped before the CRM replied. The lead may have been created: check the CRM before sending again.'
   where state = 'sending' and coalesce(last_attempt_at, updated_at) < now() - interval '10 minutes';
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

drop function if exists public.finish_outbox(bigint, text, text);
create function public.finish_outbox(item bigint, outcome text, err text default null::text, crm_id text default null::text)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if outcome not in ('delivered', 'retry', 'failed', 'uncertain') then raise exception 'unknown outcome'; end if;
  update public.outbox set
    state = case outcome
      when 'delivered' then 'delivered'::public.outbox_state
      when 'uncertain' then 'uncertain'::public.outbox_state  -- the lead may exist; an admin checks before sending again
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

create or replace function public.reconcile_delivery(item bigint, crm_id text default null::text, note text default null::text)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare b public.outbox; id_ text := left(nullif(btrim(coalesce(crm_id, '')), ''), 100);
begin
  if not private.has_role('admin') then raise exception 'only an admin can reconcile'; end if;
  select * into b from public.outbox where id = item for update;
  if not found or b.state not in ('uncertain', 'failed') then raise exception 'nothing to reconcile'; end if;
  update public.outbox set state = 'delivered', delivered_at = now(), crm_lead_id = coalesce(id_, crm_lead_id),
         reconciled_by = auth.uid(), reconciled_at = now(),
         last_error = left('Found in the CRM by an admin.' || coalesce(' ' || nullif(btrim(note), ''), ''), 300), updated_at = now()
   where id = item;
  insert into public.audit_log (actor, action, table_name, row_id, before, after)
  values (auth.uid(), 'crm_reconcile', 'outbox', item::text, jsonb_build_object('state', b.state, 'last_error', b.last_error),
          jsonb_build_object('state', 'delivered', 'crm_lead_id', coalesce(id_, b.crm_lead_id)));
end $function$;
revoke all on function public.reconcile_delivery(bigint, text, text) from public, anon;
grant execute on function public.reconcile_delivery(bigint, text, text) to authenticated;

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
  -- Turning sending on also releases what waited while it was off, as the console says.
  if mode = 'on' then
    update public.outbox set state = 'pending', next_attempt_at = now(), updated_at = now() where state = 'held';
  end if;
  insert into public.audit_log (actor, action, table_name, row_id, after)
  values (auth.uid(), 'update', 'settings', 'crm_delivery', to_jsonb(mode));
end $function$;

notify pgrst, 'reload schema';
