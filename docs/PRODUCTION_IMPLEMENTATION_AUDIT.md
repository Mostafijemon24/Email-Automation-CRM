# Cadence CRM — Production Implementation Audit

**Date:** 2026-08-29  
**Scope:** Local/staging codebase (`cadence-lead-crm`). Production (`email.avonixai.com` / port 3020 old app) was **not** modified for this audit.  
**Method:** Repository inspection only. `INTEGRATION.md` and `cadence-crm.html` are **not present** in this workspace; classifications use source files, Prisma schemas, API routes, and tests.

**Verdict of current codebase (not a greenfield mock):** most CRM operations already persist through Prisma + tenant-scoped APIs. Remaining gaps are **self-serve registration/OTP**, **guided Setup Center**, **CSV import**, **Postmark HTTP API**, and several UX/security polish items.

Classification key: **REAL / PERSISTENT** · **PARTIAL** · **MOCK** · **STATIC** · **MISSING** · **UNSAFE**

---

## A. Existing architecture

**REAL / PERSISTENT**

- Next.js 16 App Router (`src/app`), React 19 client shell `CadenceApp.tsx`.
- Server API routes under `src/app/api/**/route.ts` (38 routes).
- Domain services: `src/lib/services/{leads,followups,appointments,analytics,ingest,websites,meta,activity,overdue,assignment}.ts`.
- Session: JWT in `httpOnly` cookie (`src/lib/auth.ts`).
- Validation: Zod on mutating routes; `handleError` hides Zod `issues` and stack traces when `NODE_ENV=production`.
- Dual Prisma schemas: `prisma/schema.prisma` (SQLite, local) and `prisma/schema.postgresql.prisma` (production DDL companion). SQLite migration history must **not** be replayed on Postgres (`prisma/postgres/README.md`, `deploy/apply-postgres-baseline.sh`).

**PARTIAL**

- Client is a large single component (`CadenceApp.tsx`); UI state is React-only (acceptable) but there is no Setup Center or registration app-router pages besides login-inside-shell, forgot-password, reset-password.

**MISSING in-repo**

- `INTEGRATION.md`, `cadence-crm.html` (referenced as product sources; not in tree).

---

## B. Existing database schema

**REAL / PERSISTENT** (PostgreSQL companion + SQLite twin)

Tenant-scoped (typical `organizationId` + Restrict/SetNull): Organization, User, Role, Website, Form, LeadCategory, LeadSource, LeadStatus, Lead, FollowUp, Appointment, Conversion, Activity, AuditLog, CustomField, SavedFilter, StaffInvite, AssignmentRule, ContactMethod, notifications (`userId` + optional `dedupeKey`).

Lead uniqueness: `@@unique([organizationId, publicId])`. Email uniqueness: `@@unique([organizationId, email])` (same email allowed in two orgs).

**PARTIAL**

- No separate `Membership` table; a User belongs to exactly one Organization. Multi-org same person = two User rows (supported by login `organization` hint).
- AssignmentRule stores `strategy` only; live engine is `category.defaultAssigneeId` (`src/lib/services/assignment.ts`).
- LeadSource has `name` + `active` + archive; no `type` / integration JSON column.

**MISSING**

- `EmailOtp` / verification tables.
- `ImportJob` / import row errors.
- Marketing list/campaign/consent models (explicitly future).
- HMAC webhook secret distinct from website API key (ingest uses bcrypt-hashed API key).

---

## C. Existing API routes

**REAL / PERSISTENT**

