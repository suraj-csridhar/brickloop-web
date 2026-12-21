-- Rollback for 20261221100000_crm_sync (BL-025). Puts back the BL-024 queue functions and removes the CRM sync columns.
-- Run only after the Edge Function "crm-sync" is deleted or stopped, or entries will be claimed by the old finish_outbox.
drop function if exists public.reconcile_delivery(bigint, text, text);
drop function if exists public.finish_outbox(bigint, text, text, text);
create function public.finish_outbox(item bigint, outcome text, err text default null::text)
 returns void language plpgsql security definer set search_path to ''
as $function$
begin
  update public.outbox set
    state = case outcome
      when 'delivered' then 'delivered'::public.outbox_state
      when 'uncertain' then 'uncertain'::public.outbox_state
      when 'retry' then case when attempts >= 6 then 'failed'::public.outbox_state else 'pending'::public.outbox_state end
      else 'failed'::public.outbox_state end,
    next_attempt_at = now() + least(interval '6 hours', interval '1 minute' * power(2, attempts)),
    delivered_at = case when outcome = 'delivered' then now() end,
    last_error = left(err, 300),
    updated_at = now()
  where id = item and state = 'sending';
end $function$;
revoke all on function public.finish_outbox(bigint, text, text) from public, anon, authenticated;
grant execute on function public.finish_outbox(bigint, text, text) to service_role;

create or replace function public.claim_outbox(batch integer default 10)
 returns setof public.outbox language sql security definer set search_path to ''
as $function$
  update public.outbox o set state = 'sending', attempts = o.attempts + 1, updated_at = now()
   where o.id in (select id from public.outbox
                   where state = 'pending' and next_attempt_at <= now()
                   order by id limit greatest(1, least(batch, 50))
                   for update skip locked)
  returning o.*;
$function$;

create or replace function public.retry_delivery(item bigint)
 returns void language plpgsql security definer set search_path to ''
as $function$
begin
  if not private.has_role('admin') then raise exception 'only an admin can retry'; end if;
  update public.outbox set state = 'pending', next_attempt_at = now(), last_error = null,
         duplicate_of = null, updated_at = now()
   where id = item and state in ('failed', 'uncertain', 'duplicate', 'held');
  if not found then raise exception 'nothing to retry'; end if;
end $function$;

create or replace function public.set_crm_delivery(mode text)
 returns void language plpgsql security definer set search_path to ''
as $function$
begin
  if not private.has_role('admin') then raise exception 'only an admin can change delivery'; end if;
  if mode not in ('held', 'on') then raise exception 'mode is held or on'; end if;
  update public.settings set value = to_jsonb(mode), updated_by = auth.uid(), updated_at = now()
   where key = 'crm_delivery';
  insert into public.audit_log (actor, action, table_name, row_id, after)
  values (auth.uid(), 'update', 'settings', 'crm_delivery', to_jsonb(mode));
end $function$;

create or replace function public.eois_enqueue()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  perform public.enqueue_crm_lead('eois', new.id, new.user_id, 'eoi', new.project_id,
    new.contact_channel::text, 'Brickloop ref ' || new.ref || ', EOI type ' || new.eoi_type);
  return new;
end $function$;

-- The CRM outbox entry. Two new optional arguments, so the function is replaced, not overloaded.
drop function if exists public.enqueue_crm_lead(text, uuid, uuid, text, text, text, text, text, text, text, jsonb);
drop function if exists public.enqueue_crm_lead(text, uuid, uuid, text, text, text, text, text, text);
create function public.enqueue_crm_lead(src text, src_id uuid, uid uuid, lead_kind text, proj text, channel text, notes text,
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
  dup bigint;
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
  select o.id into dup from public.outbox o
   where o.state <> 'duplicate'
     and o.created_at > now() - interval '24 hours'
     and (case when uid is not null then o.payload ->> 'brickloop_user' = uid::text
               else o.payload ->> 'phone' = ph end)
     and o.payload ->> 'property_interest' = lead_kind
     and coalesce(o.payload ->> 'project', '') = coalesce(proj, '')
   order by o.id limit 1;
  insert into public.outbox (source_table, source_id, idempotency_key, payload, state, duplicate_of)
  values (src, src_id, ikey,
    jsonb_build_object(
      'lead_name', nm,
      'phone', ph,
      'email', coalesce(u_email, nullif(lead_email, ''), ''),
      'property_interest', lead_kind,
      'project', coalesce(proj, ''),
      'preferred_contact', channel,
      'notes', left(coalesce(notes, ''), 1500),
      'lead_source', 'Brickloop Website',
      'brickloop_user', uid)
    || case when jsonb_typeof(x -> 'requirement') = 'object' and x -> 'requirement' <> '{}'::jsonb
            then jsonb_build_object('requirement', x -> 'requirement') else '{}'::jsonb end
    || case when jsonb_typeof(x -> 'attribution') = 'object' and x -> 'attribution' <> '{}'::jsonb
            then jsonb_build_object('attribution', x -> 'attribution') else '{}'::jsonb end,
    case when dup is not null then 'duplicate'::public.outbox_state
         when mode = 'on' then 'pending'::public.outbox_state
         else 'held'::public.outbox_state end,
    dup)
  on conflict (idempotency_key) do nothing;
end $function$;
revoke all on function public.enqueue_crm_lead(text, uuid, uuid, text, text, text, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.enqueue_crm_lead(text, uuid, uuid, text, text, text, text, text, text, text, jsonb) to service_role;

-- New briefs: the requirement as a short line in the CRM notes and as structured fields in the outbox.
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
    case when new.confidential then null
         else jsonb_build_object('requirement', req, 'attribution', coalesce(pl -> 'attribution', '{}'::jsonb)) end);
  return new;
end $function$;

drop function if exists private.consent_record(uuid, text, timestamptz);
drop index if exists public.outbox_enquiry_ref_idx;
drop index if exists public.outbox_crm_lead_id_idx;
alter table public.outbox drop column if exists crm_lead_id, drop column if exists last_attempt_at,
  drop column if exists enquiry_ref, drop column if exists reconciled_by, drop column if exists reconciled_at;
notify pgrst, 'reload schema';
