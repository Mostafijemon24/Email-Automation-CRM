import { prisma } from "../db";
import type { SessionUser } from "../auth";
import { requirePermission } from "../auth";
import { errors } from "../errors";
import { displayRole } from "../permissions";

export async function bootstrap(user: SessionUser) {
  const [categories, sources, statuses, staff, methods, results, closeReasons, websites, org] =
    await Promise.all([
      prisma.leadCategory.findMany({
        where: { organizationId: user.organizationId, archivedAt: null },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.leadSource.findMany({
        where: { organizationId: user.organizationId, archivedAt: null },
        orderBy: { name: "asc" },
      }),
      prisma.leadStatus.findMany({
        where: { organizationId: user.organizationId, archivedAt: null },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.user.findMany({
        where: { organizationId: user.organizationId },
        include: { role: true, _count: { select: { assignedLeads: true } } },
        orderBy: { createdAt: "asc" },
      }),
      prisma.contactMethod.findMany({
        where: { organizationId: user.organizationId, active: true },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.followUpResult.findMany({
        where: { organizationId: user.organizationId },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.closeReason.findMany({
        where: { organizationId: user.organizationId },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.website.findMany({
        where: { organizationId: user.organizationId },
        include: { forms: true },
      }),
      prisma.organization.findUniqueOrThrow({ where: { id: user.organizationId } }),
    ]);

  const catCounts = await prisma.lead.groupBy({
    by: ["categoryId"],
    where: { organizationId: user.organizationId, archivedAt: null },
    _count: true,
  });
  const countMap = new Map(catCounts.map((c) => [c.categoryId, c._count]));

  return {
    me: {
      id: user.id,
      name: user.name,
      email: user.email,
      roleKey: user.roleKey,
      roleName: user.roleName,
      color: user.color,
      permissions: user.permissions,
      orgName: user.orgName,
      timezone: user.timezone,
      currency: user.currency,
    },
    org: {
      id: org.id,
      name: org.name,
      timezone: org.timezone,
      currency: org.currency,
      maxFollowUps: org.maxFollowUps,
      followUpClosePolicy: org.followUpClosePolicy,
    },
    categories: categories.map((c) => ({
      ...c,
      count: countMap.get(c.id) || 0,
    })),
    sources,
    statuses,
    staff: staff
      .slice()
      .sort((a, b) => {
        const order = [
          "alex@northwind.co",
          "sarah@northwind.co",
          "james@northwind.co",
          "emily@northwind.co",
          "daniel@northwind.co",
        ];
        const ia = order.indexOf(a.email);
        const ib = order.indexOf(b.email);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      })
      .map((s) => ({
      id: s.id,
      name: s.name,
      email: s.email,
      role: displayRole(s.email, s.role.key, s.role.name),
      roleKey: s.role.key,
      color: s.color,
      status: s.status,
      leads: s._count.assignedLeads,
    })),
    contactMethods: methods,
    followUpResults: results,
    closeReasons,
    websites,
  };
}

export async function toggleCategory(user: SessionUser, id: string, active: boolean) {
  requirePermission(user, "settings.manage");
  const cat = await prisma.leadCategory.findFirst({
    where: { id, organizationId: user.organizationId },
  });
  if (!cat) throw errors.notFound("Category not found");
  return prisma.leadCategory.update({
    where: { id },
    data: { active, archivedAt: active ? null : new Date() },
  });
}

export async function updateOrg(
  user: SessionUser,
  data: { name?: string; timezone?: string; maxFollowUps?: number; followUpClosePolicy?: string },
) {
  requirePermission(user, "settings.manage");
  return prisma.organization.update({
    where: { id: user.organizationId },
    data: {
      name: data.name,
      timezone: data.timezone,
      maxFollowUps: data.maxFollowUps,
      followUpClosePolicy: data.followUpClosePolicy,
    },
  });
}

export async function deactivateStaff(
  user: SessionUser,
  staffId: string,
  strategy: "unassigned" | "manager" | string,
) {
  requirePermission(user, "staff.manage");
  const staff = await prisma.user.findFirst({
    where: { id: staffId, organizationId: user.organizationId },
  });
  if (!staff) throw errors.notFound("Staff not found");
  let targetId: string | null = null;
  if (strategy === "unassigned") targetId = null;
  else if (strategy === "manager") {
    const mgr = await prisma.user.findFirst({
      where: { organizationId: user.organizationId, role: { key: { in: ["admin", "owner"] } }, status: "active" },
    });
    targetId = mgr?.id || null;
  } else {
    targetId = strategy;
  }
  await prisma.$transaction([
    prisma.lead.updateMany({
      where: {
        organizationId: user.organizationId,
        assignedUserId: staffId,
        status: { isTerminal: false },
      },
      data: { assignedUserId: targetId },
    }),
    prisma.user.update({ where: { id: staffId }, data: { status: "inactive" } }),
  ]);
  return { ok: true };
}
