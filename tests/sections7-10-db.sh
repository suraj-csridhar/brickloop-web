#!/bin/sh
# Sections 7 to 10 (23 Dec 2026): the compact enquiry form and people and cases, on a throwaway local PostgreSQL. Nothing here
# touches Supabase or the CRM.
# Usage: PGHOST=/tmp/pg PGPORT=5499 PGUSER=postgres sh tests/sections7-10-db.sh
set -e
cd "$(dirname "$0")/.."
DB=bl_s710_$$
createdb "$DB"
trap 'dropdb --if-exists "$DB"' EXIT
run() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$1" >/dev/null; }
run supabase/tests/leads_baseline.sql
run supabase/tests/service_enquiries_stub.sql
run supabase/migrations/20261221025224_requirement_capture.sql
run supabase/tests/qa_fixes_stub.sql
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "grant execute on function public.claim_outbox(integer) to service_role;" >/dev/null
run supabase/migrations/20261221035921_crm_sync.sql
run supabase/migrations/20261223043436_qa_fixes.sql
run supabase/migrations/20261223132952_service_enquiries.sql
run supabase/tests/sections7_10_stub.sql
run supabase/migrations/20261223150000_sections_7_10.sql
echo "  ok the Sections 7 to 10 migration applies on top of the live definitions"
OUT=$(psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/sections7_10_test.sql 2>&1) || { echo "$OUT" | grep -v '^$'; echo "FAILED"; exit 1; }
echo "$OUT" | sed -n 's/.*NOTICE:  \(ok .*\)/  \1/p'
run supabase/migrations/20261223150000_sections_7_10.sql
echo "  ok the migration can be applied twice"
run supabase/rollback/20261223150000_sections_7_10.sql
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "do \$\$ begin
  begin
    perform public.submit_lead('', '98450 00001', 'shortlist', true, 'x');
    raise exception 'a nameless enquiry was accepted after the rollback';
  exception when others then if sqlerrm <> 'name is needed' then raise; end if;
  end;
  if to_regclass('public.editorial_entries') is not null then raise exception 'people and cases still there'; end if;
end \$\$;" >/dev/null
echo "  ok the rollback applies: Section 6 rules are back and people and cases are removed"
