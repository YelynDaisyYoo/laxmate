#!/usr/bin/env bash
# 로컬 Postgres(16)에 마이그레이션 전체를 새로 적용하고 v2_checks.sql을 실행한다.
# 사용: PGHOST=/tmp/pg PGPORT=5499 PGUSER=postgres ./supabase/tests/run_local.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
P="psql -v ON_ERROR_STOP=1 -q"
$P -c "drop database if exists laxmate_test" -c "create database laxmate_test"
$P -d laxmate_test -f "$here/local_stub.sql"
for f in "$here"/../migrations/*.sql; do $P -d laxmate_test -f "$f"; done
$P -d laxmate_test -c "grant usage on schema public to authenticated; grant all on all tables in schema public to authenticated; grant all on all sequences in schema public to authenticated;"
psql -d laxmate_test -f "$here/v2_checks.sql"
