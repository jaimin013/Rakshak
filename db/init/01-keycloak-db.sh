#!/bin/bash
# Keycloak gets its own database inside the Postgres instance already running.
#
# Not the H2 file store: that is documented as development-only, and mounting a
# volume for it hits a uid mismatch (the image runs as 1000, a named volume is
# created root-owned). A separate database in the same server is both the
# supported configuration and one less moving part.
#
# Separate DATABASE, not a schema — Keycloak owns its migrations entirely, and
# nothing in SAKSHYA should be able to join against them.
set -euo pipefail

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<-SQL
  CREATE DATABASE keycloak OWNER $POSTGRES_USER;
SQL
