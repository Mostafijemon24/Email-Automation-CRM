# Cadence — production readiness report

**Date:** 2026-08-29  
**Scope:** Development/staging codebase. Production VPS was not modified in this pass.

## 1. Implemented features (this pass + existing persistence)

- Self-serve **register → OTP → owner org → Setup Center → dashboard**
- Login with **Remember me** and **show/hide password**
- Forgot / reset password (hashed, expiring, single-use)
- Multi-tenant PostgreSQL/SQLite models; session-derived org scope
- RBAC (Owner / Manager / Staff / Viewer) server-enforced
- Leads, assignment, follow-ups, appointments, convert, close, reopen, merge, duplicates
- Website/API/webhook ingest (`x-api-key` selects tenant)
- CSV **import** (analyze → map → preview → confirm) + export
- Setup Center, test lead, email test
- Dashboard/reports/queue/staff performance from the database
- Audit log and notifications
- Postmark HTTP transport when `POSTMARK_SERVER_TOKEN` is set; SMTP fallback
- Demo chrome only if `DEMO_MODE=true`

## 2. Existing features preserved

Cadence layout, sidebar, cards, tables, badges, modals, and Configuration / Website forms screens were extended, not replaced.

## 3. Database changes

Additive (SQLite migration `20260829020000_auth_import_setup`, Postgres `prisma/postgres/0002_auth_import_setup.sql`):

- `organizations.setup_completed_at`
- `users.email_verified_at`
- `lead_sources.type`, `description`
- `leads.utm_content`, `utm_term`
- `email_otps`, `import_jobs`

Do **not** replay SQLite `prisma/migrations` onto PostgreSQL. Apply `0002_*.sql` on staging that already has `0001_baseline`.

## 4. API endpoints

See `docs/API_REFERENCE.md`. New: register, verify-otp, resend-otp, setup-center, leads/import, settings/email-test, webhooks/leads.

## 5. Authentication architecture

JWT in `httpOnly` `SameSite=Lax` cookie (`Secure` in production). OTP stored as HMAC-SHA256, 10-minute TTL, 5 attempts, 60s resend cooldown. Raw OTP is never stored. `previewCode` is returned only when `SMTP_HOST=mock`.

## 6. Multi-tenant architecture

User belongs to one organization. Ingest tenant = website API key. Lead queries use `user.organizationId`. Staff without `leads.view_all` are limited to assigned leads.

## 7. RBAC

Unchanged permission catalog; staff invite role change and resend added.

## 8. Lead capture

Website forms UI + ingest + webhook alias. WordPress copy explains “any plugin that can POST.” Test lead from Setup Center / Website forms.

## 9. CSV import

Server-side parse, mapping, duplicate detection, formula-injection sanitization, ImportJob history.

## 10. Postmark

`sendMail` uses Postmark Message Stream `outbound` when `POSTMARK_SERVER_TOKEN` is set. Helpers: verification, password reset, staff invitation, notification.

## 11. Audit

Existing `audit_logs` plus register, verify, import, setup complete, staff resend/role.

## 12. Security

Zod validation, tenant checks, rate limits (in-process — not distributed), no secrets in client, no stack traces in production. Remaining: JWTs not revoked on password change; HMAC webhook signing not implemented (key-as-tenant is the control).

## 13. Tests

Vitest: status machine, normalize, RBAC, CSV, password policy, OTP hashing, website domain.

## 14. Build result

- `npm test` → 21 passed
- `npx tsc --noEmit` → pass
- `npm run build` → pass (Next.js 16.3.3), including `/register`, `/api/auth/register`, `/api/auth/verify-otp`, `/api/leads/import`, `/api/setup-center`, `/api/webhooks/leads`

## 15. Known limitations

- Rate limiting is in-memory (one Node/PM2 process).
- CSV import runs in-request (max 2000 rows), not a separate worker.
- Category drag-reorder UI still visual; persist via `PUT /api/settings` `{ reorderIds }` (API exists).
- Email marketing / ESP models not built (intentionally deferred).
- Self-serve register creates a **new** organization every time (correct for SaaS). Existing live workspace is unchanged unless you deploy this code.

## 16. Required environment variables

`NODE_ENV`, `DATABASE_URL`, `APP_URL`, `AUTH_SECRET`, `CRON_SECRET`, `SETUP_SECRET` (optional after first owner), `EMAIL_FROM`, `POSTMARK_SERVER_TOKEN` **or** `SMTP_*`, `AUTH_COOKIE_NAME`, `SESSION_MAX_AGE_HOURS`, `WEBHOOK_RATE_LIMIT_PER_MIN`, `DEMO_MODE=false`.

## 17. Required VPS configuration

Staging: `/var/www/cadence-staging`, port 3021. Production: port 3020 / `email.avonixai.com` — do not alter unless instructed. Apache TLS termination. PM2. PostgreSQL. Cron `POST /api/jobs/overdue` with `x-cron-secret`.

## 18. Remaining external setup

Postmark server token + sender signature (or SMTP). Apply `0002_auth_import_setup.sql` on staging Postgres **before** deploying this schema. DNS/Apache unchanged in this pass.

## 19. Deployment steps (staging only)

1. Apply `prisma/postgres/0002_auth_import_setup.sql` on `cadence_staging`.
2. Deploy code to `/var/www/cadence-staging`.
3. `npx prisma generate --schema prisma/schema.postgresql.prisma`
4. Set `POSTMARK_SERVER_TOKEN` or SMTP; `DEMO_MODE=false`.
5. `pm2 restart cadence-staging`
6. Smoke: register (or existing login) → OTP/email → Setup Center → test lead.

## 20. Rollback plan

Keep `/var/www/cadence` + old PM2 `cadence` on 3020. Point Apache back if needed. `0002` SQL is additive; rolling back code without dropping new tables is safe (unused tables).
