# Cadence Lead CRM

Production implementation of the approved Cadence design: real database, authentication, RBAC, and lead lifecycle.

## Quick start

```bash
cd cadence
npm install
npx prisma migrate dev
npx prisma db seed
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Demo logins (password: `demopassword`)

| Role | Email |
| --- | --- |
| Owner | alex@northwind.co |
| Admin / Manager | sarah@northwind.co |
| Staff | james@northwind.co |
| Staff | emily@northwind.co |
| Staff | daniel@northwind.co |

## Website / form ingest

```bash
curl -X POST http://localhost:3000/api/ingest/leads \
  -H "Content-Type: application/json" \
  -H "X-Api-Key: cad_demo_brightsmile_northwind" \
  -H "Idempotency-Key: form-submit-001" \
  -d '{"name":"Jordan Blake","email":"jordan@example.com","phone":"+1 (415) 555-0199","category":"Veneers","source":"Website Form","message":"Interested in veneers"}'
```

Demo keys (development only):

- BrightSmile: `cad_demo_brightsmile_northwind`
- Vista Medical: `cad_demo_vistamedical_northwind`
- Keller Law: `cad_demo_kellerlaw_northwind`

## Environment

Copy `.env.example` to `.env`. Required:

- `DATABASE_URL` — SQLite file locally, PostgreSQL in production
- `AUTH_SECRET` — 16+ character signing secret

Optional SMTP (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`) for password-reset email. Without SMTP, reset links are printed to the server console.

## Scripts

- `npm run dev` — development server
- `npm test` — unit tests
- `npm run build` — production build
- `npx prisma migrate deploy` — apply migrations in production

## Health

`GET /api/health`
