export function isPostgresUrl(url = process.env.DATABASE_URL || "") {
  const u = url.trim().toLowerCase();
  return u.startsWith("postgres://") || u.startsWith("postgresql://");
}