| Area | Routes |
|---|---|
| Auth | `POST /api/auth/login`, `logout`, `forgot-password`, `reset-password`; `GET /api/auth/me`, `config` |
| Bootstrap | `GET /api/bootstrap`, `POST /api/setup` (header `x-setup-secret`) |
| Leads | CRUD-ish `GET/POST /api/leads`, `GET/PATCH /api/leads/[id]`, assign, status, follow-ups, appointments, convert, close, reopen, merge, bulk, export |
| Ingest | `POST /api/ingest/leads` (`x-api-key` or Bearer, `idempotency-key`) |
| Websites | `GET/POST /api/websites`, `PATCH /api/websites/[id]`, `POST /api/websites/[id]/forms` |
| Org config | `PATCH/POST/PUT /api/settings` |
| Staff/roles | `POST/PATCH /api/staff`, `GET/PATCH /api/roles` |
| Dashboard | `GET /api/dashboard`, `GET /api/reports`, `GET /api/queue`, `GET /api/staff/performance` |
| Other | notifications, audit, filters, health, `POST /api/jobs/overdue` |

**MISSING**

- `/api/auth/register`, `verify-otp`, `resend-otp`
- `/api/leads/import` (export exists)
- `/api/categories` / `/api/sources` as dedicated resources (folded into `/api/settings`)
- `/api/integrations`, HMAC `/api/webhooks`
- Email diagnostic endpoint

**UNSAFE if misused**

- `POST /api/setup` remains usable when `SETUP_SECRET` is set **and** `user.count === 0`. After first user it 409s. Secret must not leak.
- `POST /api/auth/switch` only when `DEMO_MODE=true`.

---

## D. Existing authentication

**REAL / PERSISTENT**

- Login: email + password; bcrypt verify; rate limit `login:{ip}` (10/min).
- Multi-org same email: 409 `multiple_organizations` until `organization` name/id hint (`src/lib/auth-lookup.ts`).
- JWT cookie: `httpOnly`, `SameSite=Lax`, `Secure` when production or `APP_URL` is https.
- Logout clears cookie.
- Forgot password: hashed token, 1h expiry, generic success copy; production requires SMTP and send success.
- Reset: single-use `usedAt`.
- Staff invite reuses reset-password page with hashed invite token.

**PARTIAL**

- No Remember Me (fixed `SESSION_MAX_AGE_HOURS`, default 72).
- Login password field has no show/hide.
- No email-verified flag on User.
- Reset password min length 8 vs setup min 10 (inconsistent).

**MISSING**

- Public registration page and API.
- OTP verification lifecycle.
- Session invalidation on password change beyond resetting hash (other JWTs remain valid until expiry).

---

## E. Existing RBAC

**REAL / PERSISTENT**

- Permissions catalog + `role_permissions`. Owner / Manager (admin) / Staff / Viewer (`src/lib/permissions.ts`).
- `requirePermission` / `can` / `canViewAllLeads` on server.
- Staff lead access: `assignedUserId = session user` (`src/lib/tenant.ts`). Direct ID of another staff’s lead → 403.
- Role matrix PATCH requires `settings.roles` or `staff.manage`; owner row locked in UI.

**PARTIAL**

- No dedicated “change user role” API (invite chooses `roleKey`; later change only via roles matrix on the role template, not per-user role swap except invite-time).
- Viewer role exists; little first-class UI beyond matrix.

---

## F. Existing tenant handling

**REAL / PERSISTENT**

- Organization derived from session user, never from client `organizationId` on lead APIs.
- Ingest tenant = website API key, not a client-supplied org id.
- Reports/dashboard/audit filtered by `user.organizationId`.
- Websites/settings scoped in services.

**PARTIAL**

- No membership table (one org per user row).

**UNSAFE if added naively**

- Any future `?organizationId=` query must be ignored; current lead list does not accept org id.

---

## G. Existing lead functionality

**REAL / PERSISTENT**

- Create (with duplicate 409 + `forceCreate` / inquiry attach), list (server pagination, search, filters, custom fields, `containsCi` on Postgres), get, patch, assign, status machine, convert, close, reopen, merge, bulk, export CSV, archive via bulk.
- Public IDs `LD-*` via `leadSeq`.
- UTM fields on ingest.
- Timeline activities + lead-level audit slice.

**PARTIAL**

- Category reorder: UI shows drag handle, **no persist API**.
- Export caps at 5000 rows.
- Formula injection: CSV export quotes fields; import (missing) must sanitize `=`/`+`/`@`.

