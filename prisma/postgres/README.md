# PostgreSQL production baseline (not applied)

This directory is a **prepared** PostgreSQL schema. It has **not** been applied to any database.

Local development remains SQLite:

- `prisma/schema.prisma` — provider `sqlite`
- `prisma/migrations/` — SQLite history (keep; do not replay on Postgres)
- `prisma/dev.db` — do not delete

## Status

| State | Status |
| --- | --- |
| Schema ready (desired models) | yes — current `schema.prisma` / companion `schema.postgresql.prisma` |
| Migration ready (Postgres SQL generated) | yes — `0001_baseline.sql` + additive `0002_auth_import_setup.sql` + `0003_oauth_connections.sql` + `0004_outgoing_webhooks.sql` |
| Staging tested | **no** |
| Production database provisioned | **no** |
| Production deployed | **no** |

## Do not

- Run `prisma/migrations` against PostgreSQL
- Run `prisma migrate deploy` using the SQLite history
- Run `prisma migrate reset` on staging/production
- Run `npm run db:seed` (Northwind wipe) on production
- Connect this planning work to a live production database

## Preferred cutover (later)

1. Provision **empty** PostgreSQL (staging first).
2. Point a **separate** env / worktree at Postgres (`DATABASE_URL=postgresql://…`).
3. Switch that worktree’s `prisma/schema.prisma` provider to `postgresql` (or use `schema.postgresql.prisma` as the schema).
4. Apply `0001_baseline.sql` to the empty database (or `prisma migrate diff` regenerated SQL after a schema review).
5. Insert a Prisma migration baseline so future `migrate deploy` does not replay SQLite files.
6. `npx prisma generate`
7. `tsx prisma/seed.production.ts` (idempotent; no demo users)
8. `POST /api/setup` with `x-setup-secret` to create the first Owner
9. Run tests against staging, then consider production

Exact command lists are in the migration readiness report (Cursor vs server vs manual).
