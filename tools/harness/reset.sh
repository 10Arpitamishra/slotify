#!/bin/bash
# Fresh local test database, schema and synthetic seed. Needs Postgres 16 running.
HERE="$(cd "$(dirname "$0")" && pwd)"
su postgres -c "psql -q -c 'drop database if exists slotify_test' -c 'create database slotify_test'" >/dev/null
su postgres -c "psql -q -d slotify_test -c 'create schema extensions; grant usage on schema extensions to anon, authenticated;'" >/dev/null
su postgres -c "psql -q -v ON_ERROR_STOP=1 -d slotify_test -f $HERE/../../supabase/setup.sql" >/dev/null && python3 "$HERE/seed.py"
