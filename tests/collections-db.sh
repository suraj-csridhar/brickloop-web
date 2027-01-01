#!/bin/sh
# 1 Jan 2027: homepage collections and property types on a throwaway local PostgreSQL. Nothing here touches Supabase.
# Usage: PGUSER=postgres sh tests/collections-db.sh
set -e
cd "$(dirname "$0")/.."
DB=bl_collections_$$
createdb "$DB"
trap 'dropdb --if-exists "$DB"' EXIT
run() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$1" >/dev/null; }
mig() { grep -v '^create extension' "$1" | PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 -d "$DB" >/dev/null; }
# The live enquiry chain, as in tests/brochure-notify-db.sh
run supabase/tests/leads_baseline.sql
run supabase/tests/service_enquiries_stub.sql
run supabase/migrations/20261221025224_requirement_capture.sql
run supabase/tests/qa_fixes_stub.sql
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "grant execute on function public.claim_outbox(integer) to service_role;" >/dev/null
run supabase/migrations/20261221035921_crm_sync.sql
run supabase/migrations/20261223043436_qa_fixes.sql
run supabase/migrations/20261223132952_service_enquiries.sql
run supabase/migrations/20261224185025_second_opinion_request.sql
run supabase/migrations/20261225050716_crm_activation.sql
run supabase/tests/brochure_notify_stub.sql
mig supabase/migrations/20261231040000_brochure_notify.sql
run supabase/tests/collections_stub.sql
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "insert into public.projects (id, name, listing_state, home_type, is_sample) values
  ('old-pub', 'Old Published', 'published', 'apartment', false), ('p-draft', 'Draft One', 'draft', 'plot', false),
  ('p-draft2', 'Draft Two', 'draft', 'villament', false), ('p-sample', 'Sample', 'draft', 'rowvilla', true);" >/dev/null
mig supabase/migrations/20270101130000_homepage_collections.sql
psql -X -q -At -d "$DB" -c "select string_agg(id || '=' || property_subtype, ' ' order by id) from public.projects" | grep -qx 'old-pub=apartment p-draft=residential_plot p-draft2=villament p-sample=row_villa'
echo "  ok the migration applies on top of the live definitions and fills each subtype from its project type"
OUT=$(psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/collections_test.sql 2>&1) || { echo "$OUT" | grep -v '^$'; echo "FAILED"; exit 1; }
echo "$OUT" | sed -n 's/.*NOTICE:  \(ok .*\)/  \1/p; s/.*NOTICE:  \(ALL PASSED\)/  \1/p'
mig supabase/migrations/20270101130000_homepage_collections.sql
echo "  ok the migration can be applied twice"
run supabase/rollback/20270101130000_homepage_collections.sql
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "do \$\$ begin
  if exists (select 1 from information_schema.tables where table_name = 'homepage_collections') then raise exception 'table left after rollback'; end if;
  if exists (select 1 from information_schema.columns where table_name = 'projects' and column_name = 'homepage_collection') then raise exception 'column left'; end if;
  perform public.submit_lead('Roll Back', '98450 00000', 'site_visit', true, 'I agree that Brickloop may contact me about this request.', 'old-pub');
  if (select payload -> 'context' ->> 'project_name' from public.outbox order by id desc limit 1) <> 'Old Published' then raise exception 'enqueue after rollback'; end if;
end \$\$;" >/dev/null
echo "  ok the rollback applies and enquiries still reach the CRM queue"
