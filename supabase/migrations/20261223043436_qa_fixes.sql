-- QA fixes, 23 Dec 2026 (defect register BL-QA-001 to BL-QA-006). Applied to the Brickloop project on 23 Dec 2026 as this version
-- (the applied copy has shorter comments; same statements). Rollback: supabase/rollback/20261223043436_qa_fixes.sql.
--
-- BL-QA-001 / 003  CRM sync run note (when the sync last ran, whether the CRM login is set, what happened), read in the console.
--                  The 5-minute schedule is a separate migration (20261223043448_crm_sync_schedule.sql) because it turns on
--                  two extensions.
-- BL-QA-002        A website enquiry needs a mobile number or an email address, not both. A signed-in visitor's account
--                  details fill whatever the form leaves out, so they are not asked again.
-- BL-QA-006        Builder master: one list of developers, picked in the listing editor. Existing listings keep their
--                  developer: each distinct developer name becomes one builder and the listing is linked to it.
-- BL-QA-005 is a console change only (account.js).

/* ===================== BL-QA-001 / 003: the sync run note ===================== */
insert into public.settings (key, value) values ('crm_sync_last_run', 'null'::jsonb) on conflict (key) do nothing;

create or replace function public.note_crm_sync_run(configured boolean, counts jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path to '' as $$
begin
  update public.settings
     set value = jsonb_build_object('at', now(), 'configured', coalesce(configured, false),
                                    'counts', case when jsonb_typeof(counts) = 'object' then counts else '{}'::jsonb end),
         updated_at = now()
   where key = 'crm_sync_last_run';
end $$;
revoke all on function public.note_crm_sync_run(boolean, jsonb) from public, anon, authenticated;
grant execute on function public.note_crm_sync_run(boolean, jsonb) to service_role;

/* ===================== BL-QA-002: mobile number or email ===================== */
-- A guest enquiry needs a name, the consent wording and at least one way to reach them.
alter table public.briefs drop constraint if exists briefs_has_person;
alter table public.briefs add constraint briefs_has_person check (
  user_id is not null
  or (contact_name is not null and consent_wording is not null
      and (contact_phone is not null or nullif(btrim(payload ->> 'email'), '') is not null)));
create index if not exists briefs_contact_email_idx on public.briefs ((lower(payload ->> 'email')), created_at desc)
  where payload ? 'email';

create or replace function public.submit_lead(full_name text, phone text, intent text, consent boolean, consent_wording text,
  project text default null, preferred_time text default null, message text default null, details jsonb default '{}'::jsonb,
  page text default null)
returns text language plpgsql security definer set search_path to '' as $$
declare
  uid uuid := auth.uid();
  prof public.profiles;
  acct_email text;
  nm text := btrim(regexp_replace(coalesce(full_name, ''), '\s+', ' ', 'g'));
  raw_phone text := btrim(coalesce(phone, ''));
  digits text := regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g');
  ph text;
  intents constant text[] := array['site_visit', 'callback', 'price', 'shortlist', 'second_opinion'];
  default_msg constant jsonb := '{"site_visit":"Please arrange a site visit.","callback":"Please call me back.",
    "price":"Please send the price details.","shortlist":"Please send me a shortlist.",
    "second_opinion":"Please look at this home with me."}';
  attr_keys constant text[] := array['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
    'gclid', 'fbclid', 'referrer', 'landing_page'];
  email_re constant text := '^[a-z0-9._%+''-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$';
  extra jsonb := '{}'::jsonb;
  attr jsonb := '{}'::jsonb;
  locs jsonb := '[]'::jsonb;
  pl jsonb;
  k text;
  v text;
  r text;
  em text;
  d jsonb := case when jsonb_typeof(details) = 'object' then details else '{}'::jsonb end;
  ch public.contact_channel;
  calls boolean;
  ver text;
