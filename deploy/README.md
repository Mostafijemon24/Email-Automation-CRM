# Live Cadence deploy (https://email.avonixai.com)

- App dir: `/var/www/cadence`
- PM2 name: `cadence`
- Bind: `127.0.0.1:3021`
- Database: PostgreSQL (do not use SQLite on the VPS)
- Public URL: https://email.avonixai.com

Do **not** bind Cadence to `127.0.0.1:3000` on this VPS. That port is already `avonix-social-web`.

Never run: `prisma migrate deploy`, `prisma migrate reset`, `npm run db:seed`.
Never set `DEMO_MODE=true` on this host. Never load demo users or demo leads.

## Application deploy (no database wipe)

```bash
cd /var/www/cadence
git config core.sshCommand "ssh -i /root/.ssh/cadence_github_deploy -o IdentitiesOnly=yes"
git fetch origin
git reset --hard origin/main
git clean -fd
bash deploy/deploy.sh
curl -fsS http://127.0.0.1:3021/api/health
curl -fsS https://email.avonixai.com/api/health
```

## Empty database only (destructive)

```bash
CONFIRM=APPLY_EMPTY_POSTGRES bash deploy/apply-postgres-baseline.sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/postgres/0002_auth_import_setup.sql
npm run db:seed:production
# then POST /api/setup with header x-setup-secret  (only if there are zero users)
```

Full steps: `docs/DEPLOY.md`.
