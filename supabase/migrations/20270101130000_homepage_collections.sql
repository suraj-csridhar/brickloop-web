-- 1 Jan 2027 (Suraj): Residential Discovery and Listings Revamp. Homes are grouped on the homepage into seven collections,
-- First Look first, then six lifestyle collections. Property type and subtype become their own fields.
-- Additive only: no listing, enquiry, photo or document is changed or removed, except that each listing's property subtype
-- is filled from its existing project type (apartment -> Apartment, villa -> Independent Villa, rowvilla -> Row Villa,
-- villament -> Villament, plot -> Residential Plot). No listing is put in a collection by this migration.
-- Rollback: supabase/rollback/20270101130000_homepage_collections.sql. Tests: tests/collections-db.sh.

-- 1. The seven collections. Fixed keys; a Super Admin edits the name, the write-up, the order and whether it shows.
--    First Look always shows and always comes first (display_order 0).
create table if not exists public.homepage_collections (
  key text primary key check (key in ('first_look', 'first_address', 'closer_to_life', 'room_to_grow', 'world_of_your_own', 'beyond_the_city', 'long_view')),
  name text not null check (char_length(name) between 2 and 60 and name ~ '[^[:space:]]'),
  write_up text check (write_up is null or (char_length(write_up) between 1 and 300 and write_up ~ '[^[:space:]]')),
  accent text check (accent is null or (char_length(accent) between 1 and 120 and accent ~ '[^[:space:]]')),
  display_order integer not null check (display_order between 0 and 99),
  visible boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  constraint homepage_collections_first_look check (
    (key = 'first_look' and display_order = 0 and visible) or (key <> 'first_look' and display_order >= 1))
);
comment on table public.homepage_collections is 'Homepage collections (1 Jan 2027). Seven fixed keys; First Look is always first and always shown.';

insert into public.homepage_collections (key, name, write_up, accent, display_order) values
  ('first_look', 'First Look', 'The beginnings of something new.', 'Newly Arrived. Carefully Considered.', 0),
  ('first_address', 'The First Address', 'Your first set of keys changes everything.', null, 1),
  ('closer_to_life', 'Closer to Life', 'Less time in traffic. More time for everything else.', null, 2),
  ('room_to_grow', 'Room to Grow', 'For the family you have. And the life you''re building.', null, 3),
  ('world_of_your_own', 'A World of Your Own', 'Your own entrance. Your own garden. Your own rhythm.', null, 4),
  ('beyond_the_city', 'Beyond the City', 'Somewhere to slow down. Something to make your own.', null, 5),
  ('long_view', 'The Long View', 'Look beyond today''s price tag.', null, 6)
on conflict (key) do nothing;

alter table public.homepage_collections enable row level security;
drop policy if exists homepage_collections_read on public.homepage_collections;
create policy homepage_collections_read on public.homepage_collections for select using (true);
drop policy if exists homepage_collections_edit on public.homepage_collections;
create policy homepage_collections_edit on public.homepage_collections for update
  using (private.has_role('admin')) with check (private.has_role('admin'));
revoke all on public.homepage_collections from anon, authenticated;
grant select on public.homepage_collections to anon, authenticated;
grant update (name, write_up, accent, display_order, visible) on public.homepage_collections to authenticated;

create or replace function private.homepage_collection_touch()
returns trigger language plpgsql set search_path to '' as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists homepage_collections_touch on public.homepage_collections;
create trigger homepage_collections_touch before update on public.homepage_collections
  for each row execute function private.homepage_collection_touch();
drop trigger if exists homepage_collections_audit on public.homepage_collections;
create trigger homepage_collections_audit after insert or update or delete on public.homepage_collections
  for each row execute function public.audit_row();

-- 2. Listing fields. One collection per listing (a single column, so a home can never sit in two); a launch
--    classification only inside First Look; an order inside the collection; and the property subtype.
alter table public.projects
  add column if not exists homepage_collection text references public.homepage_collections (key),
  add column if not exists launch_classification text,
  add column if not exists collection_order integer,
  add column if not exists property_subtype text;

alter table public.projects drop constraint if exists projects_launch_classification_check;
alter table public.projects add constraint projects_launch_classification_check
  check (launch_classification is null or launch_classification in ('eoi', 'newly_launched'));
-- First Look needs a classification; no other collection may have one.
alter table public.projects drop constraint if exists projects_launch_classification_first_look;
alter table public.projects add constraint projects_launch_classification_first_look
  check (coalesce(homepage_collection = 'first_look', false) = (launch_classification is not null));
