import { prisma } from "../db";
import { errors } from "../errors";
import { normalizeEmail, normalizePhone } from "../normalize";
import type { SessionUser } from "../auth";
import { can, requirePermission } from "../auth";
import { getAccessibleLead, getOrgStatus, leadScopeWhere } from "../tenant";
import { allowedTransitions, assertTransition, canCloseFrom, canConvertFrom, canReopenFrom, canScheduleAppointmentFrom, isTerminalKey } from "../status-machine";
import { notify, writeActivity, writeAudit } from "./activity";
import { resolveDefaultAssignee } from "./assignment";
import { Prisma } from "@prisma/client";
import { isDueToday, isOverdue, orgDayRange } from "../timezone";
import { containsCi } from "../prisma-filters";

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
  form?: { id: string; name: string } | null;
  assignedUser: { id: string; name: string; color: string; role?: { name: string } } | null;
  followUps?: { id: string }[];
  conversion?: { value: number; convertedAt: Date; conversionType: string | null } | null;
  appointments?: { scheduledAt: Date; status: string }[];
}, opts?: { now?: Date; timeZone?: string }) {
  const now = opts?.now || new Date();
  const timeZone = opts?.timeZone || "UTC";
  const overdue = isOverdue(lead.nextFollowUpAt, now, lead.status.isTerminal);
  const dueToday = isDueToday(lead.nextFollowUpAt, now, lead.status.isTerminal, timeZone);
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
    form: lead.form ? { id: lead.form.id, name: lead.form.name } : null,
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
    canConvert: canConvertFrom(lead.status.key),
    canClose: canCloseFrom(lead.status.key),
    canReopen: canReopenFrom(lead.status.key),
    canAppointment: canScheduleAppointmentFrom(lead.status.key),
    allowedTransitions: allowedTransitions(lead.status.key),
  };
}

const listInclude = {
  status: true,
  category: true,
  source: true,
  website: true,
  form: true,
  assignedUser: { include: { role: true } },
  followUps: { select: { id: true } },
  conversion: true,
  appointments: { orderBy: { scheduledAt: "desc" as const }, take: 1 },
};

