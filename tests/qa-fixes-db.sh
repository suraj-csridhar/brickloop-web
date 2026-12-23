#!/bin/sh
# QA fixes (23 Dec 2026): database checks on a throwaway local PostgreSQL. Nothing here touches Supabase.
# Usage: PGHOST=/tmp PGPORT=5499 PGUSER=postgres sh tests/qa-fixes-db.sh
# Builds the live enquiry and CRM definitions from the test fixtures, applies the QA migration, runs
# supabase/tests/qa_fixes_test.sql, then applies the rollback. Stops at the first failure.
set -e
cd "$(dirname "$0")/.."
DB=bl_qa_$$
createdb "$DB"
trap 'dropdb --if-exists "$DB"' EXIT
run() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$1" >/dev/null; }
run supabase/tests/leads_baseline.sql
run supabase/migrations/20261221025224_requirement_capture.sql
run supabase/tests/qa_fixes_stub.sql
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "grant execute on function public.claim_outbox(integer) to service_role;" >/dev/null
run supabase/migrations/20261221035921_crm_sync.sql
run supabase/migrations/20261223100000_qa_fixes.sql
echo "  ok the QA migration applies on top of the live definitions"
OUT=$(psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/qa_fixes_test.sql 2>&1) || { echo "$OUT" | grep -v '^$'; echo "FAILED"; exit 1; }
echo "$OUT" | sed -n 's/.*NOTICE:  \(ok .*\)/  \1/p'
run supabase/migrations/20261223100000_qa_fixes.sql
echo "  ok the QA migration can be applied twice"
run supabase/rollback/20261223100000_qa_fixes.sql
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "do \$\$ begin
  if exists (select 1 from information_schema.tables where table_name = 'builders') then raise exception 'builders left after rollback'; end if;
  perform public.submit_lead('Roll Back', '98450 00000', 'callback', true, 'I agree that Brickloop may contact me about this request.');
end \$\$;" >/dev/null
echo "  ok the rollback applies and the old enquiry function works again"
