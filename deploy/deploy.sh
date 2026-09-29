#!/usr/bin/env bash
# Live application deploy for https://email.avonixai.com
# Does NOT migrate, reset, or seed. Never run prisma migrate deploy/reset or npm run db:seed.
set -euo pipefail

LIVE_DIR="/var/www/cadence"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [ "$(pwd -P)" != "$LIVE_DIR" ] && [ "${PWD%/}" != "$LIVE_DIR" ]; then
  echo "This script deploys live Cadence only."
  echo "Expected directory: $LIVE_DIR (got $PWD)"
  exit 1
fi

if [ "${1:-}" = "migrate" ] || [ "${1:-}" = "reset" ] || [ "${1:-}" = "seed" ]; then
  echo "This script never runs database migrations, reset, or seed."
  echo "Empty DB baseline: CONFIRM=APPLY_EMPTY_POSTGRES bash deploy/apply-postgres-baseline.sh"
  echo "Then: npm run db:seed:production   (org defaults only, no demo leads)"
  exit 1
fi

url="${DATABASE_URL:-}"
if [ -z "$url" ] && [ -f .env ]; then
  url="$(grep -E '^DATABASE_URL=' .env | head -1 | cut -d= -f2- | tr -d '"')"
fi
case "$url" in
  postgres://*|postgresql://*)
    echo "Using PostgreSQL Prisma schema"
    npm ci
    npm run build:postgres
    ;;
  *)
    echo "DATABASE_URL is not PostgreSQL. Live Cadence must use PostgreSQL."
    echo "Local sqlite builds: npm run build"
    exit 1
    ;;
esac

if command -v psql >/dev/null 2>&1 && [ -n "$url" ]; then
  echo "Applying additive oauth_connections SQL if needed"
  psql "$url" -v ON_ERROR_STOP=1 -f prisma/postgres/0003_oauth_connections.sql
  echo "Applying additive outgoing_webhooks SQL if needed"
  psql "$url" -v ON_ERROR_STOP=1 -f prisma/postgres/0004_outgoing_webhooks.sql
fi

if command -v pm2 >/dev/null 2>&1; then
  if pm2 describe cadence >/dev/null 2>&1; then
    pm2 restart cadence --update-env
  else
    pm2 start node_modules/next/dist/bin/next --name cadence -- start -H 127.0.0.1 -p 3021
  fi
  pm2 save
else
  echo "PM2 not found. Start with:"
  echo "  pm2 start node_modules/next/dist/bin/next --name cadence -- start -H 127.0.0.1 -p 3021"
fi

echo "Deploy finished. Check: curl -fsS http://127.0.0.1:3021/api/health"
echo "Public: curl -fsS https://email.avonixai.com/api/health"
