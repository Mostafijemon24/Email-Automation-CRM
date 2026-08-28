-- SQLite-only string REPLACE. PostgreSQL also has REPLACE(), but CAST of non-numeric
-- public_id values is safer in application code (nextPublicId skips collisions).
-- Keep this for existing SQLite databases; do not re-run on Postgres without review.
UPDATE organizations
SET lead_seq = (
  SELECT COALESCE(MAX(CAST(REPLACE(public_id, 'LD-', '') AS INTEGER)), 2400)
  FROM leads
  WHERE leads.organization_id = organizations.id
);
