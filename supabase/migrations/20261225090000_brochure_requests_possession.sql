-- BL-030 (25 Dec 2026): brochures by email only, and an explicit possession status.
-- Not applied yet. Apply only on Suraj's yes. Rollback: supabase/rollback/20261225090000_brochure_requests_possession.sql.
--
-- Part 1. Possession
--   projects gets possession_status (ready, expected, tbc, not_applicable), the expected handover year with an optional
--   month or quarter, and possession_review: why an older free-text value still needs a person to choose a status.
--   The old free-text column "possession" is kept untouched for reference; the site no longer reads it.
--   Existing values are moved only where the meaning is certain:
--     "Possession Dec 2028" (the exact form the console wrote)  -> expected, Dec 2028
--     an empty value on a plot (the site already showed Not applicable) -> not_applicable
--     anything else, including "Occupancy certificate received"  -> no status, flagged for review (never guessed as ready)
--   A listing with no status shows "To be confirmed". Choosing any status clears the review flag.
--   review_project_change applies a proposed possession as one group, so a month can be cleared.
--
-- Part 2. Brochures
--   The listing-brochures bucket becomes private: no public download address works any more. Staff keep reading
--   through the existing listing_brochures_staff_read rule. Floor plans stay public in listing-images.
--   A visitor asks for a brochure with an email address only. The Edge Function "brochure-request" calls
--   brochure_request_start (service role only), sends a 7-day signed link by email, then brochure_request_finish.
--   Each request is a brief (kind general_enquiry, payload intent brochure_request) in the existing enquiry queue, one per
--   email and home per day, with every send attempt in brochure_deliveries. No name, mobile, account or marketing consent.
--   Brochure requests stay out of the CRM queue (a WHEN condition on the briefs_enqueue trigger; the function and crm-sync
--   are unchanged), because the visitor gave no name and asked only for the file.

-- ---------- Part 1: possession ----------
alter table public.projects
  add column if not exists possession_status text,
  add column if not exists possession_year smallint,
  add column if not exists possession_month smallint,
  add column if not exists possession_quarter smallint,
  add column if not exists possession_review text;

alter table public.projects drop constraint if exists projects_possession_status_check;
alter table public.projects add constraint projects_possession_status_check
  check (possession_status in ('ready', 'expected', 'tbc', 'not_applicable'));

-- Friendly wording for the console; the same rules as a constraint would give.
create or replace function private.check_possession()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.possession_status is distinct from 'expected' then
    if new.possession_year is not null or new.possession_month is not null or new.possession_quarter is not null then
      raise exception 'Only an expected possession has a month, quarter or year.';
    end if;
  else
    if new.possession_year is null or new.possession_year not between 2000 and 2100 then
      raise exception 'Give the expected possession year, for example 2029.';
    end if;
    if new.possession_month is not null and new.possession_quarter is not null then
      raise exception 'Give a month or a quarter for the expected possession, not both.';
    end if;
    if new.possession_month is not null and new.possession_month not between 1 and 12 then
      raise exception 'The possession month must be from 1 to 12.';
    end if;
    if new.possession_quarter is not null and new.possession_quarter not between 1 and 4 then
      raise exception 'The possession quarter must be from 1 to 4.';
    end if;
  end if;
  if new.possession_status = 'not_applicable' and new.home_type <> 'plot' then
    raise exception 'Not applicable is only for plots. Choose another possession status.';
  end if;
  -- Someone chose a status: the older text no longer needs review.
  if new.possession_status is not null
     and (tg_op = 'INSERT' or new.possession_status is distinct from old.possession_status
          or new.possession_year is distinct from old.possession_year
          or new.possession_month is distinct from old.possession_month
          or new.possession_quarter is distinct from old.possession_quarter) then
    new.possession_review := null;
  end if;
  if new.possession_review is not null then new.possession_review := left(new.possession_review, 300); end if;
  return new;
end $$;

drop trigger if exists projects_possession on public.projects;
create trigger projects_possession before insert or update on public.projects
  for each row execute function private.check_possession();

-- Move older values only where the meaning is certain. Runs once: rows that already have a status are left alone.
with parsed as (
  select p.id,
         regexp_match(p.possession, '^\s*Possession\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(20[0-9]{2})\s*$') m
    from public.projects p
   where p.possession_status is null and p.possession_review is null
)
update public.projects p set
  possession_status = case
    when parsed.m is not null then 'expected'
    when nullif(btrim(coalesce(p.possession, '')), '') is null and p.home_type = 'plot' then 'not_applicable'
    else null end,
  possession_year = case when parsed.m is not null then parsed.m[2]::smallint end,
  possession_month = case when parsed.m is not null
    then (array_position(array['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'], parsed.m[1]))::smallint end,
  possession_review = case
    when parsed.m is not null then null
    when nullif(btrim(coalesce(p.possession, '')), '') is null and p.home_type = 'plot' then null
    when nullif(btrim(coalesce(p.possession, '')), '') is null then 'No possession was stated. Choose a status.'
    else 'Older text "' || left(btrim(p.possession), 200) || '" was not converted. Choose a status.' end
