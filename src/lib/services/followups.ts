import { prisma } from "../db";
import { errors } from "../errors";
import { requirePermission } from "../auth";
import type { SessionUser } from "../auth";
import { getAccessibleLead, getOrgStatus } from "../tenant";
import { assertTransition } from "../status-machine";
import { notify, writeActivity, writeAudit } from "./activity";
import { reloadLead, serializeLead } from "./leads";

const NEXT_OFFSET: Record<string, number> = { "0": 0, "1": 1, "3": 3, "7": 7, "14": 14 };

export async function addFollowUp(
  user: SessionUser,
  leadId: string,
  input: {
    contactMethodId?: string;
    method?: string;
    result?: string;
    notes?: string;
    next?: string;
    nextFollowUpAt?: string;
    statusKey?: string;
  },
) {
  requirePermission(user, "followups.create");
  const lead = await getAccessibleLead(user, leadId);
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: user.organizationId } });
  const last = await prisma.followUp.findFirst({
    where: { leadId },
    orderBy: { sequence: "desc" },
  });
  const seq = (last?.sequence || 0) + 1;
  if (seq > org.maxFollowUps && org.followUpClosePolicy === "auto") {
    throw errors.validation(`Maximum of ${org.maxFollowUps} follow-ups reached. Close this lead.`);
  }

  let methodId = input.contactMethodId || null;
  if (!methodId && input.method) {
    const m = await prisma.contactMethod.findFirst({
      where: { organizationId: user.organizationId, name: input.method },
    });
    methodId = m?.id || null;
  }

  const now = new Date();
  let nextAt: Date | null = null;
  if (input.nextFollowUpAt) nextAt = new Date(input.nextFollowUpAt);
  else if (input.next != null) {
    const days = NEXT_OFFSET[input.next] ?? 3;
    nextAt = new Date(now);
    nextAt.setDate(nextAt.getDate() + days);
    nextAt.setHours(11, 0, 0, 0);
  }

  const statusKey = input.statusKey || "followup";
  if (statusKey !== lead.status.key) {
    try {
      assertTransition(lead.status.key, statusKey);
    } catch (e) {
      throw errors.validation((e as Error).message);
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.followUp.create({
      data: {
        leadId,
        sequence: seq,
        staffId: user.id,
        contactMethodId: methodId,
        followUpAt: now,
        notes: input.notes || null,
        result: input.result || null,
        nextFollowUpAt: nextAt,
        completedAt: now,
      },
    });
    const data: {
      lastContactAt: Date;
      nextFollowUpAt: Date | null;
      version: { increment: number };
      statusId?: string;
    } = {
      lastContactAt: now,
      nextFollowUpAt: nextAt,
      version: { increment: 1 },
    };
    if (statusKey && statusKey !== lead.status.key) {
      const st = await getOrgStatus(user.organizationId, statusKey);
      data.statusId = st.id;
    }
    await tx.lead.update({ where: { id: leadId }, data });
    const methodName =
      (methodId && (await tx.contactMethod.findUnique({ where: { id: methodId } }))?.name) ||
      input.method ||
      "Follow-up";
    await writeActivity({
      tx,
      organizationId: user.organizationId,
      leadId,
      actor: user,
      type: "followup",
      title: `Follow-up #${seq} — ${methodName}`,
      description: input.result ? `Result: ${input.result}` : undefined,
    });
    await writeAudit({
      tx,
      organizationId: user.organizationId,
      actor: user,
      action: "followup.created",
      entityType: "lead",
      entityId: leadId,
      target: lead.name,
      changeSummary: `${methodName} → ${input.result || ""}`,
    });
  });

  const warnMax = seq >= org.maxFollowUps;
  return { lead: serializeLead(await reloadLead(leadId)), sequence: seq, suggestClose: warnMax };
}

export async function queueLeads(user: SessionUser) {
  const { leadScopeWhere } = await import("../tenant");
  const where = leadScopeWhere(user);
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(start.getTime() + 86400000);
  const include = {
    status: true,
    category: true,
    source: true,
    website: true,
    assignedUser: { include: { role: true } },
    followUps: { include: { contactMethod: true, staff: true }, orderBy: { sequence: "desc" as const }, take: 1 },
    conversion: true,
    appointments: { orderBy: { scheduledAt: "desc" as const }, take: 1 },
  };

  const [overdue, today, upcoming, completed] = await Promise.all([
    prisma.lead.findMany({
      where: { ...where, nextFollowUpAt: { lt: now }, status: { isTerminal: false } },
      include,
      orderBy: { nextFollowUpAt: "asc" },
      take: 40,
    }),
    prisma.lead.findMany({
      where: {
        ...where,
        nextFollowUpAt: { gte: start, lt: end },
        status: { isTerminal: false },
      },
      include,
      orderBy: [{ priority: "desc" }, { nextFollowUpAt: "asc" }],
      take: 40,
    }),
    prisma.lead.findMany({
      where: {
        ...where,
        nextFollowUpAt: { gte: end },
        status: { isTerminal: false },
      },
      include,
      orderBy: { nextFollowUpAt: "asc" },
      take: 20,
    }),
    prisma.lead.findMany({
      where: { ...where, OR: [{ status: { key: "converted" } }, { followUps: { some: {} } }] },
      include,
      orderBy: { updatedAt: "desc" },
      take: 12,
    }),
  ]);

  const map = (rows: typeof overdue) =>
    rows.map((l) => {
      const last = l.followUps[0];
      return {
        ...serializeLead(l),
        prevResult: last?.result || "No contact yet",
      };
    });

  return {
    overdue: map(overdue),
    today: map(today),
    upcoming: map(upcoming),
    completed: map(completed).filter((l) => l.status.key === "converted" || l.followUpCount >= 3).slice(0, 8),
  };
}

export { notify };
