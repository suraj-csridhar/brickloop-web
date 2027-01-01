#!/bin/sh
# 1 Jan 2027: post-revamp defect resolution (structured possession, EOI window, publication rules, document requests)
# on a throwaway local PostgreSQL. Nothing here touches Supabase.
# Usage: PGUSER=postgres sh tests/defects-db.sh
set -e
cd "$(dirname "$0")/.."
DB=bl_defects_$$
createdb "$DB"
trap 'dropdb --if-exists "$DB"' EXIT
q() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@" >/dev/null; }
q -f supabase/tests/defects_stub.sql
q -c "insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000e'), ('00000000-0000-0000-0000-00000000000b');
  insert into public.user_roles values ('00000000-0000-0000-0000-00000000000a', 'admin'), ('00000000-0000-0000-0000-00000000000e', 'listings_editor');
  insert into public.projects (id, name, listing_state, sales_stage, possession, rera_number, checked_on, sources, home_type) values
   ('p-pub-jun', 'Brigade-like', 'draft', 'new_launch', 'Possession Jun 2032', 'R1', current_date, '[\"s\"]', 'apartment'),
   ('p-pub-jul', 'Sobha-like', 'draft', 'under_construction', 'Phase 1 (Wings 1 & 2): Possession July 2032 (31-07-2032)', 'R2', current_date, '[\"s\"]', 'apartment'),
   ('p-ready', 'Ready One', 'draft', 'ready_to_move', 'Ready to move', 'R3', current_date, '[\"s\"]', 'apartment'),
   ('p-readytext', 'Says ready', 'draft', 'under_construction', 'Ready to move', null, null, '[]', 'apartment'),
   ('p-range', 'Range', 'draft', 'under_construction', 'Possession Dec 2028 to Dec 2031, by phase', null, null, '[]', 'apartment'),
   ('p-unset', 'Unset', 'draft', 'pre_launch', null, null, null, '[]', 'apartment');
  update public.projects set listing_state = 'published' where id in ('p-pub-jun', 'p-pub-jul', 'p-ready');"
q -f supabase/migrations/20270101170000_defect_resolution.sql
echo "  ok the migration applies on top of the live definitions"
q -c "insert into public.projects (id, name, sales_stage, rera_number, checked_on, sources) values
  ('p-new', 'New One', 'under_construction', 'R9', current_date, '[\"s\"]'), ('p-eoi', 'EOI One', 'pre_launch', null, null, '[]');"
OUT=$(psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/defects_test.sql 2>&1) || { echo "$OUT" | grep -v '^$'; echo "FAILED"; exit 1; }
echo "$OUT" | sed -n 's/.*NOTICE:  \(ok .*\)/  \1/p; s/.*NOTICE:  \(ALL PASSED\)/  \1/p'
q -f supabase/migrations/20270101170000_defect_resolution.sql
echo "  ok the migration can be applied twice"
q -f supabase/rollback/20270101170000_defect_resolution.sql
q -c "do \$\$ begin
  if exists (select 1 from information_schema.columns where table_name = 'projects' and column_name = 'possession_status') then raise exception 'column left'; end if;
  if exists (select 1 from information_schema.tables where table_name = 'document_requests') then raise exception 'table left'; end if;
  if (select count(*) from public.eois) <> 1 then raise exception 'EOI records lost'; end if;
  if (select possession from public.projects where id = 'p-pub-jul') <> 'Phase 1 (Wings 1 & 2): Possession July 2032 (31-07-2032)' then raise exception 'text lost'; end if;
end \$\$;"
echo "  ok the rollback applies and keeps listings, EOIs and the old possession text"
