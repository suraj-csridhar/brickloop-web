#!/bin/sh
# Section 6 (23 Dec 2026): Land Acquisition and Retail Leasing enquiries on a throwaway local PostgreSQL. Nothing here
# touches Supabase or the CRM.
# Usage: PGHOST=/tmp PGPORT=5499 PGUSER=postgres sh tests/service-enquiries-db.sh
# Builds the live enquiry and CRM definitions from the test fixtures and the applied migrations, applies the Section 6
# migration, runs supabase/tests/service_enquiries_test.sql, passes the CRM queue entries it made through the crm-sync
# mapping (tests/service-crm-map.mjs), then applies the migration twice and the rollback. Stops at the first failure.
set -e
cd "$(dirname "$0")/.."
DB=bl_s6_$$
OUT_JSON=$(mktemp)
createdb "$DB"
trap 'dropdb --if-exists "$DB"; rm -f "$OUT_JSON"' EXIT
run() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$1" >/dev/null; }
run supabase/tests/leads_baseline.sql
run supabase/tests/service_enquiries_stub.sql
run supabase/migrations/20261221025224_requirement_capture.sql
run supabase/tests/qa_fixes_stub.sql
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "grant execute on function public.claim_outbox(integer) to service_role;" >/dev/null
run supabase/migrations/20261221035921_crm_sync.sql
run supabase/migrations/20261223043436_qa_fixes.sql
run supabase/migrations/20261223100000_service_enquiries.sql
echo "  ok the Section 6 migration applies on top of the live definitions"
OUT=$(psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/service_enquiries_test.sql 2>&1) || { echo "$OUT" | grep -v '^$'; echo "FAILED"; exit 1; }
echo "$OUT" | sed -n 's/.*NOTICE:  \(ok .*\)/  \1/p'
psql -X -q -t -A -v ON_ERROR_STOP=1 -d "$DB" -c "select coalesce(json_agg(payload order by id), '[]') from public.outbox" > "$OUT_JSON"
node tests/service-crm-map.mjs "$OUT_JSON"
run supabase/migrations/20261223100000_service_enquiries.sql
echo "  ok the Section 6 migration can be applied twice"
run supabase/rollback/20261223100000_service_enquiries.sql
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "do \$\$ begin
  begin
    perform public.submit_lead('Roll Back', '98450 00001', 'land_acquisition', true, 'I agree that Brickloop may contact me about this request.',
      null, null, null, '{\"role\":\"landowner\",\"location\":\"Hoskote\",\"extent\":\"1\",\"extent_unit\":\"Acres\",\"structure\":\"Joint venture\"}', '#t');
    raise exception 'a land enquiry was accepted after the rollback';
  exception when others then if sqlerrm <> 'unknown request' then raise; end if;
  end;
  perform public.submit_lead('Roll Back', '98450 00000', 'callback', true, 'I agree that Brickloop may contact me about this request.');
end \$\$;" >/dev/null
echo "  ok the rollback applies: Homes requests work, service requests are refused until it is applied again"