begin
  if not coalesce(consent, false) then raise exception 'consent is needed'; end if;
  -- Signed in: the account's name, mobile and email fill what the form leaves out (BL-QA-002).
  if uid is not null then
    select * into prof from public.profiles where id = uid;
    select u.email into acct_email from auth.users u where u.id = uid;
    if char_length(nm) < 2 then nm := btrim(regexp_replace(coalesce(prof.full_name, ''), '\s+', ' ', 'g')); end if;
  end if;
  if char_length(nm) < 2 or char_length(nm) > 120 then raise exception 'name is needed'; end if;
  if intent is null or not (intent = any (intents)) then raise exception 'unknown request'; end if;
  -- Mobile: optional, but checked when given.
  if raw_phone <> '' then
    if digits ~ '^(91|0)?[6-9][0-9]{9}$' then ph := '+91' || right(digits, 10);
    elsif raw_phone like '+%' and digits ~ '^[1-9][0-9]{10,14}$' then ph := '+' || digits;
    else raise exception 'phone check failed'; end if;
  end if;
  -- Email: optional, but it must look like one address when given.
  if jsonb_typeof(d -> 'email') = 'string' and btrim(d ->> 'email') <> '' then
    em := lower(btrim(d ->> 'email'));
    if char_length(em) > 254 or em !~ email_re then raise exception 'email check failed'; end if;
  end if;
  if uid is not null then
    if ph is null and coalesce(prof.phone, '') ~ '^\+[0-9]{11,15}$' then ph := prof.phone; end if;
    if em is null and lower(coalesce(acct_email, '')) ~ email_re and char_length(acct_email) <= 254 then em := lower(acct_email); end if;
  end if;
  if ph is null and em is null then raise exception 'contact is needed'; end if;
  -- Email only: the reply goes by email. A call back is a phone call when there is a number.
  -- Otherwise WhatsApp or phone, as chosen; pages from before this change sent no choice.
  ch := case when ph is null then 'email'
             when intent = 'callback' then 'phone'
             when d ->> 'contact_channel' = 'whatsapp' then 'whatsapp'
             when d ->> 'contact_channel' = 'email' and em is not null then 'email'
             else 'phone' end::public.contact_channel;
  calls := ph is not null and (ch = 'phone' or (jsonb_typeof(d -> 'call_opt_in') = 'boolean' and (d ->> 'call_opt_in')::boolean));
  ver := case when coalesce(d ->> 'consent_version', '') ~ '^[A-Za-z0-9._-]{1,20}$' then d ->> 'consent_version' else 'draft-1' end;
  for k in select jsonb_object_keys(d) loop
    if k = any (array['budget', 'area', 'home', 'timeline', 'unit', 'visit_day', 'open_items', 'property_type', 'configuration'])
       and jsonb_typeof(d -> k) = 'string' and btrim(d ->> k) <> '' then
      extra := extra || jsonb_build_object(k, left(btrim(d ->> k), 200));
    end if;
  end loop;
  if d ->> 'purpose' in ('self_use', 'investment') then extra := extra || jsonb_build_object('purpose', d ->> 'purpose'); end if;
  if jsonb_typeof(d -> 'locations') = 'array' then
    for v in select distinct on (lower(btrim(x))) left(btrim(x), 60)
               from jsonb_array_elements_text(case when jsonb_array_length(d -> 'locations') <= 20 then d -> 'locations' else '[]' end) as t(x)
              where btrim(x) <> '' order by lower(btrim(x)) limit 8 loop
      locs := locs || to_jsonb(v);
    end loop;
    if jsonb_array_length(locs) > 0 then extra := extra || jsonb_build_object('locations', locs); end if;
  end if;
  if em is not null then extra := extra || jsonb_build_object('email', em); end if;
  if jsonb_typeof(d -> 'attribution') = 'object' then
    foreach k in array attr_keys loop
      if jsonb_typeof(d -> 'attribution' -> k) = 'string' and btrim(d -> 'attribution' ->> k) <> '' then
        attr := attr || jsonb_build_object(k, left(btrim(d -> 'attribution' ->> k), 200));
      end if;
    end loop;
  end if;
  pl := extra || jsonb_build_object('intent', intent,
                                    'message', left(coalesce(nullif(btrim(message), ''), default_msg ->> intent), 1000),
                                    'page', left(coalesce(page, ''), 120),
                                    'call_opt_in', calls);
  if attr <> '{}'::jsonb then pl := pl || jsonb_build_object('attribution', attr); end if;
  -- The same request again from the same mobile (or, with no mobile, the same email): hand back the first reference
  -- and save nothing new, so a repeated tap never makes a second lead.
  select b.ref into r from public.briefs b
   where ((ph is not null and b.contact_phone = ph)
          or (ph is null and b.contact_phone is null and lower(b.payload ->> 'email') = em))
     and b.created_at > now() - interval '24 hours'
     and b.status not in ('closed', 'withdrawn')
     and b.payload ->> 'intent' = intent
     and coalesce(b.project_id, '') = coalesce(nullif(project, ''), '')
     and b.contact_channel = ch
     and (b.payload - 'page' - 'attribution') = (pl - 'page' - 'attribution')
   order by b.created_at desc limit 1;
  if r is not null then return r; end if;
  if (select count(*) from public.briefs b
       where ((ph is not null and b.contact_phone = ph) or (em is not null and lower(b.payload ->> 'email') = em))
         and b.created_at > now() - interval '10 minutes') >= 3
     or (select count(*) from public.briefs b where b.source like 'website: %' and b.created_at > now() - interval '5 minutes') >= 60 then
    raise exception 'too many requests';
  end if;
  insert into public.briefs (user_id, kind, project_id, payload, contact_channel, contact_time, source,
                             contact_name, contact_phone, consent_wording, consent_version, confidential)
  values (uid, 'general_enquiry', nullif(project, ''), pl,
          ch, left(nullif(btrim(preferred_time), ''), 80), 'website: ' || intent,
          nm, ph, left(consent_wording, 1000), ver, false)
  returning ref into r;
  return r;
