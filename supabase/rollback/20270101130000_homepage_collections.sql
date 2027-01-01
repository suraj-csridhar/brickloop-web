-- Undo 20270101130000_homepage_collections.sql. Pair with the previous app.js, boot.js, pages.js, account.js and index.html release.
-- This removes every listing's homepage collection, launch classification, order in its collection and property subtype,
-- and the seven collections' names and write-ups. Export them first if they may be needed again:
--   select id, homepage_collection, launch_classification, collection_order, property_subtype from public.projects;
--   select * from public.homepage_collections;
-- Listings, photos, documents and enquiries are untouched. home_type keeps the value the subtype last gave it.
begin;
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
      'budget', pl -> 'budget', 'timeline', pl -> 'timeline',
      'service', pl -> 'service', 'role', pl -> 'role', 'location', pl -> 'location', 'extent', pl -> 'extent',
      'extent_unit', pl -> 'extent_unit', 'structure', pl -> 'structure', 'area_sqft', pl -> 'area_sqft', 'lease_type', pl -> 'lease_type',
      'concerns', pl -> 'concerns', 'concern_other', pl -> 'concern_other', 'no_shortlist', pl -> 'no_shortlist',
      'homes', (select jsonb_agg(case when e ? 'project_id' then e || jsonb_strip_nulls(jsonb_build_object('project_name',
                  (select pr.name from public.projects pr where pr.id = e ->> 'project_id'))) else e end)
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
    'project_name', (select pr.name from public.projects pr where pr.id = new.project_id),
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


drop trigger if exists projects_collection on public.projects;
drop function if exists private.check_homepage_collection();
alter table public.projects drop constraint if exists projects_launch_classification_first_look;
drop index if exists public.projects_homepage_collection_idx;
alter table public.projects
  drop column if exists homepage_collection,
  drop column if exists launch_classification,
  drop column if exists collection_order,
  drop column if exists property_subtype;
drop table if exists public.homepage_collections;
drop function if exists private.homepage_collection_touch();
notify pgrst, 'reload schema';
commit;
