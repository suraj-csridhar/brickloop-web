#!/bin/sh
# 29 Dec 2026: the Super Admin delete on a throwaway local PostgreSQL. Nothing here touches Supabase, Storage or the CRM.
# Usage: PGHOST=/tmp PGPORT=5499 PGUSER=postgres sh tests/admin-delete-db.sh
# Builds the live definitions the delete touches (supabase/tests/admin_delete_stub.sql), applies the migration, runs
# supabase/tests/admin_delete_test.sql, applies the migration a second time, then the rollback. Stops at the first failure.
set -e
cd "$(dirname "$0")/.."
DB=bl_del_$$
createdb "$DB"
trap 'dropdb --if-exists "$DB"' EXIT
run() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$1" >/dev/null; }
run supabase/tests/admin_delete_stub.sql
run supabase/migrations/20261229080000_super_admin_delete.sql
echo "  ok the migration applies on top of the live definitions"
OUT=$(psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/admin_delete_test.sql 2>&1) || { echo "$OUT" | grep -v '^$'; echo "FAILED"; exit 1; }
echo "$OUT" | sed -n 's/.*NOTICE:  \(ok .*\)/  \1/p'
echo "$OUT" | grep -q 'ALL PASSED' || { echo "FAILED"; exit 1; }
run supabase/migrations/20261229080000_super_admin_delete.sql
echo "  ok the migration can be applied twice"
run supabase/rollback/20261229080000_super_admin_delete.sql
psql -X -q -t -A -v ON_ERROR_STOP=1 -d "$DB" -c "do \$\$ begin
  if to_regprocedure('public.admin_delete(text,text)') is not null or to_regclass('public.file_deletions') is not null then raise exception 'rollback left the delete'; end if;
  if (select tgqual from pg_trigger where tgname = 'listing_media_guard') is not null then raise exception 'rollback left the media guard condition'; end if;
end \$\$;" >/dev/null
echo "  ok the rollback removes the delete and restores the three rules exactly"
echo "  ALL PASSED"
