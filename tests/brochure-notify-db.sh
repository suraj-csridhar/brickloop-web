#!/bin/sh
# 31 Dec 2026: the brochure request email on a throwaway local PostgreSQL. Nothing here touches Supabase or Resend.
# Usage: PGHOST=/tmp PGPORT=5499 PGUSER=postgres sh tests/brochure-notify-db.sh
set -e
cd "$(dirname "$0")/.."
DB=bl_brochure_$$
createdb "$DB"
trap 'dropdb --if-exists "$DB"' EXIT
run() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$1" >/dev/null; }
# pg_cron and pg_net are stood in for by the stub, so the migration's create extension lines are left out here.
mig() { grep -v '^create extension' "$1" | PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 -d "$DB" >/dev/null; }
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
echo "  ok the brochure email migration applies on top of the live enquiry definitions"
OUT=$(psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/brochure_notify_test.sql 2>&1) || { echo "$OUT" | grep -v '^$'; echo "FAILED"; exit 1; }
echo "$OUT" | sed -n 's/.*NOTICE:  \(ok .*\)/  \1/p'
mig supabase/migrations/20261231040000_brochure_notify.sql
echo "  ok the migration can be applied twice"
run supabase/rollback/20261231040000_brochure_notify.sql
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "do \$\$ begin
  if exists (select 1 from information_schema.tables where table_name = 'email_notifications') then raise exception 'table left after rollback'; end if;
  perform public.submit_lead('Roll Back', '98450 00000', 'price', true, 'I agree that Brickloop may contact me about this request.', null, null, null,
    '{\"open_items\": \"Brochure and floor plans, by email\", \"email\": \"rb@example.com\"}'::jsonb);
end \$\$;" >/dev/null
echo "  ok the rollback applies and brochure requests still save"
