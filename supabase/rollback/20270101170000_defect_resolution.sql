-- Undo 20270101170000_defect_resolution.sql. Listings, media, enquiries and EOIs stay; the old free-text possession was
-- never changed, so nothing needs restoring there. Document requests are dropped (their enquiries stay in briefs).
drop trigger if exists briefs_documents on public.briefs;
drop function if exists private.brief_documents();
drop table if exists public.document_requests;
drop function if exists private.document_request_touch();
drop function if exists public.listing_review_list();
drop trigger if exists briefs_eoi_request on public.briefs;
drop function if exists private.brief_eoi_request();
drop trigger if exists eois_receipt on public.eois;
drop function if exists private.check_eoi_receipt();
drop trigger if exists projects_rules on public.projects;
drop function if exists private.check_listing_rules();
drop function if exists private.parse_possession(text, text);

-- The EOI check as it was before 1 Jan 2027
create or replace function public.eois_before_insert()
 returns trigger language plpgsql security definer set search_path to '' as $function$
declare route text;
begin
  select eoi_route into route from public.projects
   where id = new.project_id and listing_state = 'published' and eoi_open and accepts_enquiries;
  if not found then
    raise exception 'this project is not taking EOIs';
  end if;
  if auth.uid() is not null and not private.is_staff() then
    if new.user_id is distinct from auth.uid() then raise exception 'records can only be created for yourself'; end if;
    new.status := 'registered';
    new.developer_receipt := 'not_sent';
    new.assigned_advisor := null;
    new.withdrawn_at := null;
  end if;
  new.eoi_type := coalesce(nullif(new.eoi_type, ''), route, 'Standard');
  new.created_at := now();
  new.updated_at := now();
  return new;
end $function$;

alter table public.listing_media drop column if exists source_note;
alter table public.projects
  drop column if exists possession_status, drop column if exists possession_date, drop column if exists possession_precision,
  drop column if exists possession_registered, drop column if exists possession_phases, drop column if exists possession_legacy,
  drop column if exists possession_review, drop column if exists display_location, drop column if exists rera_verified_on,
  drop column if exists rera_verified_by, drop column if exists rera_exempt_reason, drop column if exists developer_eoi_status,
  drop column if exists eoi_opens_on, drop column if exists eoi_closes_on, drop column if exists eoi_approved_at,
  drop column if exists eoi_approved_by, drop column if exists brochure_availability, drop column if exists layout_availability,
  drop column if exists research;
notify pgrst, 'reload schema';
