import { prisma } from "../db";
import type { Prisma } from "@prisma/client";

export type MatchRule = {
  id: string;
  categoryId: string;
  sourceId: string | null;
  staffId: string;
};

type RuleRow = { id: string; name: string; strategy: string; active: boolean };

export function parseMatchRule(row: RuleRow): MatchRule | null {
  if (row.strategy !== "match") return null;
  try {
    const j = JSON.parse(row.name) as { catId?: string; sourceId?: string | null; staffId?: string };
    if (typeof j.catId === "string" && typeof j.staffId === "string") {
      return { id: row.id, categoryId: j.catId, sourceId: j.sourceId || null, staffId: j.staffId };
    }
  } catch {
    /* not a match-rule payload */
  }
  return null;
}

export function encodeMatchRule(input: { categoryId: string; sourceId?: string | null; staffId: string }) {
  return JSON.stringify({
    catId: input.categoryId,
    sourceId: input.sourceId || null,
    staffId: input.staffId,
  });
}

/**
 * Exact category + source match wins, then category + any source, then
 * category.defaultAssigneeId. Round-robin is not implemented.
 */
export async function resolveDefaultAssignee(
  organizationId: string,
  categoryId: string | null | undefined,
  sourceId?: string | null,
  db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<string | null> {
  if (!categoryId) return null;
  const rows = await db.assignmentRule.findMany({
    where: { organizationId, active: true },
    orderBy: { name: "asc" },
  });
  const match = rows.map(parseMatchRule).filter((r): r is MatchRule => Boolean(r));
  if (sourceId) {
    const exact = match.find((r) => r.categoryId === categoryId && r.sourceId === sourceId);
    if (exact) return exact.staffId;
  }
  const anySource = match.find((r) => r.categoryId === categoryId && !r.sourceId);
  if (anySource) return anySource.staffId;
  const cat = await db.leadCategory.findFirst({
    where: { id: categoryId, organizationId },
  });
  return cat?.defaultAssigneeId || null;
}

export async function listMatchRules(organizationId: string) {
  const rows = await prisma.assignmentRule.findMany({
    where: { organizationId, active: true },
    orderBy: { name: "asc" },
  });
  return rows.map(parseMatchRule).filter((r): r is MatchRule => Boolean(r));
}
