<p align="center">
  <img src=".github/assets/banner.jpg" alt="Cadence Lead CRM — lead capture, follow-ups and team performance for agencies" width="100%">
</p>

<h1 align="center">Cadence Lead CRM</h1>

<p align="center">
  <b>Every inquiry from your websites, ads and forms in one place — so your team follows up, books and converts.</b>
</p>

<p align="center">
  <a href="https://email.avonixai.com"><img src="https://img.shields.io/badge/live-email.avonixai.com-14B8A6?logo=googlechrome&logoColor=white" alt="Live site"></a>
  <img src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs" alt="Next.js 16">
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19">
  <img src="https://img.shields.io/badge/Prisma-PostgreSQL-2D3748?logo=prisma" alt="Prisma and PostgreSQL">
  <img src="https://img.shields.io/badge/tests-Vitest-6E9F18?logo=vitest&logoColor=white" alt="Vitest">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-proprietary-red" alt="Proprietary licence"></a>
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#getting-started">Getting started</a> ·
  <a href="#environment">Environment</a> ·
  <a href="docs/USER_MANUAL.md">User manual</a> ·
  <a href="docs/API_REFERENCE.md">API</a>
</p>

---

## Features

- **One lead inbox** — website forms, CSV imports and manual entries land in a single, filterable list.
- **Follow-up queue** — due and overdue follow-ups for every rep, with call outcomes and status changes on the lead page.
- **Website ingest** — a signed ingest API plus the **Cadence Leads** WordPress plugin (`wordpress/cadence-leads`) to send form submissions straight in.
- **Setup Center** — guided setup for business details, team, lead categories, sources, routing rules, capture and import.
- **Reports and staff performance** — see how leads move through the pipeline and how each team member is doing.
- **Security built in** — email OTP sign-in codes, role-based access control, tenant isolation and a full audit log.
- **Integrations and webhooks** — outbound webhooks, OAuth connections and background jobs.

## Screenshots

<table>
  <tr>
    <td><img src="docs/user-manual/04-dashboard.png" alt="Cadence dashboard with lead totals and follow-ups due"></td>
    <td><img src="docs/user-manual/05-leads.png" alt="Lead list with filters"></td>
  </tr>
  <tr>
    <td align="center"><sub>Dashboard</sub></td>
    <td align="center"><sub>Leads</sub></td>
  </tr>
  <tr>
    <td><img src="docs/user-manual/07-follow-up-queue.png" alt="Follow-up queue"></td>
    <td><img src="docs/user-manual/09-staff-performance.png" alt="Staff performance report"></td>
  </tr>
  <tr>
    <td align="center"><sub>Follow-up queue</sub></td>
    <td align="center"><sub>Staff performance</sub></td>
  </tr>
</table>

More screens, step by step, are in the [user manual](docs/USER_MANUAL.md).

## Tech stack

| Layer | Choice |
| --- | --- |
| App | Next.js 16 (App Router) + React 19 + TypeScript |
| Data | Prisma 6 with PostgreSQL in production |
| Validation | Zod |
| Email | Postmark or SMTP for sign-in codes and invites |
| Tests | Vitest |
| WordPress | `wordpress/cadence-leads` form-capture plugin |

## Getting started

Requirements: Node.js (version in `.nvmrc`), PostgreSQL.

```bash
git clone https://github.com/Mostafijemon24/Email-Automation-CRM.git
cd Email-Automation-CRM
cp .env.example .env
npm install
npx prisma migrate dev
npm run db:seed:production   # organisation defaults only — no users, no leads
npm run dev                  # http://localhost:3000
```

Create the first Owner by registering at `/register`, or with `POST /api/setup` and the `x-setup-secret` header (see `.env.example`).

> **Warning:** do not run `npm run db:seed` against staging or production. It loads a local demo dataset and is blocked when `NODE_ENV=production`.

## Environment

Required in production:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `AUTH_SECRET` | Signing secret, 16+ characters |
| `APP_URL` | Public URL of the app |
| `DEMO_MODE` | Must be `false` |
| `POSTMARK_SERVER_TOKEN` or SMTP settings | Sign-in codes and invites |

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm test` | Unit tests (Vitest) |
| `npm run lint` | ESLint |
| `npm run build:postgres` | Production build against PostgreSQL |
| `npm run db:migrate` | Apply Prisma migrations |
| `npm run db:seed:production` | Organisation defaults only |

Health check: `GET /api/health`.

## Documentation

- [User manual](docs/USER_MANUAL.md) — every screen, with screenshots
- [Setup guide](docs/SETUP_GUIDE.md)
- [API reference](docs/API_REFERENCE.md)
- [Deployment](docs/DEPLOY.md)
- [Production readiness report](docs/PRODUCTION_READINESS_REPORT.md)

## License

Copyright © 2026 Md Mostafijur Rahman. All rights reserved. See [LICENSE](LICENSE).

---

<div align="center">

### Author

**Md Mostafijur Rahman (Mostafij Emon)**<br>
Lead Website Designer &amp; full-stack developer · Dhaka, Bangladesh

[![Portfolio](https://img.shields.io/badge/Portfolio-mostafijemon.com-0D152C?style=flat-square)](https://mostafijemon.com)
[![GitHub](https://img.shields.io/badge/GitHub-Mostafijemon24-181717?style=flat-square&logo=github)](https://github.com/Mostafijemon24)
[![Email](https://img.shields.io/badge/Email-hello%40mostafijemon.com-EA4335?style=flat-square&logo=gmail&logoColor=white)](mailto:hello@mostafijemon.com)

If this project is useful to you, please give it a ⭐. It helps other people find it.

</div>
