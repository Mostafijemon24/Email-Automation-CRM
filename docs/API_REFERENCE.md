# Cadence API reference

All authenticated routes use the `cadence_session` httpOnly cookie. Organization scope always comes from that session (or from the website API key on ingest). Never send `organizationId` to select another tenant.

## Auth

| Method | Path | Notes |
|---|---|---|
| POST | `/api/auth/register` | Create owner + organization. Body: name, email, password, confirmPassword, organizationName, acceptTerms, timezone?. Rate limited. |
| POST | `/api/auth/verify-otp` | Body: email, code. Activates the owner and sets the session. |
| POST | `/api/auth/resend-otp` | Body: email. 60s cooldown. Generic success if no pending user. |
| POST | `/api/auth/login` | Body: email, password, organization?, remember?. `remember=true` uses `SESSION_MAX_AGE_HOURS`. |
| POST | `/api/auth/logout` | Clears cookie. |
| POST | `/api/auth/forgot-password` | Always generic success copy. |
| POST | `/api/auth/reset-password` | Body: token, password. Single use. |
| GET | `/api/auth/me` | Current user or 401. |
| GET | `/api/auth/config` | `{ demoMode }`. |
| POST | `/api/auth/switch` | Demo only. |

Pending verification login returns 403 `{ reason: "verify_otp" }`.

## Setup

| Method | Path | Notes |
|---|---|---|
| POST | `/api/setup` | First owner via `x-setup-secret` when user count is 0. |
| GET | `/api/setup-center` | Step list and percent. Requires `settings.manage`. |
| POST | `/api/setup-center` | `{ action: "complete" \| "test-lead" }`. |
| POST | `/api/settings/email-test` | Sends a test message to the signed-in user. Does not return secrets. |

## Leads

| Method | Path | Notes |
|---|---|---|
| GET | `/api/leads` | Pagination, search, filters. Staff see assigned only. |
| POST | `/api/leads` | Create. Duplicate → 409 unless forceCreate / inquiry / merge. |
| GET/PATCH | `/api/leads/:id` | Tenant + assignment scoped. |
| POST | `/api/leads/:id/assign` `/reassign` `/status` `/follow-ups` `/appointments` `/convert` `/close` `/reopen` | Status machine enforced. |
| POST | `/api/leads/merge` `/bulk` | |
| GET | `/api/leads/export` | CSV, cap 5000. |
| GET/POST | `/api/leads/import` | JSON `{ stage: analyze\|preview\|confirm, csv, mapping, duplicateMode }` or multipart. Max 2 MB / 2000 rows. |

## Capture

| Method | Path | Notes |
|---|---|---|
| POST | `/api/ingest/leads` | Header `x-api-key` or Bearer. Tenant = key. Optional `idempotency-key`. |
| POST | `/api/webhooks/leads` | Same as ingest. |
| GET/POST | `/api/websites` | List / create (returns plaintext API key once). |
| PATCH | `/api/websites/:id` | rotateKey, status, name, domain. |
| POST | `/api/websites/:id/forms` | Add a form name. |

Payload: `{ name, email?, phone?, message?, category?, source?, form?, utmSource?, utmMedium?, utmCampaign?, utmContent?, utmTerm?, forceCreate? }`.

## Configuration & team

| Method | Path | Notes |
|---|---|---|
| GET | `/api/bootstrap` | Categories, sources, staff, org. |
| PATCH | `/api/settings` | Org profile. |
| POST | `/api/settings` | Upsert category/source/status/method/custom field. Category may include `defaultAssigneeId`. |
| PUT | `/api/settings` | Toggle/archive, or `{ reorderIds }` for categories. |
| POST/PATCH | `/api/staff` | Invite; activate/deactivate/resend/role. Deactivate requires reassignment strategy. |
| GET/PATCH | `/api/roles` | Permission matrix. Owner locked. |

## Reporting & jobs

| Method | Path | Notes |
|---|---|---|
| GET | `/api/dashboard` `/api/reports` `/api/queue` `/api/staff/performance` | Database aggregations. |
| GET | `/api/audit` `/api/notifications` | |
| POST | `/api/jobs/overdue` | Header `x-cron-secret`. Idempotent. |
| GET | `/api/health` | |

## Errors

JSON `{ error, code, ...extra }`. Production omits Zod `issues` and stack traces.
