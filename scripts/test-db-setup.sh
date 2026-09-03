#!/usr/bin/env bash
# Creates and migrates the test database.
#
# Separate from the demo database because the integration fixtures insert into
# append-only tables that refuse DELETE — a fixture cannot be cleaned up, so it
# must not land where `pnpm verify:all` will later find it and report an
# integrity failure on a healthy system.
set -euo pipefail

docker compose exec -T postgres psql -U sakshya -d postgres \
  -c "DROP DATABASE IF EXISTS sakshya_test WITH (FORCE);" \
  -c "CREATE DATABASE sakshya_test OWNER sakshya;" >/dev/null

DATABASE_URL="${DATABASE_URL:-postgresql://sakshya:sakshya@localhost:5432/sakshya}"
TEST_URL="${DATABASE_URL%/*}/sakshya_test"

DATABASE_URL="$TEST_URL" SAKSHYA_TEST_DB_EXPLICIT=1 \
  node --import tsx db/migrate.ts

echo "test database ready: sakshya_test"
