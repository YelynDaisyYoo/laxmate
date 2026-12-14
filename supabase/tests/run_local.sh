#!/usr/bin/env bash
# 로컬 Postgres(16)에 마이그레이션 전체를 새로 적용하고 v2_checks.sql을 실행한다.
# 자동 권한 부여가 꺼진 Supabase와 같은 조건(직접 grant 없음)에서 0005의 권한만으로 동작하는지 본다.
# 사용: PGHOST=/tmp/pg PGPORT=5499 PGUSER=postgres ./supabase/tests/run_local.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
P="psql -v ON_ERROR_STOP=1 -q"
$P -c "drop database if exists laxmate_test" -c "create database laxmate_test"
$P -d laxmate_test -f "$here/local_stub.sql"
for f in "$here"/../migrations/*.sql; do $P -d laxmate_test -f "$f"; done
$P -d laxmate_test -f "$here/../seed/drills_v2.sql"
$P -d laxmate_test -f "$here/../seed/drills_ko.sql"
$P -d laxmate_test -f "$here/../seed/drill_diagrams.sql"
psql -d laxmate_test -f "$here/v2_checks.sql"
