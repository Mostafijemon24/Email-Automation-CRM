import { isPostgresUrl } from "./db-dialect";

/** Case-insensitive substring match on PostgreSQL; SQLite contains is already CI. */
export function containsCi(value: string): { contains: string; mode?: "insensitive" } {
  if (isPostgresUrl()) return { contains: value, mode: "insensitive" };
  return { contains: value };
}
