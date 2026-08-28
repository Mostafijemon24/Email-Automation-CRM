import { prisma } from "../db";
import { notify } from "./activity";
import { orgDayRange } from "../timezone";

function dayKey(timeZone: string, now = new Date()) {
  const { start } = orgDayRange(timeZone, now);
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now) ||
    start.toISOString().slice(0, 10);
}

export async function generateOverdueNotifications(organizationId?: string) {
  const orgs = organizationId
    ? await prisma.organization.findMany({ where: { id: organizationId } })
    : await prisma.organization.findMany();
  const now = new Date();
  let created = 0;
  for (const org of orgs) {
    const key = dayKey(org.timezone, now);
    const { start, end } = orgDayRange(org.timezone, now);
    const overdue = await prisma.lead.findMany({
      where: {
        organizationId: org.id,
        archivedAt: null,
        nextFollowUpAt: { lt: now },
        status: { isTerminal: false },
        assignedUserId: { not: null },
      },
      select: { id: true, name: true, assignedUserId: true },
      take: 500,
    });
    const due = await prisma.lead.findMany({
      where: {
        organizationId: org.id,
        archivedAt: null,
        nextFollowUpAt: { gte: start, lt: end },
        status: { isTerminal: false },
        assignedUserId: { not: null },
      },
      select: { id: true, name: true, assignedUserId: true },
      take: 500,
    });
    for (const lead of overdue) {
      if (!lead.assignedUserId) continue;
      const row = await notify({
        userId: lead.assignedUserId,
        leadId: lead.id,
        type: "followup_overdue",
        title: "Follow-up overdue",
        body: `${lead.name} missed a scheduled follow-up.`,
        dedupeKey: `overdue:${lead.id}:${key}`,
      });
      if (row && "createdAt" in row && row.createdAt && row.createdAt.getTime() > now.getTime() - 4000) created += 1;
    }
    for (const lead of due) {
      if (!lead.assignedUserId) continue;
      const row = await notify({
        userId: lead.assignedUserId,
        leadId: lead.id,
        type: "followup_due",
        title: "Follow-up due today",
        body: `${lead.name} is due for follow-up today.`,
        dedupeKey: `due:${lead.id}:${key}`,
      });
      if (row && "createdAt" in row && row.createdAt && row.createdAt.getTime() > now.getTime() - 4000) created += 1;
    }
  }
  return { created, checked: orgs.length };
}
