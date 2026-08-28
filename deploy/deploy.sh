#!/usr/bin/env bash
# Safe application deploy for STAGING.
# Does NOT migrate, reset, seed, change DNS, or touch /var/www/cadence (live).
set -euo pipefail

LIVE_DIR="/var/www/cadence"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [ "$(pwd -P)" = "$LIVE_DIR" ] || [ "${PWD%/}" = "$LIVE_DIR" ]; then
  echo "Refusing to deploy into live Cadence ($LIVE_DIR)."
  echo "Clone this repo to /var/www/cadence-staging and run from there."
  exit 1
fi

if [ "${1:-}" = "migrate" ] || [ "${1:-}" = "reset" ] || [ "${1:-}" = "seed" ]; then
  echo "This script never runs database migrations, reset, or seed."
  echo "Baseline: bash deploy/apply-postgres-baseline.sh"
  echo "Seed:     npm run db:seed:production   (explicit, after baseline)"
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
    echo "DATABASE_URL is not PostgreSQL. Staging/production must use PostgreSQL."
    echo "Local sqlite builds: npm run build"
    exit 1
    ;;
esac

if command -v pm2 >/dev/null 2>&1; then
  if pm2 describe cadence-staging >/dev/null 2>&1; then
    pm2 restart cadence-staging --update-env
  else
    pm2 start deploy/ecosystem.staging.cjs
  fi
  pm2 save
else
  echo "PM2 not found. Start with: npx pm2 start deploy/ecosystem.staging.cjs"
fi

echo "Deploy finished. Check: curl -fsS http://127.0.0.1:3021/api/health"
