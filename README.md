# Cadence Lead CRM

Production lead CRM: PostgreSQL, auth/OTP, RBAC, tenant isolation, follow-ups, import, and website ingest.

## Live

- Site: https://email.avonixai.com
- User manual (with screenshots): [docs/USER_MANUAL.md](docs/USER_MANUAL.md)
- Deploy: [docs/DEPLOY.md](docs/DEPLOY.md)
- GitHub: https://github.com/Mostafijemon24/Email-Automation-CRM

## Local development

```bash
cp .env.example .env
npm install
npx prisma migrate dev
npm run db:seed:production
npm run dev
```

Then create the first Owner with `POST /api/setup` and `x-setup-secret` (see `.env.example`), or register at `/register`.

Do **not** run `npm run db:seed` against staging or production. That script loads a local Northwind dataset and is blocked when `NODE_ENV=production`.

## Environment

Copy `.env.example` to `.env`. Required in production:

- `DATABASE_URL` — PostgreSQL
- `AUTH_SECRET` — 16+ character signing secret
- `APP_URL` — public URL
- `DEMO_MODE=false`
- `POSTMARK_SERVER_TOKEN` or SMTP for sign-in codes and invites

## Scripts

- `npm run dev` — development server
- `npm test` — unit tests
- `npm run build:postgres` — production build
- `npm run db:seed:production` — org defaults only (no users, no leads)

## Health

`GET /api/health`
