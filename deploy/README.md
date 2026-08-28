# Hostinger VPS staging deploy (do not use against live email.avonixai.com)

Live Cadence stays at `/var/www/cadence`, PM2 name `cadence`, port **3020**, SQLite `prod.db`.

Staging uses a **new** directory, database, secrets, and port:

- App dir: `/var/www/cadence-staging`
- PM2 name: `cadence-staging`
- Bind: `127.0.0.1:3021`
- Hostname: `staging-email.avonixai.com` (DNS A record, additive)

Do **not** bind Cadence to `127.0.0.1:3000` on this VPS. That port is already `avonix-social-web`.

## Application deploy (no database)

```bash
cd /var/www/cadence-staging
git pull origin main
bash deploy/deploy.sh
curl -fsS http://127.0.0.1:3021/api/health
```

`deploy.sh` refuses to run inside `/var/www/cadence` and never runs migrate/reset/seed.

## Database (explicit, empty Postgres only)

```bash
CONFIRM=APPLY_EMPTY_POSTGRES bash deploy/apply-postgres-baseline.sh
npm run db:seed:production
# then POST /api/setup with header x-setup-secret
```

Never: `prisma migrate deploy`, `prisma migrate reset`, `npm run db:seed`.