export async function nextPublicId(organizationId: string, tx: Prisma.TransactionClient | typeof prisma = prisma) {
  for (let i = 0; i < 50; i++) {
    const org = await tx.organization.update({
      where: { id: organizationId },
      data: { leadSeq: { increment: 1 } },
    });
    const publicId = `LD-${org.leadSeq}`;
    const exists = await tx.lead.findUnique({
      where: { organizationId_publicId: { organizationId, publicId } },
    });
    if (!exists) return publicId;
  }
  throw errors.server("Could not allocate a unique lead ID");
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
    website?: string;
    priority?: string;
    flag?: string;
    date?: string;
    cfId?: string;
    cfValue?: string;
    page?: number;
    pageSize?: number;
    sortCol?: string;
    sortDir?: string;
    cap?: number;
  },
) {
  const page = Math.max(1, query.page || 1);
  const cap = Math.min(5000, Math.max(50, query.cap || 50));
  const pageSize = Math.min(cap, Math.max(5, query.pageSize || 9));
  const where: Prisma.LeadWhereInput = { ...leadScopeWhere(user) };

  if (query.search?.trim()) {
    const q = query.search.trim();
    const digits = q.replace(/\D/g, "");
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
      {
        OR: [
          { name: containsCi(q) },
          { email: containsCi(q) },
          { publicId: { contains: q.toUpperCase() } },
          { customValues: { some: { value: containsCi(q) } } },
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
  if (query.website === "none") where.websiteId = null;
  else if (query.website) where.websiteId = query.website;
  if (query.priority) where.priority = query.priority;
  if (query.cfId && query.cfValue != null && query.cfValue !== "") {
    const field = await prisma.customField.findFirst({
      where: { id: query.cfId, organizationId: user.organizationId, active: true },
    });
    if (field) {
      const v = query.cfValue.trim();
      const containsTypes = ["text", "textarea", "email", "phone", "multiselect"];
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
        {
          customValues: {
            some: {
              customFieldId: field.id,
              value: containsTypes.includes(field.fieldType) ? containsCi(v) : v,
            },
          },
        },
      ];
    }
  }

  const now = new Date();
  const { start, end } = orgDayRange(user.timezone, now);
  if (query.flag === "overdue") {
    where.nextFollowUpAt = { lt: now };
    where.status = { isTerminal: false };
  } else if (query.flag === "today") {
    where.nextFollowUpAt = { gte: start, lt: end };
    where.status = { isTerminal: false };
  } else if (query.flag === "converted") {
    where.status = { key: "converted" };
  }
  if (query.date === "today") {
    where.createdAt = { gte: start, lt: end };
  } else if (query.date === "7d") {
    where.createdAt = { gte: new Date(now.getTime() - 7 * 86400000) };
  } else if (query.date === "30d") {
    where.createdAt = { gte: new Date(now.getTime() - 30 * 86400000) };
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
    data: rows.map((r) => serializeLead(r, { timeZone: user.timezone })),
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
    customValues?: { customFieldId: string; value: string }[];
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
    return { mode: "inquiry", lead: serializeLead(await reloadLead(existing.id), { timeZone: user.timezone }) };
  }

  if (input.mergeIntoId) {
    const existing = await getAccessibleLead(user, input.mergeIntoId);
    return { mode: "merge", lead: serializeLead(await reloadLead(existing.id), { timeZone: user.timezone }) };
  }

  const dups = await findDuplicates(user.organizationId, {
    email: input.email,
    phone: input.phone,
  });
  if (dups.length && !input.forceCreate) {
    throw errors.duplicate("Possible duplicate lead", {
      duplicates: dups.map((d) => serializeLead(d, { timeZone: user.timezone })),
    });
  }

  const newStatus = await getOrgStatus(user.organizationId, "new");

  let assignedUserId = input.assignedUserId || null;
  if (!assignedUserId) {
    assignedUserId = await resolveDefaultAssignee(user.organizationId, input.categoryId, input.sourceId);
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
    if (input.customValues?.length) {
      for (const cv of input.customValues) {
        if (!cv.value) continue;
        await tx.customFieldValue.upsert({
          where: { leadId_customFieldId: { leadId: lead.id, customFieldId: cv.customFieldId } },
          update: { value: cv.value },
          create: { leadId: lead.id, customFieldId: cv.customFieldId, value: cv.value },
        });
      }
    }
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

  return { mode: "created", lead: serializeLead(await reloadLead(created.id), { timeZone: user.timezone }) };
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
      customValues: { include: { customField: true } },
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
    ...serializeLead(lead, { timeZone: user.timezone }),
    message: lead.message,
    customValues: lead.customValues.map((v) => ({
      id: v.customFieldId,
      name: v.customField.name,
      key: v.customField.key,
      fieldType: v.customField.fieldType,
      value: v.value,
    })),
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
    appointments: lead.appointments.map((a) => ({
      id: a.id,
      scheduledAt: a.scheduledAt.toISOString(),
      status: a.status,
      notes: a.notes,
    })),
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
  if (lead.assignedUserId === assignedToId) return serializeLead(await reloadLead(leadId), { timeZone: user.timezone });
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
  return serializeLead(await reloadLead(leadId), { timeZone: user.timezone });
}

export async function convertLead(
  user: SessionUser,
  leadId: string,
  input: { value?: number; notes?: string; convertedAt?: string; conversionType?: string },
) {
  requirePermission(user, "leads.convert");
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
  return serializeLead(await reloadLead(leadId), { timeZone: user.timezone });
}

export async function closeLead(user: SessionUser, leadId: string, reason: string) {
  requirePermission(user, "leads.edit");
  if (!reason?.trim()) throw errors.validation("Close reason is required");
  const lead = await getAccessibleLead(user, leadId);
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: user.organizationId } });
  const fuCount = await prisma.followUp.count({ where: { leadId } });
  if (org.followUpClosePolicy === "manager" && fuCount >= org.maxFollowUps && !can(user, "leads.view_all")) {
    throw errors.forbidden("A manager must close this lead after the maximum follow-ups.");
  }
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
  return serializeLead(await reloadLead(leadId), { timeZone: user.timezone });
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
  return serializeLead(await reloadLead(leadId), { timeZone: user.timezone });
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
  return serializeLead(await reloadLead(leadId), { timeZone: user.timezone });
}

export async function bulkUpdate(
  user: SessionUser,
  ids: string[],
  action: "assign" | "status" | "close" | "tag" | "archive",
  payload: { assignedUserId?: string; statusKey?: string; reason?: string; tag?: string },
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
    } else if (action === "archive") {
      results.push(await archiveLead(user, id));
    } else if (action === "tag" && payload.tag) {
      results.push(await tagLead(user, id, payload.tag));
    }
  }
  return { updated: results.length };
}

export async function archiveMatchingLeads(
  user: SessionUser,
  query: {
    search?: string;
    status?: string;
    staff?: string;
    category?: string;
    source?: string;
    website?: string;
    priority?: string;
    flag?: string;
    date?: string;
    cfId?: string;
    cfValue?: string;
  },
) {
  if (!can(user, "leads.delete") && !can(user, "leads.edit")) throw errors.forbidden();
  const result = await listLeads(user, { ...query, page: 1, pageSize: 5000, cap: 5000 });
  const ids = result.data.map((l) => l.id);
  if (!ids.length) return { updated: 0 };
  const now = new Date();
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    await prisma.lead.updateMany({
      where: { id: { in: chunk }, organizationId: user.organizationId, archivedAt: null },
      data: { archivedAt: now, version: { increment: 1 } },
    });
  }
  await writeAudit({
    organizationId: user.organizationId,
    actor: user,
    action: "lead.archived",
    entityType: "lead",
    entityId: ids[0],
    target: `${ids.length} leads`,
    changeSummary: "Bulk clear",
  });
  return { updated: ids.length };
}