alter table public.projects drop constraint if exists projects_collection_order_range;
alter table public.projects add constraint projects_collection_order_range
  check (collection_order is null or collection_order between 1 and 999);
alter table public.projects drop constraint if exists projects_property_subtype_check;
alter table public.projects add constraint projects_property_subtype_check
  check (property_subtype is null or property_subtype in ('apartment', 'duplex', 'penthouse', 'independent_villa', 'row_villa',
    'villament', 'courtyard_villa', 'residential_plot', 'villa_plot', 'farmhouse', 'managed_farmland', 'weekend_home'));
create index if not exists projects_homepage_collection_idx on public.projects (homepage_collection, collection_order);

-- 3. Collection rules on every save.
--    Leaving First Look clears the launch classification. Moving to another collection puts the home at the end of it.
--    A real listing is published only with a collection, and a published listing keeps one. Listings published before
--    this change keep their publication until someone reviews them (they show under All homes meanwhile).
--    The subtype sets the project type the rest of the site already reads (apartment, villa, rowvilla, villament, plot, farm).
create or replace function private.check_homepage_collection()
returns trigger language plpgsql set search_path to '' as $$
begin
  if new.homepage_collection is distinct from 'first_look' then new.launch_classification := null; end if;
  if tg_op = 'UPDATE' and new.homepage_collection is distinct from old.homepage_collection
     and new.collection_order is not distinct from old.collection_order then
    new.collection_order := null;
  end if;
  if new.homepage_collection is null then new.collection_order := null; end if;
  if not new.is_sample and new.listing_state = 'published' and new.homepage_collection is null
     and (tg_op = 'INSERT' or old.listing_state <> 'published' or old.homepage_collection is not null) then
    raise exception 'Choose a homepage collection before publishing this listing.';
  end if;
  if new.property_subtype is not null and (tg_op = 'INSERT' or new.property_subtype is distinct from old.property_subtype) then
    new.home_type := case
      when new.property_subtype in ('apartment', 'duplex', 'penthouse') then 'apartment'
      when new.property_subtype in ('independent_villa', 'courtyard_villa') then 'villa'
      when new.property_subtype = 'row_villa' then 'rowvilla'
      when new.property_subtype = 'villament' then 'villament'
      when new.property_subtype in ('residential_plot', 'villa_plot') then 'plot'
      else 'farm' end;
  end if;
  return new;
end $$;
drop trigger if exists projects_collection on public.projects;
create trigger projects_collection before insert or update on public.projects
  for each row execute function private.check_homepage_collection();

-- 4. Fill the subtype from the existing project type, without guessing: only the five known types are mapped.
update public.projects set property_subtype = case home_type
    when 'apartment' then 'apartment' when 'villa' then 'independent_villa' when 'rowvilla' then 'row_villa'
    when 'villament' then 'villament' when 'plot' then 'residential_plot' end
 where property_subtype is null and home_type in ('apartment', 'villa', 'rowvilla', 'villament', 'plot');

-- projects uses column grants: the new columns need their own, like every other column.
grant select (homepage_collection, launch_classification, collection_order, property_subtype) on public.projects to anon, authenticated;
grant insert (homepage_collection, launch_classification, collection_order, property_subtype),
      update (homepage_collection, launch_classification, collection_order, property_subtype) on public.projects to authenticated;

-- 5. The CRM queue carries the listing's context with every enquiry about a home: its homepage collection,
--    launch classification and property type, as they were when the enquiry arrived, and the lead source.
--    Everything else in briefs_enqueue is as it was (definition of 24 Dec 2026).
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
  pr record;
