#!/usr/bin/env bash
# Apply the PostgreSQL baseline to an EMPTY database.
# Never replays prisma/migrations (SQLite history).
# Never runs prisma migrate reset / deploy against SQLite files.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SQL="$ROOT/prisma/postgres/0001_baseline.sql"

if [ ! -f "$SQL" ]; then
  echo "Missing $SQL"
  exit 1
fi

url="${DATABASE_URL:-}"
if [ -z "$url" ] && [ -f "$ROOT/.env" ]; then
  url="$(grep -E '^DATABASE_URL=' "$ROOT/.env" | head -1 | cut -d= -f2- | tr -d '"')"
fi

case "$url" in
  postgres://*|postgresql://*) ;;
  *)
    echo "DATABASE_URL must be postgresql://… (got sqlite or empty)."
    exit 1
    ;;
esac

if [ "${CONFIRM:-}" != "APPLY_EMPTY_POSTGRES" ]; then
  echo "Refusing to apply DDL."
  echo "This destroys nothing by itself, but must only run on an EMPTY staging/production database."
  echo "If the target is empty and you have reviewed $SQL, run:"
  echo "  CONFIRM=APPLY_EMPTY_POSTGRES bash deploy/apply-postgres-baseline.sh"
  exit 1
fi

if ! command -v psql >/dev/null 2>&1; then
  echo "psql is required."
  exit 1
fi

echo "Applying $SQL"
psql "$url" -v ON_ERROR_STOP=1 -f "$SQL"
echo "Baseline applied. Next: npm run db:seed:production then POST /api/setup"
echo "Do not run: prisma migrate deploy, prisma migrate reset, npm run db:seed"