const PRIORITIES = ["Low", "Normal", "High", "Urgent"];

export async function updateLead(
  user: SessionUser,
  leadId: string,
  input: {
    name?: string;
    email?: string | null;
    phone?: string | null;
    message?: string | null;
    categoryId?: string | null;
    sourceId?: string | null;
    priority?: string;
    customValues?: { customFieldId: string; value: string }[];
    forceUpdate?: boolean;
  },
) {
  requirePermission(user, "leads.edit");
  const lead = await getAccessibleLead(user, leadId);
  const name = input.name != null ? input.name.trim() : lead.name;
  if (!name) throw errors.validation("Name is required");
  if (input.email != null && input.email !== "" && !normalizeEmail(input.email)) {
    throw errors.validation("Invalid email");
  }
  if (input.phone != null && input.phone !== "" && !normalizePhone(input.phone)) {
    throw errors.validation("Invalid phone");
  }
  if (input.priority && !PRIORITIES.includes(input.priority)) {
    throw errors.validation("Invalid priority");
  }
  if (input.categoryId) {
    const cat = await prisma.leadCategory.findFirst({
      where: { id: input.categoryId, organizationId: user.organizationId },
    });
    if (!cat) throw errors.validation("Invalid category");
  }
  if (input.sourceId) {
    const src = await prisma.leadSource.findFirst({
      where: { id: input.sourceId, organizationId: user.organizationId },
    });
    if (!src) throw errors.validation("Invalid source");
  }
  const nextEmail = input.email !== undefined ? input.email : lead.email;
  const nextPhone = input.phone !== undefined ? input.phone : lead.phone;
  if (
    (nextEmail !== lead.email || nextPhone !== lead.phone) &&
    !input.forceUpdate
  ) {
    const dups = await findDuplicates(user.organizationId, {
      email: nextEmail,
      phone: nextPhone,
      excludeId: lead.id,
    });
    if (dups.length) {
      throw errors.duplicate("Possible duplicate lead", { duplicates: dups.map((d) => serializeLead(d, { timeZone: user.timezone })) });
    }
  }

  const changes: string[] = [];
  if (name !== lead.name) changes.push(`Name: ${lead.name} → ${name}`);
  if (input.email !== undefined && (input.email || null) !== lead.email) changes.push("Email updated");
  if (input.phone !== undefined && (input.phone || null) !== lead.phone) changes.push("Phone updated");
  if (input.categoryId !== undefined && input.categoryId !== lead.categoryId) changes.push("Category updated");
  if (input.sourceId !== undefined && input.sourceId !== lead.sourceId) changes.push("Source updated");
  if (input.priority && input.priority !== lead.priority) changes.push(`Priority: ${lead.priority} → ${input.priority}`);

  await prisma.$transaction(async (tx) => {
    await tx.lead.update({
      where: { id: lead.id },
      data: {
        name,
        email: input.email !== undefined ? input.email?.trim() || null : undefined,
        emailNormalized: input.email !== undefined ? normalizeEmail(input.email) : undefined,
        phone: input.phone !== undefined ? input.phone?.trim() || null : undefined,
        phoneNormalized: input.phone !== undefined ? normalizePhone(input.phone) : undefined,
        message: input.message !== undefined ? input.message : undefined,
        categoryId: input.categoryId !== undefined ? input.categoryId : undefined,
        sourceId: input.sourceId !== undefined ? input.sourceId : undefined,
        priority: input.priority || undefined,
        version: { increment: 1 },
      },
    });
    if (input.customValues) {
      for (const cv of input.customValues) {
        await tx.customFieldValue.upsert({
          where: { leadId_customFieldId: { leadId: lead.id, customFieldId: cv.customFieldId } },
          update: { value: cv.value },
          create: { leadId: lead.id, customFieldId: cv.customFieldId, value: cv.value },
        });
      }
    }
    await writeActivity({
      tx,
      organizationId: user.organizationId,
      leadId: lead.id,
      actor: user,
      type: "status",
      title: "Lead details updated",
      description: changes.join(" · ") || "Fields saved",
    });
    await writeAudit({
      tx,
      organizationId: user.organizationId,
      actor: user,
      action: "lead.updated",
      entityType: "lead",
      entityId: lead.id,
      target: name,
      changeSummary: changes.join(" · ") || null,
    });
  });
  return serializeLead(await reloadLead(lead.id), { timeZone: user.timezone });
}