begin
  select p.name, p.homepage_collection, p.launch_classification, p.property_subtype, c.name as collection_name
    into pr from public.projects p left join public.homepage_collections c on c.key = p.homepage_collection
   where p.id = new.project_id;
  if not new.confidential then
    req := jsonb_strip_nulls(jsonb_build_object(
      'purpose', pl -> 'purpose', 'locations', pl -> 'locations', 'area', pl -> 'area',
      'property_type', pl -> 'property_type', 'configuration', pl -> 'configuration', 'home', pl -> 'home',
      'budget', pl -> 'budget', 'timeline', pl -> 'timeline',
      'service', pl -> 'service', 'role', pl -> 'role', 'location', pl -> 'location', 'extent', pl -> 'extent',
      'extent_unit', pl -> 'extent_unit', 'structure', pl -> 'structure', 'area_sqft', pl -> 'area_sqft', 'lease_type', pl -> 'lease_type',
      'concerns', pl -> 'concerns', 'concern_other', pl -> 'concern_other', 'no_shortlist', pl -> 'no_shortlist',
      'homes', (select jsonb_agg(case when e ? 'project_id' then e || jsonb_strip_nulls(jsonb_build_object('project_name',
                  (select pr2.name from public.projects pr2 where pr2.id = e ->> 'project_id'))) else e end)
                from jsonb_array_elements(case when jsonb_typeof(pl -> 'homes') = 'array' then pl -> 'homes' else '[]'::jsonb end) e),
      'followup_q', pl -> 'followup_q', 'followup', pl -> 'followup', 'life_profile', pl -> 'life_profile'));
    summary := concat_ws(' · ',
      'Unsure about: ' || nullif((select string_agg(x, ', ') from jsonb_array_elements_text(
                      case when jsonb_typeof(pl -> 'concerns') = 'array' then pl -> 'concerns' else '[]' end) as t(x)), ''),
      case when pl ->> 'no_shortlist' = 'true' then 'Not shortlisted yet' end,
      case pl ->> 'service' when 'land_acquisition' then 'Land Acquisition' when 'retail_leasing' then 'Retail Leasing' end,
      'Role: ' || (pl ->> 'role'),
      'Location: ' || (pl ->> 'location'),
      'Extent: ' || nullif(concat_ws(' ', pl ->> 'extent', pl ->> 'extent_unit'), ''),
      'Structure: ' || (pl ->> 'structure'),
      'Area: ' || (pl ->> 'area_sqft') || ' sq ft',
      'Lease: ' || (pl ->> 'lease_type'),
      case pl ->> 'purpose' when 'self_use' then 'Buying to live in' when 'investment' then 'Buying as an investment' end,
      'Budget: ' || (pl ->> 'budget'),
      'Areas: ' || nullif(concat_ws(', ', (select string_agg(x, ', ') from jsonb_array_elements_text(
                      case when jsonb_typeof(pl -> 'locations') = 'array' then pl -> 'locations' else '[]' end) as t(x)), pl ->> 'area'), ''),
      'Type: ' || (pl ->> 'property_type'),
      'Size: ' || (pl ->> 'configuration'),
      'Home: ' || (pl ->> 'home'),
      case when pl ? 'service' then 'Timeline: ' else 'Buying: ' end || (pl ->> 'timeline'));
  end if;
  consent := case when new.consent_wording is not null
    then jsonb_strip_nulls(jsonb_build_object('version', coalesce(new.consent_version, 'unversioned'), 'recorded_at', new.created_at,
                                              'record', 'enquiry ' || new.ref))
    else private.consent_record(new.user_id, 'contact_' || new.contact_channel::text, new.created_at) end
    || jsonb_strip_nulls(jsonb_build_object('given_at', pl -> 'consent_at', 'scope', pl -> 'consent_scope'));
  ctx := jsonb_strip_nulls(jsonb_build_object(
    'ref', new.ref, 'kind', new.kind::text, 'intent', pl ->> 'intent', 'project_id', new.project_id,
    'project_name', pr.name, 'lead_source', new.source,
    'homepage_collection', pr.collection_name,
    'launch_classification', case pr.launch_classification when 'eoi' then 'EOI' when 'newly_launched' then 'Newly launched' end,
    'listing_type', case pr.property_subtype
      when 'apartment' then 'Apartment' when 'duplex' then 'Duplex' when 'penthouse' then 'Penthouse'
      when 'independent_villa' then 'Independent Villa' when 'row_villa' then 'Row Villa' when 'villament' then 'Villament'
      when 'courtyard_villa' then 'Courtyard Villa' when 'residential_plot' then 'Residential Plot' when 'villa_plot' then 'Villa Plot'
      when 'farmhouse' then 'Farmhouse' when 'managed_farmland' then 'Managed Farmland' when 'weekend_home' then 'Weekend Home' end,
    'submitted_at', new.created_at, 'confidential', new.confidential, 'consent', consent))
    || case when new.confidential then '{}'::jsonb else jsonb_strip_nulls(jsonb_build_object(
      'message', left(pl ->> 'message', 2000), 'page', left(pl ->> 'page', 120), 'unit', pl ->> 'unit', 'visit_day', pl ->> 'visit_day',
      'preferred_time', new.contact_time, 'open_items', pl ->> 'open_items', 'source', pl ->> 'source',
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

notify pgrst, 'reload schema';