from parsed
where parsed.id = p.id;

-- A proposed change carries the possession as one group (status, year, month, quarter), so a month can be removed.
create or replace function public.review_project_change(change uuid, approve boolean, note text default null::text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare c public.project_changes; why text := left(nullif(btrim(coalesce(note, '')), ''), 500);
  pg boolean;
begin
  if not private.has_role('approver') then raise exception 'only an approver or admin can review'; end if;
  select * into c from public.project_changes where id = change and state = 'submitted' for update;
  if not found then raise exception 'nothing to review'; end if;
  if not approve and why is null then raise exception 'Say why the change is not approved.'; end if;
  pg := c.proposed ? 'possession_status';
  if approve then
    update public.projects set
      price_label        = coalesce(c.proposed ->> 'price_label', price_label),
      price_from_inr     = coalesce((c.proposed ->> 'price_from_inr')::bigint, price_from_inr),
      all_in_from_inr    = coalesce((c.proposed ->> 'all_in_from_inr')::bigint, all_in_from_inr),
      all_in_note        = coalesce(c.proposed ->> 'all_in_note', all_in_note),
      availability       = coalesce(c.proposed ->> 'availability', availability),
      construction_status= coalesce(c.proposed ->> 'construction_status', construction_status),
      sales_stage        = coalesce((c.proposed ->> 'sales_stage')::public.sales_stage, sales_stage),
      possession         = coalesce(c.proposed ->> 'possession', possession),
      possession_status  = case when pg then nullif(c.proposed ->> 'possession_status', '') else possession_status end,
      possession_year    = case when pg then (nullif(c.proposed ->> 'possession_year', ''))::smallint else possession_year end,
      possession_month   = case when pg then (nullif(c.proposed ->> 'possession_month', ''))::smallint else possession_month end,
      possession_quarter = case when pg then (nullif(c.proposed ->> 'possession_quarter', ''))::smallint else possession_quarter end,
      checked_on         = coalesce((c.proposed ->> 'checked_on')::date, checked_on),
      sources            = coalesce(c.proposed -> 'sources', sources)
    where id = c.project_id;
  end if;
  update public.project_changes set state = case when approve then 'approved'::public.change_state
                                                  else 'rejected'::public.change_state end,
         reviewed_by = auth.uid(), reviewed_at = now(), review_note = why
   where id = change;
end $function$;

-- ---------- Part 2: brochures by email ----------
update storage.buckets set public = false where id = 'listing-brochures';

-- A guest brochure request has an email and no name or mobile.
alter table public.briefs drop constraint if exists briefs_has_person;
alter table public.briefs add constraint briefs_has_person check (
  user_id is not null
  or (consent_wording is not null
      and (contact_name is not null or payload ->> 'intent' in ('second_opinion', 'brochure_request'))
      and (contact_phone is not null or nullif(btrim(payload ->> 'email'), '') is not null)));

-- Keep brochure requests out of the CRM queue. Only the trigger's condition changes; briefs_enqueue itself is untouched.
drop trigger if exists briefs_enqueue on public.briefs;
create trigger briefs_enqueue after insert on public.briefs
  for each row when (coalesce(new.payload ->> 'intent', '') <> 'brochure_request')
  execute function public.briefs_enqueue();

create table if not exists public.brochure_deliveries (
  id uuid primary key default gen_random_uuid(),
  brief_id uuid not null references public.briefs (id) on delete cascade,
  project_id text not null references public.projects (id),
  media_id uuid,
  email text not null,
  request_id uuid,
  ip_hash text,
  state text not null default 'sending' check (state in ('sending', 'sent', 'failed')),
  error text check (char_length(error) <= 300),
  provider_id text check (char_length(provider_id) <= 200),
  link_expires_at timestamptz,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
comment on table public.brochure_deliveries is
  'BL-030: each attempt to email a brochure. Written only by brochure_request_start and brochure_request_finish (service role). The ip_hash changes every day and cannot be turned back into an address.';
create index if not exists brochure_deliveries_brief on public.brochure_deliveries (brief_id);
create index if not exists brochure_deliveries_email on public.brochure_deliveries (email, created_at desc);
create index if not exists brochure_deliveries_ip on public.brochure_deliveries (ip_hash, created_at desc);
create index if not exists brochure_deliveries_project on public.brochure_deliveries (project_id, created_at desc);
create unique index if not exists brochure_deliveries_request on public.brochure_deliveries (request_id) where request_id is not null;
alter table public.brochure_deliveries enable row level security;
revoke all on public.brochure_deliveries from anon, authenticated;
grant select on public.brochure_deliveries to authenticated;
drop policy if exists brochure_deliveries_staff_read on public.brochure_deliveries;
create policy brochure_deliveries_staff_read on public.brochure_deliveries for select to authenticated
  using (private.is_staff());

-- Starts one request. Answers a status the website shows in words:
--   ok (send now: brochure path and file name returned), already_sent, sending, rate_limited, no_brochure, bad_email.
create or replace function public.brochure_request_start(project text, email text, request_id uuid default null,
  ip_hash text default null, uid uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  em text := lower(btrim(coalesce(email, '')));
  email_re constant text := '^[a-z0-9._%+''-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$';
  p public.projects;
  m public.listing_media;
  b public.briefs;
  d public.brochure_deliveries;
  ih text := left(nullif(btrim(coalesce(ip_hash, '')), ''), 128);
  acct uuid := case when uid is not null and exists (select 1 from auth.users u where u.id = uid) then uid end;
begin
  if char_length(em) > 254 or em !~ email_re then return jsonb_build_object('status', 'bad_email'); end if;
  -- The same request sent again (a second tap, a retry after a lost reply): answer what happened the first time.
  if request_id is not null then
    select * into d from public.brochure_deliveries x where x.request_id = brochure_request_start.request_id;
    if found then
      return jsonb_build_object('status', case d.state when 'sent' then 'already_sent' when 'sending' then 'sending' else 'failed' end,
        'ref', (select ref from public.briefs where id = d.brief_id));
    end if;
  end if;
  select * into p from public.projects x where x.id = project and x.listing_state = 'published' and x.accepts_enquiries;
  if not found then return jsonb_build_object('status', 'no_brochure'); end if;
  select * into m from public.listing_media x
   where x.project_id = p.id and x.kind = 'brochure' and x.review_state = 'approved'
   order by x.updated_at desc limit 1;
  if not found then return jsonb_build_object('status', 'no_brochure'); end if;

  -- Serialise requests for the same address, so two taps cannot both send.
  perform pg_advisory_xact_lock(hashtext('brochure:' || em));
  -- Already emailed to this address in the last day: no second copy.
  select x.* into d from public.brochure_deliveries x
   where x.email = em and x.project_id = p.id and x.state = 'sent' and x.created_at > now() - interval '24 hours'
   order by x.created_at desc limit 1;
  if found then
    return jsonb_build_object('status', 'already_sent', 'ref', (select ref from public.briefs where id = d.brief_id));
  end if;
  -- One already on its way (a send takes seconds; after 5 minutes it counts as failed).
  if exists (select 1 from public.brochure_deliveries x where x.email = em and x.project_id = p.id
              and x.state = 'sending' and x.created_at > now() - interval '5 minutes') then
    return jsonb_build_object('status', 'sending');
  end if;
  -- Limits against misuse: per address, per network (hashed), per home and overall, each per hour.
  if (select count(*) from public.brochure_deliveries x where x.email = em and x.created_at > now() - interval '1 hour') >= 5
     or (ih is not null and (select count(*) from public.brochure_deliveries x where x.ip_hash = ih and x.created_at > now() - interval '1 hour') >= 10)
     or (select count(*) from public.brochure_deliveries x where x.project_id = p.id and x.created_at > now() - interval '1 hour') >= 100
     or (select count(*) from public.brochure_deliveries x where x.created_at > now() - interval '1 hour') >= 300 then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  -- One brief per address and home per day; a retry after a failed send adds an attempt to the same brief.
  select br.* into b from public.briefs br
   where br.project_id = p.id and br.payload ->> 'intent' = 'brochure_request' and br.payload ->> 'email' = em
     and br.created_at > now() - interval '24 hours'
   order by br.created_at desc limit 1;
  if not found then
    insert into public.briefs (user_id, kind, project_id, payload, contact_channel, source, confidential,
                               consent_wording, consent_version)
    values (acct, 'general_enquiry', p.id,
            jsonb_build_object('intent', 'brochure_request', 'email', em, 'page', 'property',
                               'message', 'Asked for the brochure by email.',
                               'consent_scope', 'send this brochure only; no calls, follow-up or marketing'),
            'email', 'website', false,
            'Email me the brochure for this home. My address is used only to send it.', 'brochure-1')
    returning * into b;
  end if;
  insert into public.brochure_deliveries (brief_id, project_id, media_id, email, request_id, ip_hash)
  values (b.id, p.id, m.id, em, brochure_request_start.request_id, ih)
  returning * into d;
  return jsonb_build_object('status', 'ok', 'ref', b.ref, 'delivery', d.id, 'path', m.path,
    'file_name', coalesce(m.file_name, 'Brochure.pdf'), 'bytes', m.bytes, 'project_name', p.name, 'project_id', p.id);
end $$;

create or replace function public.brochure_request_finish(delivery uuid, sent boolean, provider_id text default null,
  err text default null, link_expires timestamptz default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.brochure_deliveries
     set state = case when sent then 'sent' else 'failed' end,
         provider_id = left(brochure_request_finish.provider_id, 200),
         error = case when sent then null else left(coalesce(err, 'not sent'), 300) end,
         link_expires_at = case when sent then link_expires end,
         finished_at = now()
   where id = delivery and state = 'sending';
end $$;

revoke all on function public.brochure_request_start(text, text, uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.brochure_request_finish(uuid, boolean, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.brochure_request_start(text, text, uuid, text, uuid) to service_role;
grant execute on function public.brochure_request_finish(uuid, boolean, text, text, timestamptz) to service_role;

notify pgrst, 'reload schema';
