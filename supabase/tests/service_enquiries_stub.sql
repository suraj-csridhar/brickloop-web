-- Test fixture for Section 6. Not a migration: never apply this file to Supabase.
-- brief_required_keys as it is live in the Brickloop project (read with pg_get_functiondef on 23 Dec 2026). The older
-- leads_baseline.sql copy leaves the account forms' kinds without required fields; the live one requires them, which is
-- why website service enquiries are saved as general_enquiry.
CREATE OR REPLACE FUNCTION public.brief_required_keys(k brief_kind)
 RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path TO ''
AS $function$
  select case k
    when 'general_enquiry'    then array['message']
    when 'second_opinion'     then array['projects']
    when 'requirements'       then array['budget', 'localities', 'configuration', 'possession_by']
    when 'hni_bulk'           then array['capital_range', 'locations', 'unit_mix']
    when 'landowner'          then array['relationship', 'locality', 'extent', 'objective']
    when 'developer_mandate'  then array['locations', 'acreage', 'asset_type', 'deal_structure']
    when 'broker_referral'    then array['referral_type', 'summary']
    when 'commercial_owner'   then array['location', 'area', 'frontage', 'access', 'delivery_status']
    when 'tenant_requirement' then array['catchment', 'area', 'frontage', 'parking', 'budget', 'handover_by']
    when 'virtual_tour'       then array['project_name', 'spaces', 'launch_date']
    when 'interior_advisory'  then array['home_type', 'possession_date', 'budget', 'priorities']
  end;
$function$;
