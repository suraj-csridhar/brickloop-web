#!/bin/sh
# 29 Dec 2026: errors-and-warnings-only logging on a throwaway local PostgreSQL. Nothing here touches Supabase.
# Usage: PGHOST=/tmp PGPORT=5499 PGUSER=postgres sh tests/quiet-logs-db.sh
set -e
cd "$(dirname "$0")/.."
DB=bl_quiet_$$
createdb "$DB"
trap 'dropdb --if-exists "$DB"' EXIT
run() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$1" >/dev/null; }
run supabase/tests/quiet_logs_stub.sql
run supabase/migrations/20261229120000_quiet_logs.sql
FIRST=$(psql -X -q -t -A -d "$DB" -c "select value #>> '{}' from public.settings where key = 'quiet_logs_since'")
echo "  ok the migration applies on top of the live definitions"
OUT=$(psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/quiet_logs_test.sql 2>&1) || { echo "$OUT" | grep -v '^$'; echo "FAILED"; exit 1; }
echo "$OUT" | sed -n 's/.*NOTICE:  \(ok .*\)/  \1/p'
echo "$OUT" | grep -q 'ALL PASSED' || { echo "FAILED"; exit 1; }
psql -X -q -d "$DB" -c "update public.settings set value = to_jsonb('$FIRST'::text) where key = 'quiet_logs_since'" >/dev/null
run supabase/migrations/20261229120000_quiet_logs.sql
[ "$(psql -X -q -t -A -d "$DB" -c "select count(*) from cron.job where jobname = 'brickloop-log-tidy' and command like '%$FIRST%'")" = 1 ] || { echo "FAILED: reapplying moved the start moment"; exit 1; }
echo "  ok applying it again keeps one tidy job and the first start moment"
run supabase/rollback/20261229120000_quiet_logs.sql
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "do \$\$ begin
  delete from public.audit_log; perform public.note_crm_sync_run(true, '{}');
  if not exists (select 1 from public.audit_log) then raise exception 'rollback did not restore logging'; end if;
  if exists (select 1 from cron.job where jobname = 'brickloop-log-tidy') then raise exception 'tidy job left'; end if;
end \$\$;" >/dev/null
echo "  ok the rollback logs every run again and removes the tidy job"
echo "  ALL PASSED"
