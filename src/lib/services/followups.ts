import { prisma } from "../db";
import { errors } from "../errors";
import { requirePermission } from "../auth";
import type { SessionUser } from "../auth";
import { getAccessibleLead, getOrgStatus, leadScopeWhere } from "../tenant";
import { assertTransition } from "../status-machine";
import { notify, writeActivity, writeAudit } from "./activity";
import { reloadLead, serializeLead } from "./leads";
import { orgDayRange } from "../timezone";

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
  if (seq > org.maxFollowUps) {
    if (org.followUpClosePolicy === "auto") {
      throw errors.validation(`Maximum of ${org.maxFollowUps} follow-ups reached. This lead should be closed.`);
    }
    throw errors.validation(`Maximum of ${org.maxFollowUps} follow-ups reached.`);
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
    nextAt = new Date(now.getTime() + days * 86400000);
    const { start } = orgDayRange(user.timezone, nextAt);
    nextAt = new Date(start.getTime() + 11 * 3600000);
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
    if (lead.assignedUserId && nextAt) {
      await notify({
        tx,
        userId: lead.assignedUserId,
        leadId,
        type: "followup_due",
        title: "Follow-up scheduled",
        body: `Next follow-up for ${lead.name} is set.`,
        dedupeKey: `followup-due:${leadId}:${seq}`,
      });
    }
  });

  if (seq >= org.maxFollowUps && org.followUpClosePolicy === "auto") {
    const closed = await getOrgStatus(user.organizationId, "closed");
    await prisma.lead.update({
      where: { id: leadId },
      data: {
        statusId: closed.id,
        closedAt: new Date(),
        closeReason: "Max follow-ups reached",
        nextFollowUpAt: null,
        version: { increment: 1 },
      },
    });
  }

  const warnMax = seq >= org.maxFollowUps;
  return {
    lead: serializeLead(await reloadLead(leadId), { timeZone: user.timezone }),
    sequence: seq,
    suggestClose: warnMax,
    closePolicy: org.followUpClosePolicy,
    maxFollowUps: org.maxFollowUps,
  };
}

export async function updateFollowUp(
  user: SessionUser,
  leadId: string,
  followUpId: string,
  input: {
    result?: string;
    notes?: string;
    nextFollowUpAt?: string | null;
    followUpAt?: string;
    method?: string;
    contactMethodId?: string;
  },
) {
  requirePermission(user, "followups.edit");
  const lead = await getAccessibleLead(user, leadId);
  const fu = await prisma.followUp.findFirst({ where: { id: followUpId, leadId } });
  if (!fu) throw errors.notFound("Follow-up not found");

  let methodId = input.contactMethodId ?? fu.contactMethodId;
  if (input.method && !input.contactMethodId) {
    const m = await prisma.contactMethod.findFirst({
      where: { organizationId: user.organizationId, name: input.method },
    });
    methodId = m?.id || methodId;
  }

  const previous = {
    result: fu.result,
    notes: fu.notes,
    nextFollowUpAt: fu.nextFollowUpAt,
    followUpAt: fu.followUpAt,
    contactMethodId: fu.contactMethodId,
  };
  const nextAt =
    input.nextFollowUpAt === undefined
      ? fu.nextFollowUpAt
      : input.nextFollowUpAt
        ? new Date(input.nextFollowUpAt)
        : null;
  const when = input.followUpAt ? new Date(input.followUpAt) : fu.followUpAt;

  await prisma.$transaction(async (tx) => {
    await tx.followUp.update({
      where: { id: fu.id },
      data: {
        result: input.result ?? fu.result,
        notes: input.notes ?? fu.notes,
        nextFollowUpAt: nextAt,
        followUpAt: when,
        contactMethodId: methodId,
        feedback: JSON.stringify({
          previous,
          actorId: user.id,
          actorName: user.name,
          at: new Date().toISOString(),
        }),
      },
    });
    if (fu.sequence === (await tx.followUp.aggregate({ where: { leadId }, _max: { sequence: true } }))._max.sequence) {
      await tx.lead.update({
        where: { id: leadId },
        data: { nextFollowUpAt: nextAt, version: { increment: 1 } },
      });
    }
    await writeActivity({
      tx,
      organizationId: user.organizationId,
      leadId,
      actor: user,
      type: "followup",
      title: `Follow-up #${fu.sequence} corrected`,
      description: `Previous result: ${previous.result || "—"} → ${input.result ?? (fu.result || "—")}`,
      metadata: { previous, followUpId: fu.id },
    });
    await writeAudit({
      tx,
      organizationId: user.organizationId,
      actor: user,
      action: "followup.updated",
      entityType: "lead",
      entityId: leadId,
      target: lead.name,
      changeSummary: `FU #${fu.sequence} edited`,
      metadata: { previous, followUpId: fu.id },
    });
  });
  return serializeLead(await reloadLead(leadId), { timeZone: user.timezone });
}

export async function queueLeads(user: SessionUser) {
  const where = leadScopeWhere(user);
  const now = new Date();
  const { start, end } = orgDayRange(user.timezone, now);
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
        ...serializeLead(l, { timeZone: user.timezone }),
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
