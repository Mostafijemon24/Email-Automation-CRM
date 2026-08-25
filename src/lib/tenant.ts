import type { SessionUser } from "./auth";
import { canViewAllLeads } from "./auth";
import { errors } from "./errors";
import { prisma } from "./db";

export function leadScopeWhere(user: SessionUser) {
  const base = { organizationId: user.organizationId, archivedAt: null };
  if (canViewAllLeads(user)) return base;
  return { ...base, assignedUserId: user.id };
}

export async function getAccessibleLead(user: SessionUser, id: string) {
  const lead = await prisma.lead.findFirst({
    where: { id, organizationId: user.organizationId, archivedAt: null },
    include: {
      status: true,
      category: true,
      source: true,
      website: true,
      assignedUser: true,
    },
  });
  if (!lead) throw errors.notFound("Lead not found");
  if (!canViewAllLeads(user) && lead.assignedUserId !== user.id) {
    throw errors.forbidden("You are not authorized to access this lead");
  }
  return lead;
}

export async function getOrgStatus(organizationId: string, key: string) {
  const st = await prisma.leadStatus.findUnique({
    where: { organizationId_key: { organizationId, key } },
  });
  if (!st) throw errors.server(`Status '${key}' is not configured`);
  return st;
}
