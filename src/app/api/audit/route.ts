import { NextRequest } from "next/server";
import { api } from "@/lib/api";
import { json } from "@/lib/http";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET(req: NextRequest) {
  return api(req, async (user) => {
    requirePermission(user, "audit.view");
    const rows = await prisma.auditLog.findMany({
      where: { organizationId: user.organizationId },
      orderBy: { createdAt: "desc" },
      take: 80,
    });
    return json({
      items: rows.map((a) => ({
        id: a.id,
        actor: a.actorName,
        action: a.action,
        target: a.target,
        change: a.changeSummary,
        entityType: a.entityType,
        when: a.createdAt.toISOString(),
      })),
    });
  });
}

export async function DELETE(req: NextRequest) {
  return api(req, async (user) => {
    requirePermission(user, "audit.view");
    const result = await prisma.auditLog.deleteMany({
      where: { organizationId: user.organizationId },
    });
    return json({ ok: true, deleted: result.count });
  });
}