---

## H. Existing follow-up functionality

**REAL / PERSISTENT**

- Create append-only `sequence`; edit is correction + audit, does not delete siblings.
- Methods, result, notes, next date, max `org.maxFollowUps`, close policy.
- Queue: overdue / today / upcoming (`/api/queue`).

---

## I. Existing dashboard calculations

**REAL / PERSISTENT**

- `dashboardMetrics` / `staffPerformance` use Prisma counts (today/week/month in org timezone).
- Conversion rate `converted / total`.
- `DEMO_MODE` false hides demo chrome; KPIs are not hardcoded arrays.

**PARTIAL**

- No dedicated closed-lead analysis report beyond counts/funnel/source/category/staff tables.

---

## J. Existing imports

**MISSING** — no CSV import pipeline, no `ImportJob`, no map/preview/confirm.

**REAL** — CSV **export** only (`GET /api/leads/export`).

**MOCK in destructive seed only** — `prisma/seed.ts` Northwind; **blocked** when `NODE_ENV=production`.

---

## K. Existing source configuration

**REAL / PERSISTENT** — create/update/archive via `POST/PUT /api/settings` `kind=source`. Historical leads keep `sourceId` (Restrict + archive).

**PARTIAL** — no source `type`, description, or integration config JSON. UI “+ Add” opens generic config modal.

---

## L. Existing category configuration

**REAL / PERSISTENT** — name, color, icon, `websiteName`, `defaultAssigneeId` in schema, active/archive.

**PARTIAL** — default assignee may not be fully exposed in Configuration UI (field exists on model). Reorder not persisted.

---

## M. Existing team management

**REAL / PERSISTENT** — invite (email in production), activate/deactivate, reassign strategy on deactivate (`unassigned` / `manager` / user id), assigned lead counts on bootstrap.

**PARTIAL** — no resend-invite endpoint; no hard-remove; no per-user role change API; invite fails closed if SMTP unset in production.

---

## N. Existing email implementation

**PARTIAL**

- Custom SMTP (STARTTLS 587 / TLS 465, AUTH PLAIN/LOGIN) in `src/lib/mail.ts`.
- Helpers: `sendPasswordResetMail`, `sendStaffInviteMail`.
- Production: `smtpConfigured()` required or invite/reset 500.

**MISSING** — Postmark HTTP API, Message Streams, verification/OTP mail, mail diagnostic UI.

---

## O. Existing Postmark integration

**MISSING** — no `POSTMARK_SERVER_TOKEN`, no Postmark SDK/HTTP client. Postmark can be used today only as **SMTP** (`smtp.postmarkapp.com` + server token as user/pass), which is not the requested Message Streams architecture.

---

## P. Existing demo mode

**REAL / PERSISTENT (gated)**

- `DEMO_MODE=true` enables role picker + `/api/auth/switch`.
- Seed Northwind is separate and production-blocked.
- `/api/auth/config` returns `{ demoMode }`.

Production must keep `DEMO_MODE=false` (already the intended default).

---

## Q. Existing deployment configuration

**REAL / PERSISTENT**

- `deploy/deploy.sh` — staging dir only, refuses `/var/www/cadence`, never migrate/seed.
- `deploy/apply-postgres-baseline.sh` — empty Postgres only.
- `deploy/ecosystem.staging.cjs`, crontab example for overdue job.
- Apache documented as reverse proxy; production cutover previously pointed `email.avonixai.com` → `127.0.0.1:3021` (ops fact; this audit does not change it).

**PARTIAL / ops debt (from prior live audit, not re-verified here)**

- Automated Postgres backup/retention for `cadence_staging`.
- Cron host still named `staging-email.avonixai.com` in some crontabs.
- VPS git dirty (`package.json` types) historically.

**UNSAFE if confused**

- Old SQLite app `/var/www/cadence` + PM2 `cadence` port 3020 must remain for rollback. This codebase work must not delete it.

