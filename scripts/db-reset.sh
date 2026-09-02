#!/usr/bin/env bash
# Drops and recreates the development database, then re-migrates.
#
# It drops rather than truncates deliberately: the append-only tables refuse
# TRUNCATE, and that refusal is a feature worth keeping even in development.
set -euo pipefail

read -r -p "This destroys all local case data. Continue? [y/N] " reply
[[ "$reply" =~ ^[Yy]$ ]] || { echo "aborted"; exit 1; }

docker compose exec -T postgres psql -U sakshya -d postgres \
  -c "DROP DATABASE IF EXISTS sakshya WITH (FORCE);" \
  -c "CREATE DATABASE sakshya OWNER sakshya;"

pnpm db:migrate
