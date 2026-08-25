import { prisma } from "../db";
import { errors } from "../errors";
import { normalizeEmail, normalizePhone } from "../normalize";
import type { SessionUser } from "../auth";
import { can, requirePermission } from "../auth";
import { getAccessibleLead, getOrgStatus, leadScopeWhere } from "../tenant";
import { assertTransition, isTerminalKey } from "../status-machine";
import { notify, writeActivity, writeAudit } from "./activity";
import { Prisma } from "@prisma/client";

export function serializeLead(lead: {
  id: string;
  publicId: string;
  name: string;
  email: string | null;
  phone: string | null;
  message: string | null;
  priority: string;
  lastContactAt: Date | null;
  nextFollowUpAt: Date | null;
  convertedAt: Date | null;
  closedAt: Date | null;
  closeReason: string | null;
  createdAt: Date;
  status: { id: string; key: string; name: string; color: string; icon: string; isTerminal: boolean };
  category: { id: string; name: string; color: string } | null;
  source: { id: string; name: string } | null;
  website: { id: string; name: string } | null;
  assignedUser: { id: string; name: string; color: string; role?: { name: string } } | null;
  followUps?: { id: string }[];
  conversion?: { value: number; convertedAt: Date; conversionType: string | null } | null;
  appointments?: { scheduledAt: Date; status: string }[];
}) {
  const now = new Date();
  const overdue = !!(
    lead.nextFollowUpAt &&
    lead.nextFollowUpAt < now &&
    !lead.status.isTerminal
  );
  const dueToday = !!(
    lead.nextFollowUpAt &&
    !overdue &&
    lead.nextFollowUpAt.toDateString() === now.toDateString()
  );
  return {
    id: lead.id,
    publicId: lead.publicId,
    name: lead.name,
    email: lead.email,
    phone: lead.phone,
    message: lead.message,
    priority: lead.priority,
    lastContactAt: lead.lastContactAt?.toISOString() ?? null,
    nextFollowUpAt: lead.nextFollowUpAt?.toISOString() ?? null,
    convertedAt: lead.convertedAt?.toISOString() ?? null,
    closedAt: lead.closedAt?.toISOString() ?? null,
    closeReason: lead.closeReason,
    createdAt: lead.createdAt.toISOString(),
    overdue,
    dueToday,
    followUpCount: lead.followUps?.length ?? 0,
    status: {
      id: lead.status.id,
      key: lead.status.key,
      name: lead.status.name,
      color: lead.status.color,
      icon: lead.status.icon,
      isTerminal: lead.status.isTerminal,
    },
    category: lead.category
      ? { id: lead.category.id, name: lead.category.name, color: lead.category.color }
      : null,
    source: lead.source ? { id: lead.source.id, name: lead.source.name } : null,
    website: lead.website ? { id: lead.website.id, name: lead.website.name } : null,
    assignee: lead.assignedUser
      ? {
          id: lead.assignedUser.id,
          name: lead.assignedUser.name,
          color: lead.assignedUser.color,
          role: lead.assignedUser.role?.name,
        }
      : null,
    conversion: lead.conversion
      ? {
          value: lead.conversion.value,
          convertedAt: lead.conversion.convertedAt.toISOString(),
          type: lead.conversion.conversionType,
        }
      : null,
    appointment: lead.appointments?.[0]
      ? {
          scheduledAt: lead.appointments[0].scheduledAt.toISOString(),
          status: lead.appointments[0].status,
        }
      : null,
    canConvert: !["converted", "closed", "notconv"].includes(lead.status.key),
    canClose: !["closed", "converted"].includes(lead.status.key),
    canReopen: ["closed", "notconv"].includes(lead.status.key),
  };
}

const listInclude = {
  status: true,
  category: true,
  source: true,
  website: true,
  assignedUser: { include: { role: true } },
  followUps: { select: { id: true } },
  conversion: true,
  appointments: { orderBy: { scheduledAt: "desc" as const }, take: 1 },
};

export async function nextPublicId(organizationId: string, tx: Prisma.TransactionClient | typeof prisma = prisma) {
  const rows = await tx.$queryRaw<[{ m: number | bigint | null }]>`
    SELECT MAX(CAST(substr(public_id, 4) AS INTEGER)) as m
    FROM leads
    WHERE organization_id = ${organizationId}
  `;
  const current = Number(rows[0]?.m ?? 2400);
  return `LD-${current + 1}`;
}