export async function archiveLead(user: SessionUser, leadId: string) {
  if (!can(user, "leads.delete") && !can(user, "leads.edit")) throw errors.forbidden();
  const lead = await getAccessibleLead(user, leadId);
  await prisma.$transaction(async (tx) => {
    await tx.lead.update({
      where: { id: lead.id },
      data: { archivedAt: new Date(), version: { increment: 1 } },
    });
    await writeAudit({
      tx,
      organizationId: user.organizationId,
      actor: user,
      action: "lead.archived",
      entityType: "lead",
      entityId: lead.id,
      target: lead.name,
    });
  });
  return { ok: true, id: lead.id };
}

export async function tagLead(user: SessionUser, leadId: string, tagName: string) {
  requirePermission(user, "leads.edit");
  const lead = await getAccessibleLead(user, leadId);
  const tag = await prisma.tag.upsert({
    where: { organizationId_name: { organizationId: user.organizationId, name: tagName.trim() } },
    update: {},
    create: { organizationId: user.organizationId, name: tagName.trim() },
  });
  await prisma.leadTag.upsert({
    where: { leadId_tagId: { leadId: lead.id, tagId: tag.id } },
    update: {},
    create: { leadId: lead.id, tagId: tag.id },
  });
  return serializeLead(await reloadLead(lead.id), { timeZone: user.timezone });
}

export async function mergeLeads(user: SessionUser, targetId: string, sourceId?: string) {
  requirePermission(user, "leads.edit");
  if (!sourceId) throw errors.validation("Source lead is required to merge");
  if (targetId === sourceId) throw errors.validation("Cannot merge a lead into itself");
  const target = await getAccessibleLead(user, targetId);
  const source = await getAccessibleLead(user, sourceId);

  await prisma.$transaction(async (tx) => {
    await tx.followUp.updateMany({ where: { leadId: source.id }, data: { leadId: target.id } });
    await tx.leadAssignment.updateMany({ where: { leadId: source.id }, data: { leadId: target.id } });
    await tx.appointment.updateMany({ where: { leadId: source.id }, data: { leadId: target.id } });
    await tx.activity.updateMany({ where: { leadId: source.id }, data: { leadId: target.id } });
    await tx.leadInquiry.updateMany({ where: { leadId: source.id }, data: { leadId: target.id } });
    await tx.notification.updateMany({ where: { leadId: source.id }, data: { leadId: target.id } });
    const sourceTags = await tx.leadTag.findMany({ where: { leadId: source.id } });
    for (const t of sourceTags) {
      await tx.leadTag.upsert({
        where: { leadId_tagId: { leadId: target.id, tagId: t.tagId } },
        update: {},
        create: { leadId: target.id, tagId: t.tagId },
      });
    }
    await tx.leadTag.deleteMany({ where: { leadId: source.id } });
    const sourceVals = await tx.customFieldValue.findMany({ where: { leadId: source.id } });
    for (const v of sourceVals) {
      const exists = await tx.customFieldValue.findUnique({
        where: { leadId_customFieldId: { leadId: target.id, customFieldId: v.customFieldId } },
      });
      if (!exists) {
        await tx.customFieldValue.update({ where: { id: v.id }, data: { leadId: target.id } });
      }
    }
    const sourceConv = await tx.conversion.findUnique({ where: { leadId: source.id } });
    const targetConv = await tx.conversion.findUnique({ where: { leadId: target.id } });
    if (sourceConv && !targetConv) {
      await tx.conversion.update({ where: { id: sourceConv.id }, data: { leadId: target.id } });
    }
    await tx.lead.update({
      where: { id: target.id },
      data: {
        email: target.email || source.email,
        emailNormalized: target.emailNormalized || source.emailNormalized,
        phone: target.phone || source.phone,
        phoneNormalized: target.phoneNormalized || source.phoneNormalized,
        message: target.message || source.message,
        version: { increment: 1 },
      },
    });
    await tx.lead.update({
      where: { id: source.id },
      data: { archivedAt: new Date(), version: { increment: 1 } },
    });
    await writeActivity({
      tx,
      organizationId: user.organizationId,
      leadId: target.id,
      actor: user,
      type: "created",
      title: "Leads merged",
      description: `${source.name} (${source.publicId}) merged into ${target.name}`,
    });
    await writeAudit({
      tx,
      organizationId: user.organizationId,
      actor: user,
      action: "lead.merged",
      entityType: "lead",
      entityId: target.id,
      target: target.name,
      changeSummary: `${source.publicId} → ${target.publicId}`,
    });
  });
  return { mode: "merge" as const, lead: serializeLead(await reloadLead(target.id), { timeZone: user.timezone }) };
}

export { isTerminalKey };
