import { prisma } from "../db";
import type { SessionUser } from "../auth";
import { hashPassword, requirePermission, can } from "../auth";
import { errors } from "../errors";
import { displayRole, PERMISSIONS, type PermissionKey } from "../permissions";
import { parseMatchRule } from "./assignment";
import { isDemoMode, isProduction } from "../config";
import { writeAudit } from "./activity";
import { sendStaffInviteMail, mailConfigured } from "../mail";
import { ensurePermissions } from "../ensure-permissions";
import crypto from "crypto";

export async function bootstrap(user: SessionUser) {
  await ensurePermissions();
  const [categories, sources, statuses, staff, methods, results, closeReasons, websites, org, customFields, savedFilters] =
    await Promise.all([
      prisma.leadCategory.findMany({
        where: { organizationId: user.organizationId },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.leadSource.findMany({
        where: { organizationId: user.organizationId },
        orderBy: { name: "asc" },
      }),
      prisma.leadStatus.findMany({
        where: { organizationId: user.organizationId },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.user.findMany({
        where: { organizationId: user.organizationId },
        include: { role: true, _count: { select: { assignedLeads: true } } },
        orderBy: { createdAt: "asc" },
      }),
      prisma.contactMethod.findMany({
        where: { organizationId: user.organizationId },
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
      prisma.customField.findMany({
        where: { organizationId: user.organizationId, active: true },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.savedFilter.findMany({
        where: {
          organizationId: user.organizationId,
          OR: [{ userId: user.id }, { userId: null }],
        },
        orderBy: { createdAt: "asc" },
      }),
    ]);

  const [catCounts, sourceCounts, assignmentRules, testLead] = await Promise.all([
    prisma.lead.groupBy({
      by: ["categoryId"],
      where: { organizationId: user.organizationId, archivedAt: null },
      _count: true,
    }),
    prisma.lead.groupBy({
      by: ["sourceId"],
      where: { organizationId: user.organizationId, archivedAt: null },
      _count: true,
    }),
    prisma.assignmentRule.findMany({
      where: { organizationId: user.organizationId, active: true },
    }),
    prisma.lead.findFirst({
      where: { organizationId: user.organizationId, message: { contains: "Cadence test lead" } },
      select: { id: true },
    }),
  ]);
  const countMap = new Map(catCounts.map((c) => [c.categoryId, c._count]));
  const sourceCountMap = new Map(sourceCounts.map((c) => [c.sourceId, c._count]));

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
      demoMode: isDemoMode(),
    },
    org: {
      id: org.id,
      name: org.name,
      businessType: org.businessType,
      timezone: org.timezone,
      currency: org.currency,
      maxFollowUps: org.maxFollowUps,
      followUpClosePolicy: org.followUpClosePolicy,
      setupCompletedAt: org.setupCompletedAt?.toISOString() || null,
    },
    categories: categories.map((c) => ({
      ...c,
      count: countMap.get(c.id) || 0,
    })),
    sources: sources.map((s) => ({
      ...s,
      count: sourceCountMap.get(s.id) || 0,
    })),
    assignmentRules: assignmentRules.map(parseMatchRule).filter((r): r is NonNullable<typeof r> => Boolean(r)),
    testLeadDone: Boolean(testLead),
    statuses,
    staff: staff.map((s) => ({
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
    websites: websites.map((w) => {
      let sourceId: string | null = null;
      try {
        const cfg = JSON.parse(w.forms[0]?.configuration || "{}") as { sourceId?: string };
        sourceId = cfg.sourceId || null;
      } catch {
        sourceId = null;
      }
      return {
        id: w.id,
        name: w.name,
        domain: w.domain,
        status: w.status,
        sourceId,
        forms: w.forms.map((f) => ({ id: f.id, name: f.name, status: f.status })),
      };
    }),
    customFields: customFields.map((f) => ({
      id: f.id,
      name: f.name,
      key: f.key,
      fieldType: f.fieldType,
      options: JSON.parse(f.options || "[]"),
      required: f.required,
    })),
    savedFilters: savedFilters.map((f) => ({
      id: f.id,
      name: f.name,
      flag: f.flag,
      query: JSON.parse(f.query || "{}"),
    })),
    demoMode: isDemoMode(),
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

export async function toggleSource(user: SessionUser, id: string, active: boolean) {
  requirePermission(user, "settings.manage");
  const row = await prisma.leadSource.findFirst({
    where: { id, organizationId: user.organizationId },
  });
  if (!row) throw errors.notFound("Source not found");
  return prisma.leadSource.update({
    where: { id },
    data: { active, archivedAt: active ? null : new Date() },
  });
}

export async function removeConfigItem(user: SessionUser, kind: "category" | "source", id: string) {
  requirePermission(user, "settings.manage");
  if (kind === "category") {
    const cat = await prisma.leadCategory.findFirst({ where: { id, organizationId: user.organizationId } });
    if (!cat) throw errors.notFound("Category not found");
    const used = await prisma.lead.count({ where: { organizationId: user.organizationId, categoryId: id } });
    if (used) {
      await prisma.leadCategory.update({ where: { id }, data: { active: false, archivedAt: new Date() } });
      return { ok: true, deactivated: true, used };
    }
    await prisma.leadCategory.delete({ where: { id } });
    await writeAudit({ organizationId: user.organizationId, actor: user, action: "category.deleted", entityType: "category", entityId: id, target: cat.name });
    return { ok: true, deleted: true };
  }
  const src = await prisma.leadSource.findFirst({ where: { id, organizationId: user.organizationId } });
  if (!src) throw errors.notFound("Source not found");
  const used = await prisma.lead.count({ where: { organizationId: user.organizationId, sourceId: id } });
  if (used) {
    await prisma.leadSource.update({ where: { id }, data: { active: false, archivedAt: new Date() } });
    return { ok: true, deactivated: true, used };
  }
  await prisma.leadSource.delete({ where: { id } });
  await writeAudit({ organizationId: user.organizationId, actor: user, action: "source.deleted", entityType: "source", entityId: id, target: src.name });
  return { ok: true, deleted: true };
}

export async function updateOrg(
  user: SessionUser,
  data: { name?: string; businessType?: string; timezone?: string; currency?: string; maxFollowUps?: number; followUpClosePolicy?: string },
) {
  requirePermission(user, "settings.manage");
  const org = await prisma.organization.update({
    where: { id: user.organizationId },
    data: {
      name: data.name,
      businessType: data.businessType,
      timezone: data.timezone,
      currency: data.currency,
      maxFollowUps: data.maxFollowUps,
      followUpClosePolicy: data.followUpClosePolicy,
    },
  });
  await writeAudit({
    organizationId: user.organizationId,
    actor: user,
    action: "org.updated",
    entityType: "organization",
    entityId: org.id,
    target: org.name,
    changeSummary: [data.timezone, data.maxFollowUps && `maxFollowUps=${data.maxFollowUps}`, data.followUpClosePolicy]
      .filter(Boolean)
      .join(" · ") || null,
  });
  return org;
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
  await writeAudit({
    organizationId: user.organizationId,
    actor: user,
    action: "staff.deactivated",
    entityType: "user",
    entityId: staffId,
    target: staff.name,
    changeSummary: `Reassigned open leads → ${targetId || "unassigned"}`,
  });
  return { ok: true };
}

export async function activateStaff(user: SessionUser, staffId: string) {
  requirePermission(user, "staff.manage");
  const staff = await prisma.user.findFirst({
    where: { id: staffId, organizationId: user.organizationId },
  });
  if (!staff) throw errors.notFound("Staff not found");
  await prisma.user.update({ where: { id: staffId }, data: { status: "active" } });
  await writeAudit({
    organizationId: user.organizationId,
    actor: user,
    action: "staff.activated",
    entityType: "user",
    entityId: staffId,
    target: staff.name,
  });
  return { ok: true };
}

export async function resendStaffInvite(user: SessionUser, staffId: string) {
  requirePermission(user, "staff.manage");
  if (isProduction() && !mailConfigured()) {
    throw errors.server("Email delivery is not configured");
  }
  const staff = await prisma.user.findFirst({
    where: { id: staffId, organizationId: user.organizationId },
  });
  if (!staff) throw errors.notFound("Staff not found");
  if (staff.status === "active" && staff.emailVerifiedAt) {
    throw errors.validation("This person already has an active account");
  }
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  await prisma.passwordResetToken.create({
    data: {
      userId: staff.id,
      tokenHash,
      expiresAt: new Date(Date.now() + 72 * 3600 * 1000),
    },
  });
  const mail = await sendStaffInviteMail(staff.email, token, user.orgName);
  if (isProduction() && !mail.sent) throw errors.server("Could not send invitation email");
  await writeAudit({
    organizationId: user.organizationId,
    actor: user,
    action: "staff.invite_resent",
    entityType: "user",
    entityId: staff.id,
    target: staff.name,
  });
  return { ok: true, mailSent: mail.sent, previewUrl: mail.previewUrl };
}

export async function changeStaffRole(user: SessionUser, staffId: string, roleKey: string) {
  requirePermission(user, "staff.manage");
  if (roleKey === "owner") throw errors.forbidden("Cannot assign Owner this way");
  const staff = await prisma.user.findFirst({
    where: { id: staffId, organizationId: user.organizationId },
    include: { role: true },
  });
  if (!staff) throw errors.notFound("Staff not found");
  if (staff.role.key === "owner") throw errors.forbidden("Cannot change the Owner role");
  const role = await prisma.role.findFirst({
    where: { organizationId: user.organizationId, key: roleKey },
  });
  if (!role) throw errors.validation("Invalid role");
  await prisma.user.update({ where: { id: staffId }, data: { roleId: role.id } });
  await writeAudit({
    organizationId: user.organizationId,
    actor: user,
    action: "staff.role_changed",
    entityType: "user",
    entityId: staffId,
    target: staff.name,
    changeSummary: `${staff.role.key} → ${roleKey}`,
  });
  return { ok: true };
}

const COLORS = ["#0d9488", "#d97706", "#db2777", "#6366f1", "#0284c7", "#7c3aed"];

export async function inviteStaff(
  user: SessionUser,
  input: { name: string; email: string; roleId?: string; roleKey?: string },
) {
  requirePermission(user, "staff.manage");
  if (isProduction() && !mailConfigured()) {
    throw errors.server("Email delivery is not configured");
  }
  const email = input.email.trim().toLowerCase();
  if (!email.includes("@")) throw errors.validation("Valid email is required");
  const name = input.name.trim();
  if (!name) throw errors.validation("Name is required");
  const existing = await prisma.user.findFirst({
    where: { organizationId: user.organizationId, email },
  });
  if (existing) throw errors.conflict("A staff member with that email already exists");
  const role = await prisma.role.findFirst({
    where: {
      organizationId: user.organizationId,
      ...(input.roleId ? { id: input.roleId } : { key: input.roleKey || "staff" }),
    },
  });
  if (!role) throw errors.validation("Invalid role");
  if (role.key === "owner") throw errors.forbidden("Cannot invite another Owner");

  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const passwordHash = await hashPassword(crypto.randomBytes(24).toString("hex"));
  const created = await prisma.user.create({
    data: {
      organizationId: user.organizationId,
      name,
      email,
      passwordHash,
      roleId: role.id,
      status: "invited",
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
    },
  });
  await prisma.staffInvite.create({
    data: {
      organizationId: user.organizationId,
      email,
      roleId: role.id,
      invitedById: user.id,
      tokenHash,
      expiresAt: new Date(Date.now() + 72 * 3600 * 1000),
    },
  });
  await prisma.passwordResetToken.create({
    data: {
      userId: created.id,
      tokenHash,
      expiresAt: new Date(Date.now() + 72 * 3600 * 1000),
    },
  });
  await writeAudit({
    organizationId: user.organizationId,
    actor: user,
    action: "staff.invited",
    entityType: "user",
    entityId: created.id,
    target: name,
    changeSummary: email,
  });
  const mail = await sendStaffInviteMail(email, token, user.orgName);
  if (isProduction() && !mail.sent) throw errors.server("Could not send invitation email");
  return {
    id: created.id,
    email,
    name,
    status: created.status,
    mailSent: mail.sent,
    previewUrl: mail.previewUrl,
    reason: mail.reason,
  };
}

export async function upsertConfigItem(
  user: SessionUser,
  input: {
    kind: "category" | "source" | "status" | "method" | "custom_field";
    id?: string;
    name: string;
    color?: string;
    icon?: string;
    websiteName?: string;
    defaultAssigneeId?: string | null;
    type?: string;
    description?: string;
    key?: string;
    active?: boolean;
    isTerminal?: boolean;
    fieldType?: string;
    options?: string[];
    required?: boolean;
  },
) {
  requirePermission(user, "settings.manage");
  const orgId = user.organizationId;
  const name = input.name.trim();
  if (!name) throw errors.validation("Name is required");

  if (input.kind === "category") {
    if (input.id) {
      const row = await prisma.leadCategory.update({
        where: { id: input.id },
        data: {
          name,
          color: input.color,
          icon: input.icon,
          websiteName: input.websiteName,
          defaultAssigneeId: input.defaultAssigneeId === undefined ? undefined : input.defaultAssigneeId || null,
          active: input.active,
          archivedAt: input.active === false ? new Date() : input.active === true ? null : undefined,
        },
      });
      await writeAudit({ organizationId: orgId, actor: user, action: "category.updated", entityType: "category", entityId: row.id, target: row.name });
      return row;
    }
    const max = await prisma.leadCategory.aggregate({ where: { organizationId: orgId }, _max: { sortOrder: true } });
    const row = await prisma.leadCategory.create({
      data: {
        organizationId: orgId,
        name,
        color: input.color || "#6366f1",
        icon: input.icon || "ph-tag",
        websiteName: input.websiteName,
        defaultAssigneeId: input.defaultAssigneeId || null,
        sortOrder: (max._max.sortOrder || 0) + 1,
      },
    });
    await writeAudit({ organizationId: orgId, actor: user, action: "category.created", entityType: "category", entityId: row.id, target: row.name });
    return row;
  }

  if (input.kind === "source") {
    if (input.id) {
      const row = await prisma.leadSource.update({
        where: { id: input.id },
        data: {
          name,
          type: input.type,
          description: input.description,
          active: input.active,
          archivedAt: input.active === false ? new Date() : input.active === true ? null : undefined,
        },
      });
      await writeAudit({ organizationId: orgId, actor: user, action: "source.updated", entityType: "source", entityId: row.id, target: row.name });
      return row;
    }
    const row = await prisma.leadSource.create({
      data: {
        organizationId: orgId,
        name,
        type: input.type || "other",
        description: input.description || "",
      },
    });
    await writeAudit({ organizationId: orgId, actor: user, action: "source.created", entityType: "source", entityId: row.id, target: row.name });
    return row;
  }

  if (input.kind === "status") {
    const key = (input.key || name.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 24)) || "status";
    if (input.id) {
      const row = await prisma.leadStatus.update({
        where: { id: input.id },
        data: {
          name,
          color: input.color,
          icon: input.icon,
          active: input.active,
          isTerminal: input.isTerminal,
          archivedAt: input.active === false ? new Date() : input.active === true ? null : undefined,
        },
      });
      await writeAudit({ organizationId: orgId, actor: user, action: "status.updated", entityType: "status", entityId: row.id, target: row.name });
      return row;
    }
    const max = await prisma.leadStatus.aggregate({ where: { organizationId: orgId }, _max: { sortOrder: true } });
    const row = await prisma.leadStatus.create({
      data: {
        organizationId: orgId,
        key,
        name,
        color: input.color || "#64748b",
        icon: input.icon || "ph-circle",
        isTerminal: Boolean(input.isTerminal),
        sortOrder: (max._max.sortOrder || 0) + 1,
      },
    });
    await writeAudit({ organizationId: orgId, actor: user, action: "status.created", entityType: "status", entityId: row.id, target: row.name });
    return row;
  }

  if (input.kind === "method") {
    if (input.id) {
      const row = await prisma.contactMethod.update({
        where: { id: input.id },
        data: { name, icon: input.icon, active: input.active },
      });
      await writeAudit({ organizationId: orgId, actor: user, action: "method.updated", entityType: "method", entityId: row.id, target: row.name });
      return row;
    }
    const max = await prisma.contactMethod.aggregate({ where: { organizationId: orgId }, _max: { sortOrder: true } });
    const row = await prisma.contactMethod.create({
      data: {
        organizationId: orgId,
        name,
        icon: input.icon || "ph-phone",
        sortOrder: (max._max.sortOrder || 0) + 1,
      },
    });
    await writeAudit({ organizationId: orgId, actor: user, action: "method.created", entityType: "method", entityId: row.id, target: row.name });
    return row;
  }

  const fieldKey = (input.key || name.toLowerCase().replace(/[^a-z0-9]+/g, "_")).slice(0, 40);
  const fieldType = input.fieldType || "text";
  if (input.id) {
    const row = await prisma.customField.update({
      where: { id: input.id },
      data: {
        name,
        fieldType,
        options: JSON.stringify(input.options || []),
        required: input.required,
        active: input.active,
      },
    });
    await writeAudit({ organizationId: orgId, actor: user, action: "custom_field.updated", entityType: "custom_field", entityId: row.id, target: row.name });
    return row;
  }
  const max = await prisma.customField.aggregate({ where: { organizationId: orgId }, _max: { sortOrder: true } });
  try {
    const row = await prisma.customField.create({
      data: {
        organizationId: orgId,
        name,
        key: fieldKey,
        fieldType,
        options: JSON.stringify(input.options || []),
        required: Boolean(input.required),
        sortOrder: (max._max.sortOrder || 0) + 1,
      },
    });
    await writeAudit({ organizationId: orgId, actor: user, action: "custom_field.created", entityType: "custom_field", entityId: row.id, target: row.name });
    return row;
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "P2002") throw errors.conflict("A custom field with that name already exists");
    throw e;
  }
}

export async function archiveConfigItem(
  user: SessionUser,
  kind: "category" | "source" | "status" | "method" | "custom_field",
  id: string,
) {
  requirePermission(user, "settings.manage");
  if (kind === "category") return toggleCategory(user, id, false);
  if (kind === "source") {
    const row = await prisma.leadSource.findFirst({ where: { id, organizationId: user.organizationId } });
    if (!row) throw errors.notFound("Source not found");
    return prisma.leadSource.update({
      where: { id },
      data: { active: false, archivedAt: new Date() },
    });
  }
  if (kind === "status") {
    const row = await prisma.leadStatus.findFirst({ where: { id, organizationId: user.organizationId } });
    if (!row) throw errors.notFound("Status not found");
    return prisma.leadStatus.update({ where: { id }, data: { active: false, archivedAt: new Date() } });
  }
  if (kind === "method") {
    const row = await prisma.contactMethod.findFirst({ where: { id, organizationId: user.organizationId } });
    if (!row) throw errors.notFound("Method not found");
    return prisma.contactMethod.update({ where: { id }, data: { active: false } });
  }
  const row = await prisma.customField.findFirst({ where: { id, organizationId: user.organizationId } });
  if (!row) throw errors.notFound("Field not found");
  return prisma.customField.update({ where: { id }, data: { active: false } });
}

export async function saveFilter(
  user: SessionUser,
  input: { name: string; flag?: string; query: Record<string, string> },
) {
  const name = input.name.trim();
  if (!name) throw errors.validation("Filter name is required");
  const existing = await prisma.savedFilter.findFirst({
    where: {
      organizationId: user.organizationId,
      name,
      OR: [{ userId: user.id }, { userId: null }],
    },
  });
  const payload = {
    flag: input.flag || input.query.flag || "",
    query: JSON.stringify(input.query),
  };
  const row = existing
    ? await prisma.savedFilter.update({ where: { id: existing.id }, data: payload })
    : await prisma.savedFilter.create({
        data: {
          organizationId: user.organizationId,
          userId: null,
          name,
          ...payload,
        },
      });
  return { id: row.id, name: row.name, flag: row.flag, query: input.query, updated: Boolean(existing) };
}

export async function deleteFilter(user: SessionUser, id: string) {
  const row = await prisma.savedFilter.findFirst({
    where: {
      id,
      organizationId: user.organizationId,
      OR: [{ userId: user.id }, { userId: null }],
    },
  });
  if (!row) throw errors.notFound("Filter not found");
  await prisma.savedFilter.delete({ where: { id } });
  return { ok: true };
}

export async function rolesMatrix(user: SessionUser) {
  if (!can(user, "settings.roles") && !can(user, "staff.manage")) {
    requirePermission(user, "settings.roles");
  }
  const roles = await prisma.role.findMany({
    where: { organizationId: user.organizationId },
    include: { permissions: { include: { permission: true } } },
  });
  const keys = ["owner", "admin", "staff", "viewer"];
  const ordered = keys.map((k) => roles.find((r) => r.key === k)).filter(Boolean) as typeof roles;
  const groups = [...new Set(PERMISSIONS.map((p) => p.groupName))];
  const matrix = groups.map((group) => ({
    group,
    perms: PERMISSIONS.filter((p) => p.groupName === group).map((p) => ({
      key: p.key,
      cells: ordered.map((r) => r.permissions.some((rp) => rp.permission.key === p.key)),
    })),
  }));
  return {
    roles: ordered.map((r) => ({ id: r.id, name: r.name, key: r.key })),
    matrix,
  };
}

export async function setRolePermission(
  user: SessionUser,
  roleId: string,
  permissionKey: PermissionKey,
  enabled: boolean,
) {
  requirePermission(user, "settings.roles");
  const role = await prisma.role.findFirst({
    where: { id: roleId, organizationId: user.organizationId },
  });
  if (!role) throw errors.notFound("Role not found");
  if (role.key === "owner" && !enabled) {
    throw errors.forbidden("Owner permissions cannot be removed");
  }
  const perm = await prisma.permission.findUnique({ where: { key: permissionKey } });
  if (!perm) throw errors.validation("Unknown permission");
  if (enabled) {
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: role.id, permissionId: perm.id } },
      update: {},
      create: { roleId: role.id, permissionId: perm.id },
    });
  } else {
    await prisma.rolePermission.deleteMany({
      where: { roleId: role.id, permissionId: perm.id },
    });
  }
  await writeAudit({
    organizationId: user.organizationId,
    actor: user,
    action: "role.permission_updated",
    entityType: "role",
    entityId: role.id,
    target: role.name,
    changeSummary: `${permissionKey} → ${enabled ? "granted" : "revoked"}`,
  });
  return rolesMatrix(user);
}

export async function reorderCategories(user: SessionUser, ids: string[]) {
  requirePermission(user, "settings.manage");
  const existing = await prisma.leadCategory.findMany({
    where: { organizationId: user.organizationId, id: { in: ids } },
    select: { id: true },
  });
  if (existing.length !== ids.length) throw errors.validation("Invalid category list");
  await prisma.$transaction(
    ids.map((id, i) => prisma.leadCategory.update({ where: { id }, data: { sortOrder: i } })),
  );
  await writeAudit({
    organizationId: user.organizationId,
    actor: user,
    action: "category.reordered",
    entityType: "category",
    entityId: user.organizationId,
    target: "categories",
  });
  return { ok: true };
}