---

## R. Existing tests

**PARTIAL**

- `src/lib/business.test.ts` (Vitest): status machine, normalize, overdue/timezone, RBAC map, Postgres `containsCi`, website domain.
- No HTTP/integration tests for login, tenant isolation, ingest, import, OTP.
- `npm test`, `npx tsc --noEmit`, `npm run build` / `build:postgres` are the gates.

---

## S. Missing functionality (vs acceptance list)

| Requirement | Status |
|---|---|
| Self-serve register + org create | **MISSING** (setup secret bootstrap instead) |
| Email verification + OTP | **MISSING** |
| Remember Me / password show-hide | **MISSING** |
| Guided Setup Center (10 steps, %) | **MISSING** (Configuration + Website forms exist as separate screens) |
| CSV import job | **MISSING** |
| Postmark HTTP + streams | **MISSING** (SMTP only) |
| Send Test Lead | **MISSING** (ingest API exists; no owner test button) |
| WordPress-specific copy | **PARTIAL** (Website forms + ingest URL/key) |
| HMAC webhook signatures | **MISSING** |
| Category reorder persist | **MISSING** |
| Resend invitation | **MISSING** |
| Change staff role | **MISSING** |
| Import/security event notifications | **PARTIAL** (lead/assignment/follow-up/overdue/appointment) |
| Distributed rate limit | **PARTIAL** (in-process Map; documented) |
| Marketing ESP models | **MISSING** (deferred OK) |

---

## T. Production risks

1. **Email:** if SMTP/Postmark not configured, forgot-password and invites fail closed — **BLOCKER** for those flows.
2. **Auth product gap:** no self-serve register/OTP; first owner is `POST /api/setup` — conflicts with the new acceptance list until implemented.
3. **CSV import absent** — Import buttons must not fake success (none in UI today except export).
4. **In-process rate limit** — not shared across Node instances.
5. **JWT not revoked** on password reset (old cookies valid until TTL).
6. **SETUP_SECRET** leftover after bootstrap is residual attack surface if leaked (endpoint 409s after users exist).
7. **Dual schema drift** — new tables must be added to **both** Prisma schemas + Postgres additive SQL; never `migrate deploy` SQLite history onto PG.
8. **Do not touch production** while implementing: work in this repo / staging (`/var/www/cadence-staging`, 3021) only.

---

## Phase mapping (current vs required)

| Phase | Topic | Baseline |
|---|---|---|
| 1 | Audit | This document |
| 2 | Postgres integrity | **REAL** baseline exists; additive tables still needed for OTP/import |
| 3 | Auth + register + OTP | **PARTIAL** login/reset; register/OTP **MISSING** |
| 4 | Org + tenancy | **REAL** |
| 5 | RBAC | **REAL** |
| 6 | Setup Center | **MISSING** (extend existing UI) |
| 7 | Team | **PARTIAL** |
| 8 | Categories/sources | **REAL** with gaps (reorder, source type) |
| 9–12 | Leads / assign / FU / convert | **REAL** |
| 13 | Duplicates | **REAL** |
| 14 | CSV import | **MISSING** |
| 15 | Capture | **PARTIAL** (ingest + Website forms) |
| 16 | Postmark | **MISSING** (SMTP) |
| 17–19 | Notifications / dashboard / audit | **REAL** with small gaps |
| 20–22 | Security / tests / readiness | **PARTIAL** |

---

## Next implementation order (this effort)

1. Close auth UX gaps that do not require new tables (show/hide password).  
2. Add OTP + register + verification (schema + APIs + Cadence-styled pages).  
3. Setup Center overlay using existing settings/websites/staff APIs.  
4. CSV import with `ImportJob`.  
5. Postmark transport behind existing `sendMail` abstraction (`POSTMARK_SERVER_TOKEN` or SMTP fallback).  
6. Send Test Lead on Website forms.  
7. Tests + local build. **No production VPS/Apache/DNS changes.**