export async function findDuplicates(
  organizationId: string,
  opts: { email?: string | null; phone?: string | null; excludeId?: string },
) {
  const email = normalizeEmail(opts.email);
  const phone = normalizePhone(opts.phone);
  if (!email && !phone) return [];
  const or: Prisma.LeadWhereInput[] = [];
  if (email) or.push({ emailNormalized: email });
  if (phone) or.push({ phoneNormalized: phone });
  return prisma.lead.findMany({
    where: {
      organizationId,
      archivedAt: null,
      id: opts.excludeId ? { not: opts.excludeId } : undefined,
      OR: or,
    },
    include: listInclude,
    take: 5,
  });
}

export async function listLeads(
  user: SessionUser,
  query: {
    search?: string;
    status?: string;
    staff?: string;
    category?: string;
    source?: string;
    priority?: string;
    flag?: string;
    page?: number;
    pageSize?: number;
    sortCol?: string;
    sortDir?: string;
  },
) {
  const page = Math.max(1, query.page || 1);
  const pageSize = Math.min(50, Math.max(5, query.pageSize || 9));
  const where: Prisma.LeadWhereInput = { ...leadScopeWhere(user) };

  if (query.search?.trim()) {
    const q = query.search.trim();
    const digits = q.replace(/\D/g, "");
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
      {
        OR: [
          { name: { contains: q } },
          { email: { contains: q } },
          { publicId: { contains: q.toUpperCase() } },
          ...(digits.length >= 4 ? [{ phoneNormalized: { contains: digits } }] : []),
        ],
      },
    ];
  }
  if (query.status) {
    const st = await prisma.leadStatus.findFirst({
      where: { organizationId: user.organizationId, OR: [{ id: query.status }, { key: query.status }] },
    });
    if (st) where.statusId = st.id;
  }
  if (query.staff) where.assignedUserId = query.staff;
  if (query.category) where.categoryId = query.category;
  if (query.source) where.sourceId = query.source;
  if (query.priority) where.priority = query.priority;

  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(start.getTime() + 86400000);
  if (query.flag === "overdue") {
    where.nextFollowUpAt = { lt: now };
    where.status = { isTerminal: false };
  } else if (query.flag === "today") {
    where.nextFollowUpAt = { gte: start, lt: end };
    where.status = { isTerminal: false };
  } else if (query.flag === "converted") {
    where.status = { key: "converted" };
  }

  const dir = query.sortDir === "asc" ? "asc" : "desc";
  let orderBy: Prisma.LeadOrderByWithRelationInput = { createdAt: dir };
  if (query.sortCol === "name") orderBy = { name: dir };
  if (query.sortCol === "next") orderBy = { nextFollowUpAt: dir };

  const [total, rows] = await Promise.all([
    prisma.lead.count({ where }),
    prisma.lead.findMany({
      where,
      include: listInclude,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return {
    data: rows.map(serializeLead),
    page,
    pageSize,
    total,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function createLead(
  user: SessionUser,
  input: {
    name: string;
    email?: string;
    phone?: string;
    message?: string;
    categoryId?: string;
    sourceId?: string;
    assignedUserId?: string;
    websiteId?: string;
    formId?: string;
    priority?: string;
    forceCreate?: boolean;
    mergeIntoId?: string;
    addInquiryToId?: string;
  },
  actorName = user.name,
) {
  requirePermission(user, "leads.create");
  const name = input.name?.trim();
  if (!name) throw errors.validation("Name is required");

  if (input.addInquiryToId) {
    const existing = await getAccessibleLead(user, input.addInquiryToId);
    await prisma.$transaction(async (tx) => {
      await tx.leadInquiry.create({
        data: {
          leadId: existing.id,
          websiteId: input.websiteId || null,
          formId: input.formId || null,
          message: input.message || null,
          sourceId: input.sourceId || null,
        },
      });
      await writeActivity({
        tx,
        organizationId: user.organizationId,
        leadId: existing.id,
        actor: user,
        actorName,
        type: "created",
        title: "New inquiry added",
        description: input.message || "Additional inquiry attached to existing lead",
      });
    });
    return { mode: "inquiry", lead: serializeLead(await reloadLead(existing.id)) };
  }

  if (input.mergeIntoId) {
    return { mode: "merge", lead: serializeLead(await reloadLead(input.mergeIntoId)) };
  }

  const dups = await findDuplicates(user.organizationId, {
    email: input.email,
    phone: input.phone,
  });
  if (dups.length && !input.forceCreate) {
    throw errors.duplicate("Possible duplicate lead", {
      duplicates: dups.map(serializeLead),
    });
  }

  const org = await prisma.organization.findUniqueOrThrow({ where: { id: user.organizationId } });
  const newStatus = await getOrgStatus(user.organizationId, "new");

  let assignedUserId = input.assignedUserId || null;
  if (!assignedUserId && input.categoryId) {
    const cat = await prisma.leadCategory.findFirst({
      where: { id: input.categoryId, organizationId: user.organizationId },
    });
    assignedUserId = cat?.defaultAssigneeId || null;
  }

  const created = await prisma.$transaction(async (tx) => {
    const publicId = await nextPublicId(user.organizationId, tx);
    const lead = await tx.lead.create({
      data: {
        organizationId: user.organizationId,
        publicId,
        name,
        email: input.email?.trim() || null,
        emailNormalized: normalizeEmail(input.email),
        phone: input.phone?.trim() || null,
        phoneNormalized: normalizePhone(input.phone),
        message: input.message || null,
        categoryId: input.categoryId || null,
        sourceId: input.sourceId || null,
        websiteId: input.websiteId || null,
        formId: input.formId || null,
        statusId: newStatus.id,
        assignedUserId,
        createdById: user.id,
        priority: input.priority || "Normal",
        lastContactAt: new Date(),
        nextFollowUpAt: new Date(Date.now() + 86400000),
      },
    });
    if (assignedUserId) {
      await tx.leadAssignment.create({
        data: {
          leadId: lead.id,
          assignedToId: assignedUserId,
          assignedById: user.id,
        },
      });
    }
    const cat = input.categoryId
      ? await tx.leadCategory.findUnique({ where: { id: input.categoryId } })
      : null;
    const src = input.sourceId ? await tx.leadSource.findUnique({ where: { id: input.sourceId } }) : null;
    await writeActivity({
      tx,
      organizationId: user.organizationId,
      leadId: lead.id,
      actor: user,
      actorName,
      type: "created",
      title: "Lead created",
      description: [cat?.name, src?.name].filter(Boolean).join(" · ") || undefined,
    });
    if (assignedUserId) {
      const assignee = await tx.user.findUnique({ where: { id: assignedUserId } });
      await writeActivity({
        tx,
        organizationId: user.organizationId,
        leadId: lead.id,
        actor: user,
        type: "assigned",
        title: `Assigned to ${assignee?.name || "staff"}`,
        description: cat ? `${cat.name} category rule` : "Manual assignment",
      });
      if (assignee && assignee.id !== user.id) {
        await notify({
          tx,
          userId: assignee.id,
          leadId: lead.id,
          type: "lead_assigned",
          title: "New lead assigned",
          body: `${name} was assigned to you.`,
        });
      }
    }
    await writeAudit({
      tx,
      organizationId: user.organizationId,
      actor: user,
      action: "lead.created",
      entityType: "lead",
      entityId: lead.id,
      target: name,
      changeSummary: cat?.name || null,
    });
    return lead;
  });

  return { mode: "created", lead: serializeLead(await reloadLead(created.id)) };
}

export async function reloadLead(id: string) {
  return prisma.lead.findUniqueOrThrow({
    where: { id },
    include: {
      ...listInclude,
      followUps: { include: { contactMethod: true, staff: true }, orderBy: { sequence: "asc" } },
      activities: { orderBy: { createdAt: "desc" }, take: 80 },
      assignments: {
        include: { assignedTo: true, assignedBy: true, previousAssignee: true },
        orderBy: { assignedAt: "desc" },
      },
      appointments: { orderBy: { scheduledAt: "desc" } },
    },
  });
}

export async function getLeadDetail(user: SessionUser, id: string) {
  await getAccessibleLead(user, id);
  const lead = await reloadLead(id);
  const audits = await prisma.auditLog.findMany({
    where: { organizationId: user.organizationId, entityId: id },
    orderBy: { createdAt: "desc" },
    take: 40,
  });
  return {
    ...serializeLead(lead),
    message: lead.message,
    followUps: lead.followUps.map((f) => ({
      id: f.id,
      seq: f.sequence,
      method: f.contactMethod?.name || "Phone Call",
      methodIcon: f.contactMethod?.icon || "ph ph-phone",
      result: f.result,
      notes: f.notes,
      staff: f.staff?.name || "Staff",
      when: f.followUpAt.toISOString(),
      next: f.nextFollowUpAt?.toISOString() || null,
    })),
    timeline: lead.activities.map((a) => ({
      id: a.id,
      type: a.type,
      title: a.title,
      detail: a.description,
      when: a.createdAt.toISOString(),
      actor: a.actorName,
    })),
    assignments: lead.assignments,
    appointments: lead.appointments,
    audit: audits.map((a) => ({
      event: a.action,
      change: a.changeSummary,
      when: a.createdAt.toISOString(),
      actor: a.actorName,
    })),
  };
}

export async function assignLead(user: SessionUser, leadId: string, assignedToId: string) {
  if (!can(user, "leads.assign") && !can(user, "leads.reassign")) {
    throw errors.forbidden();
  }
  const lead = await getAccessibleLead(user, leadId);
  if (lead.assignedUserId === assignedToId) return serializeLead(await reloadLead(leadId));
  const to = await prisma.user.findFirst({
    where: { id: assignedToId, organizationId: user.organizationId, status: "active" },
  });
  if (!to) throw errors.validation("Staff member not found");
  const fromName = lead.assignedUser?.name || "Unassigned";

  await prisma.$transaction(async (tx) => {
    await tx.lead.update({
      where: { id: lead.id },
      data: { assignedUserId: to.id, version: { increment: 1 } },
    });
    await tx.leadAssignment.create({
      data: {
        leadId: lead.id,
        assignedToId: to.id,
        assignedById: user.id,
        previousAssigneeId: lead.assignedUserId,
      },
    });
    await writeActivity({
      tx,
      organizationId: user.organizationId,
      leadId: lead.id,
      actor: user,
      type: "assigned",
      title: `Reassigned to ${to.name}`,
      description: `From ${fromName}`,
    });
    await writeAudit({
      tx,
      organizationId: user.organizationId,
      actor: user,
      action: "lead.reassigned",
      entityType: "lead",
      entityId: lead.id,
      target: lead.name,
      changeSummary: `${fromName} → ${to.name}`,
    });
    await notify({
      tx,
      userId: to.id,
      leadId: lead.id,
      type: "lead_reassigned",
      title: "Lead reassigned",
      body: `${lead.name} was assigned to you.`,
    });
  });
  return serializeLead(await reloadLead(leadId));
}

export async function convertLead(
  user: SessionUser,
  leadId: string,
  input: { value?: number; notes?: string; convertedAt?: string; conversionType?: string },
) {
  requirePermission(user, "leads.edit");
  const lead = await getAccessibleLead(user, leadId);
  if (lead.status.key === "converted") throw errors.conflict("Lead is already converted");
  try {
    assertTransition(lead.status.key, "converted");
  } catch (e) {
    throw errors.validation((e as Error).message);
  }
  const convertedStatus = await getOrgStatus(user.organizationId, "converted");
  const when = input.convertedAt ? new Date(input.convertedAt) : new Date();

  await prisma.$transaction(async (tx) => {
    const existing = await tx.conversion.findUnique({ where: { leadId: lead.id } });
    if (existing) throw errors.conflict("Lead is already converted");
    await tx.conversion.create({
      data: {
        leadId: lead.id,
        convertedById: user.id,
        convertedAt: when,
        conversionType: input.conversionType || lead.category?.name || null,
        value: Number(input.value) || 0,
        notes: input.notes || null,
      },
    });
    await tx.lead.update({
      where: { id: lead.id },
      data: {
        statusId: convertedStatus.id,
        convertedAt: when,
        nextFollowUpAt: null,
        version: { increment: 1 },
      },
    });
    await writeActivity({
      tx,
      organizationId: user.organizationId,
      leadId: lead.id,
      actor: user,
      type: "converted",
      title: "Lead converted",
      description: `${input.value ? `$${Number(input.value).toLocaleString("en-US")} · ` : ""}${lead.category?.name || ""}`.trim(),
    });
    await writeAudit({
      tx,
      organizationId: user.organizationId,
      actor: user,
      action: "lead.converted",
      entityType: "lead",
      entityId: lead.id,
      target: lead.name,
      changeSummary: input.value ? `$${Number(input.value).toLocaleString("en-US")} revenue` : null,
    });
    if (lead.assignedUserId) {
      await notify({
        tx,
        userId: lead.assignedUserId,
        leadId: lead.id,
        type: "lead_converted",
        title: "Lead converted",
        body: `${lead.name} was marked converted.`,
      });
    }
  });
  return serializeLead(await reloadLead(leadId));
}

export async function closeLead(user: SessionUser, leadId: string, reason: string) {
  requirePermission(user, "leads.edit");
  if (!reason?.trim()) throw errors.validation("Close reason is required");
  const lead = await getAccessibleLead(user, leadId);
  try {
    assertTransition(lead.status.key, "closed");
  } catch (e) {
    throw errors.validation((e as Error).message);
  }
  const closed = await getOrgStatus(user.organizationId, "closed");
  await prisma.$transaction(async (tx) => {
    await tx.lead.update({
      where: { id: lead.id },
      data: {
        statusId: closed.id,
        closedAt: new Date(),
        closeReason: reason,
        nextFollowUpAt: null,
        version: { increment: 1 },
      },
    });
    await writeActivity({
      tx,
      organizationId: user.organizationId,
      leadId: lead.id,
      actor: user,
      type: "closed",
      title: "Lead closed",
      description: `Reason: ${reason}`,
    });
    await writeAudit({
      tx,
      organizationId: user.organizationId,
      actor: user,
      action: "lead.closed",
      entityType: "lead",
      entityId: lead.id,
      target: lead.name,
      changeSummary: `Reason: ${reason}`,
    });
    if (lead.assignedUserId) {
      await notify({
        tx,
        userId: lead.assignedUserId,
        leadId: lead.id,
        type: "lead_closed",
        title: "Lead closed",
        body: `${lead.name} was closed (${reason}).`,
      });
    }
  });
  return serializeLead(await reloadLead(leadId));
}

export async function reopenLead(user: SessionUser, leadId: string) {
  requirePermission(user, "leads.edit");
  const lead = await getAccessibleLead(user, leadId);
  try {
    assertTransition(lead.status.key, "followup");
  } catch (e) {
    throw errors.validation((e as Error).message);
  }
  const followup = await getOrgStatus(user.organizationId, "followup");
  await prisma.$transaction(async (tx) => {
    await tx.lead.update({
      where: { id: lead.id },
      data: {
        statusId: followup.id,
        closedAt: null,
        closeReason: null,
        nextFollowUpAt: new Date(Date.now() + 86400000),
        version: { increment: 1 },
      },
    });
    await writeActivity({
      tx,
      organizationId: user.organizationId,
      leadId: lead.id,
      actor: user,
      type: "status",
      title: "Lead reopened",
      description: "Status set to Follow-Up Needed",
    });
    await writeAudit({
      tx,
      organizationId: user.organizationId,
      actor: user,
      action: "lead.reopened",
      entityType: "lead",
      entityId: lead.id,
      target: lead.name,
    });
  });
  return serializeLead(await reloadLead(leadId));
}

export async function changeStatus(user: SessionUser, leadId: string, statusKey: string) {
  requirePermission(user, "leads.edit");
  const lead = await getAccessibleLead(user, leadId);
  try {
    assertTransition(lead.status.key, statusKey);
  } catch (e) {
    throw errors.validation((e as Error).message);
  }
  if (statusKey === "converted") return convertLead(user, leadId, {});
  if (statusKey === "closed") throw errors.validation("Use the close endpoint with a reason");
  const st = await getOrgStatus(user.organizationId, statusKey);
  await prisma.$transaction(async (tx) => {
    await tx.lead.update({
      where: { id: lead.id },
      data: { statusId: st.id, version: { increment: 1 } },
    });
    await writeActivity({
      tx,
      organizationId: user.organizationId,
      leadId: lead.id,
      actor: user,
      type: "status",
      title: `Marked ${st.name}`,
    });
  });
  return serializeLead(await reloadLead(leadId));
}

export async function bulkUpdate(
  user: SessionUser,
  ids: string[],
  action: "assign" | "status" | "close" | "tag",
  payload: { assignedUserId?: string; statusKey?: string; reason?: string },
) {
  if (!ids.length) throw errors.validation("No leads selected");
  const results = [];
  for (const id of ids) {
    if (action === "assign" && payload.assignedUserId) {
      results.push(await assignLead(user, id, payload.assignedUserId));
    } else if (action === "status" && payload.statusKey) {
      results.push(await changeStatus(user, id, payload.statusKey));
    } else if (action === "close") {
      results.push(await closeLead(user, id, payload.reason || "Other"));
    }
  }
  return { updated: results.length };
}

export { isTerminalKey };
