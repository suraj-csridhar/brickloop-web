#!/bin/sh
# BL-027: the CRM queue fixes on a throwaway local PostgreSQL. Nothing here touches Supabase or the CRM.
# Usage: PGHOST=/tmp PGPORT=5499 PGUSER=postgres sh tests/crm-activation-db.sh
# Builds the live enquiry and CRM definitions from the fixtures and applied migrations, applies the BL-027 migration,
# runs supabase/tests/crm_activation_test.sql, maps every queue entry with crm-sync, then applies the migration twice and the rollback.
set -e
cd "$(dirname "$0")/.."
DB=bl_crm27_$$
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
run supabase/migrations/20261224185025_second_opinion_request.sql
run supabase/migrations/20261225060000_crm_activation.sql
echo "  ok the BL-027 migration applies on top of the live definitions"
OUT=$(psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/crm_activation_test.sql 2>&1) || { echo "$OUT" | grep -v '^$'; echo "FAILED"; exit 1; }
echo "$OUT" | sed -n 's/.*NOTICE:  \(ok .*\)/  \1/p'
psql -X -q -t -A -v ON_ERROR_STOP=1 -d "$DB" -c "select coalesce(json_agg(payload order by id), '[]') from public.outbox" > "$OUT_JSON"
node -e '
import("./supabase/functions/crm-sync/map.js").then(m => {
  const all = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  for (const p of all) { const r = m.buildLead({ payload: p }); if (r.error) throw new Error("not sendable: " + r.error); if (r.lead.lead_status !== "New" || r.lead.lead_source !== "Brickloop Website") throw new Error("source or status"); }
  console.log("  ok " + all.length + " queue entries map to CRM leads within the contract");
});' "$OUT_JSON"
# Two sync runs at the same moment (the 5-minute schedule and a website nudge): each entry is claimed by one run only.
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "update public.settings set value = '\"on\"' where key = 'crm_delivery';
  insert into public.outbox (source_table, source_id, idempotency_key, payload, state)
  select 'race', gen_random_uuid(), 'race:' || g, '{}'::jsonb, 'pending' from generate_series(1, 20) g;" >/dev/null
claim() { psql -X -q -t -A -v ON_ERROR_STOP=1 -d "$DB" -c "begin; set local role service_role; select id from public.claim_outbox(15); select pg_sleep(1); commit;" | grep -E '^[0-9]+$'; }
A=$(mktemp); B=$(mktemp)
claim > "$A" & claim > "$B" & wait
TOTAL=$(cat "$A" "$B" | wc -l); UNIQ=$(cat "$A" "$B" | sort -u | wc -l)
rm -f "$A" "$B"
[ "$TOTAL" -eq "$UNIQ" ] && [ "$UNIQ" -eq 20 ] || { echo "FAILED: concurrent claims $TOTAL total, $UNIQ unique"; exit 1; }
echo "  ok two runs at once claim 20 entries between them, none twice"
run supabase/migrations/20261225060000_crm_activation.sql
echo "  ok the BL-027 migration can be applied twice"
run supabase/rollback/20261225060000_crm_activation.sql
psql -X -q -t -A -v ON_ERROR_STOP=1 -d "$DB" -c "select count(*) from public.outbox" >/dev/null
echo "  ok the rollback applies and the queue is kept"
