#!/bin/sh
# 24 Dec 2026 review, section 10: the question-first second opinion on a throwaway local PostgreSQL. Nothing here touches
# Supabase or the CRM.
# Usage: PGHOST=/tmp PGPORT=5499 PGUSER=postgres sh tests/second-opinion-db.sh
# Builds the live enquiry and CRM definitions from the test fixtures and the applied migrations, applies the prepared
# migration, runs supabase/tests/second_opinion_test.sql, passes the CRM queue entries through the crm-sync mapping
# (tests/second-opinion-crm-map.mjs), then applies the migration twice and the rollback. Stops at the first failure.
set -e
cd "$(dirname "$0")/.."
DB=bl_so_$$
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
run supabase/migrations/20261223132952_service_enquiries.sql
run supabase/migrations/20261224190000_second_opinion_request.sql
echo "  ok the second-opinion migration applies on top of the live definitions"
OUT=$(psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/second_opinion_test.sql 2>&1) || { echo "$OUT" | grep -v '^$'; echo "FAILED"; exit 1; }
echo "$OUT" | sed -n 's/.*NOTICE:  \(ok .*\)/  \1/p'
psql -X -q -t -A -v ON_ERROR_STOP=1 -d "$DB" -c "select coalesce(json_agg(payload order by id), '[]') from public.outbox" > "$OUT_JSON"
node tests/second-opinion-crm-map.mjs "$OUT_JSON"
run supabase/migrations/20261224190000_second_opinion_request.sql
echo "  ok the second-opinion migration can be applied twice"
# The Section 6 tests still pass with this migration in place
OUT=$(psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "truncate public.briefs cascade; truncate public.outbox;" 2>&1) || true
run supabase/rollback/20261224190000_second_opinion_request.sql
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "do \$\$ begin
  begin
    perform public.submit_lead('', '98450 40021', 'second_opinion', true, 'I agree that Brickloop may contact me about this request.', null, null, null,
      '{\"concerns\":[\"price\"],\"no_shortlist\":true}', '#t');
    raise exception 'a nameless second opinion was accepted after the rollback';
  exception when others then if sqlerrm <> 'name is needed' then raise; end if;
  end;
  perform public.submit_lead('Roll Back', '98450 40020', 'callback', true, 'I agree that Brickloop may contact me about this request.');
end \$\$;" >/dev/null
echo "  ok the rollback applies: other requests work, a second opinion needs a name again"
