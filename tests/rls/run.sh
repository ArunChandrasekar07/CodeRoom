#!/usr/bin/env bash
# Verifies the row level security in supabase/schema.sql against a throwaway local Postgres.
# Needs Postgres 14+ server binaries (e.g. /usr/lib/postgresql/16/bin) and root or a postgres user. Not part of CI.
set -euo pipefail
BIN=${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | tail -1)}
DIR=$(mktemp -d); chown postgres "$DIR"
PORT=${PGPORT:-55432}
run() { su postgres -c "$*"; }
run "$BIN/initdb -D $DIR/data -A trust >/dev/null"
run "$BIN/pg_ctl -D $DIR/data -o '-p $PORT -k $DIR' -l $DIR/log -w start >/dev/null"
trap 'run "$BIN/pg_ctl -D $DIR/data -m immediate stop >/dev/null" || true; rm -rf "$DIR"' EXIT
PSQL="psql -h $DIR -p $PORT -U postgres -v ON_ERROR_STOP=1 -q -t -A"
# Minimal stand-in for Supabase's auth schema and roles.
$PSQL -d postgres <<'SQL'
create role anon nologin; create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated; grant usage on schema public to anon, authenticated;
SQL
cd "$(dirname "$0")/../.."
$PSQL -d postgres -f supabase/schema.sql
$PSQL -d postgres -f supabase/schema.sql   # must be re-runnable
$PSQL -d postgres -f tests/rls/rls.sql
echo "RLS OK"