end $$;
revoke all on function public.submit_lead(text, text, text, boolean, text, text, text, text, jsonb, text) from public;
grant execute on function public.submit_lead(text, text, text, boolean, text, text, text, text, jsonb, text) to anon, authenticated, service_role;

/* ===================== BL-QA-006: builder master ===================== */
create table if not exists public.builders (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  -- The same builder however it is typed: case and extra spaces do not make a second one.
  name_key text generated always as (lower(regexp_replace(btrim(name), '\s+', ' ', 'g'))) stored,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now()
);
create unique index if not exists builders_name_key_idx on public.builders (name_key);

create or replace function private.builders_before() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  new.name := btrim(regexp_replace(coalesce(new.name, ''), '\s+', ' ', 'g'));
  if tg_op = 'INSERT' then new.created_by := coalesce(new.created_by, auth.uid()); new.created_at := now(); end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists builders_before on public.builders;
create trigger builders_before before insert or update on public.builders for each row execute function private.builders_before();
drop trigger if exists builders_audit on public.builders;
create trigger builders_audit after insert or update or delete on public.builders for each row execute function public.audit_row();

alter table public.builders enable row level security;
-- Everyone who works on listings reads the list; Sales and Content Manager (and Super Admin) add builders;
-- only a Super Admin renames one, because a new name changes every listing that uses it, published ones included.
drop policy if exists builders_read on public.builders;
create policy builders_read on public.builders for select to authenticated
  using (private.has_role('listings_editor') or private.has_role('approver') or private.has_role('advisor'));
drop policy if exists builders_add on public.builders;
create policy builders_add on public.builders for insert to authenticated with check (private.has_role('listings_editor'));
drop policy if exists builders_rename on public.builders;
create policy builders_rename on public.builders for update to authenticated
  using (private.has_role('admin')) with check (private.has_role('admin'));
revoke all on public.builders from anon, authenticated;
grant select (id, name, name_key, created_at, updated_at) on public.builders to authenticated;
grant insert (name) on public.builders to authenticated;
grant update (name) on public.builders to authenticated;

alter table public.projects add column if not exists builder_id uuid references public.builders(id) on delete restrict;
create index if not exists projects_builder_idx on public.projects (builder_id);
grant select (builder_id) on public.projects to anon, authenticated;
grant insert (builder_id), update (builder_id) on public.projects to authenticated;

-- A listing's developer name always comes from its builder, so names match across listings and the Homes filters.
-- A save that only sends the developer as text (an older page, or a change request) is matched to the builder of that
-- name, which is added when it is new.
create or replace function private.project_builder() returns trigger language plpgsql security definer set search_path to '' as $$
declare
  b public.builders;
  txt text := btrim(regexp_replace(coalesce(new.developer, ''), '\s+', ' ', 'g'));
begin
  if tg_op = 'UPDATE' and new.builder_id is not distinct from old.builder_id and new.developer is distinct from old.developer then
    new.builder_id := null;
  end if;
  if new.builder_id is not null then
    select * into b from public.builders where id = new.builder_id;
    if not found then raise exception 'unknown builder'; end if;
  elsif txt <> '' then
    select * into b from public.builders where name_key = lower(txt);
    if not found then insert into public.builders (name) values (txt) returning * into b; end if;
  else
    return new;
  end if;
  new.builder_id := b.id;
  new.developer := b.name;
  return new;
end $$;
drop trigger if exists projects_builder on public.projects;
create trigger projects_builder before insert or update of builder_id, developer on public.projects
  for each row execute function private.project_builder();

-- Renaming a builder renames it on every listing that uses it.
create or replace function private.builder_renamed() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.name is distinct from old.name then
    update public.projects set developer = new.name where builder_id = new.id and developer is distinct from new.name;
  end if;
  return new;
end $$;
drop trigger if exists builders_renamed on public.builders;
create trigger builders_renamed after update of name on public.builders for each row execute function private.builder_renamed();

-- Existing listings: one builder per distinct developer name (the most used spelling wins), then link each listing.
insert into public.builders (name)
select distinct on (k) d from (
  select btrim(regexp_replace(developer, '\s+', ' ', 'g')) d, lower(btrim(regexp_replace(developer, '\s+', ' ', 'g'))) k, count(*) c
    from public.projects where nullif(btrim(developer), '') is not null group by 1, 2) x
 order by k, c desc, d
on conflict (name_key) do nothing;
update public.projects p set builder_id = b.id
  from public.builders b
 where p.builder_id is null and nullif(btrim(p.developer), '') is not null
   and b.name_key = lower(btrim(regexp_replace(p.developer, '\s+', ' ', 'g')));
