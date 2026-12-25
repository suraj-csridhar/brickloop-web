#!/bin/sh
# BL-030: brochure requests and the possession status on a throwaway local PostgreSQL. Nothing here touches Supabase.
# Usage: PGHOST=/tmp PGPORT=5499 PGUSER=postgres sh tests/brochure-possession-db.sh
set -e
cd "$(dirname "$0")/.."
DB=bl_030_$$
createdb "$DB"
trap 'dropdb --if-exists "$DB"' EXIT
run() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$1" >/dev/null; }
run supabase/tests/brochure_possession_stub.sql
run supabase/migrations/20261225090000_brochure_requests_possession.sql
echo "  ok the BL-030 migration applies"
OUT=$(psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/brochure_possession_test.sql 2>&1) || { echo "$OUT" | grep -v '^$'; echo "FAILED"; exit 1; }
echo "$OUT" | sed -n 's/.*NOTICE:  \(ok .*\)/  \1/p'
echo "$OUT" | grep -q 'ALL PASSED' || { echo "FAILED"; exit 1; }
run supabase/migrations/20261225090000_brochure_requests_possession.sql
echo "  ok the migration can run a second time"
run supabase/rollback/20261225090000_brochure_requests_possession.sql
psql -X -q -t -A -v ON_ERROR_STOP=1 -d "$DB" -c "select (select public from storage.buckets where id = 'listing-brochures')::text || ',' ||
  (select count(*) from information_schema.columns where table_name = 'projects' and column_name like 'possession_%')::text || ',' ||
  (to_regclass('public.brochure_deliveries') is null)::text" | grep -qx 'true,0,true'
echo "  ok the rollback undoes it"
echo "ALL PASSED"
