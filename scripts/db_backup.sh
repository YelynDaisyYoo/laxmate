#!/usr/bin/env bash
# Dumps the public schema of the LaxMate database to one file (pg_dump custom format).
#
#   DATABASE_URL=postgresql://... scripts/db_backup.sh laxmate-YYYY-MM-DD.dump
#
# * DATABASE_URL may be the transaction pooler URL (port 6543) the API uses; the script
#   switches to the session pooler (port 5432), which pg_dump needs.
# * pg_dump runs in the official postgres image matching the server's major version, so the
#   machine only needs Docker (Cloud Shell and GitHub Actions both have it).
#   Set PG_LOCAL=1 to use the pg_dump/psql already installed instead.
# * The URL never goes on a command line or into the output.
# * Only the public schema (LaxMate's own tables) is dumped. Supabase Auth users and Storage
#   files are managed by Supabase and are not in this file. See docs/backup.md.
set -euo pipefail

out="${1:?usage: DATABASE_URL=... $0 OUTPUT_FILE}"
url="${DATABASE_URL:?DATABASE_URL is not set}"
export PGURL="${url/:6543\//:5432/}"
export PGCONNECT_TIMEOUT=15

run() { # run <major> <command...> with PGURL passed through the environment
  local major="$1"; shift
  if [[ "${PG_LOCAL:-}" == "1" ]]; then
    "$@"
  else
    docker run --rm -i -e PGURL -e PGCONNECT_TIMEOUT "postgres:${major}-alpine" "$@"
  fi
}

version_num="$(run 17 sh -c 'psql "$PGURL" -Atc "show server_version_num"')"
major=$(( version_num / 10000 ))
echo "server: PostgreSQL ${major} (${version_num})" >&2

run "$major" sh -c 'pg_dump "$PGURL" --schema=public --no-owner --no-privileges --format=custom' > "$out"

# A dump that pg_restore cannot list is not a backup.
tables="$(run "$major" sh -c 'pg_restore --list' < "$out" | grep -c ' TABLE DATA ' || true)"
if [[ ! -s "$out" || "$tables" -lt 1 ]]; then
  echo "backup failed: $out is empty or unreadable" >&2
  exit 1
fi
echo "ok: $out ($(wc -c < "$out") bytes, ${tables} tables with data)" >&2
