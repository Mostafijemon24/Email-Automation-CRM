import { prisma } from "../db";
import type { Prisma } from "@prisma/client";

/**
 * Single assignment engine: category default assignee, optionally gated by
 * AssignmentRule.strategy. Round-robin / other strategies are not implemented.
 */
export async function resolveDefaultAssignee(
  organizationId: string,
  categoryId: string | null | undefined,
  db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<string | null> {
  if (!categoryId) return null;
  const rule = await db.assignmentRule.findFirst({
    where: { organizationId, active: true },
    orderBy: { name: "asc" },
  });
  const strategy = rule?.strategy || "category_default";
  if (strategy !== "category_default") return null;
  const cat = await db.leadCategory.findFirst({
    where: { id: categoryId, organizationId },
  });
  return cat?.defaultAssigneeId || null;
}
