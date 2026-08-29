import { prisma } from "../db";
import type { SessionUser } from "../auth";
import { requirePermission } from "../auth";
import { writeAudit } from "./activity";
import { createLead } from "./leads";
import { encodeMatchRule, parseMatchRule } from "./assignment";
import { errors } from "../errors";
import { createWebsite, parseFormConfig } from "./websites";
import { appUrl } from "../config";

export type SetupStep = {
  id: string;
  title: string;
  explanation: string;
  done: boolean;
  tab: string;
};

export async function setupProgress(user: SessionUser) {
  requirePermission(user, "settings.manage");
  const orgId = user.organizationId;
  const [org, categories, sources, assignedCats, websites, staff, matchRows, testLead] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: orgId } }),
    prisma.leadCategory.count({ where: { organizationId: orgId, archivedAt: null, active: true } }),
    prisma.leadSource.count({ where: { organizationId: orgId, archivedAt: null, active: true } }),
    prisma.leadCategory.count({ where: { organizationId: orgId, archivedAt: null, defaultAssigneeId: { not: null } } }),
    prisma.website.count({ where: { organizationId: orgId } }),
    prisma.user.count({ where: { organizationId: orgId, status: { in: ["active", "invited"] } } }),
    prisma.assignmentRule.findMany({ where: { organizationId: orgId, active: true } }),
    prisma.lead.findFirst({
      where: { organizationId: orgId, message: { contains: "Cadence test lead" } },
      select: { id: true },
    }),
  ]);
  const matchCount = matchRows.map(parseMatchRule).filter(Boolean).length;

  const steps: SetupStep[] = [
    {
      id: "business",
      title: "Business profile",
      explanation: "Name your workspace and set timezone.",
      done: Boolean(org.name.trim()),
      tab: "business",
    },
    {
      id: "team",
      title: "Invite your team",
      explanation: "Add the staff who will handle leads.",
      done: staff > 0,
      tab: "team",
    },
    {
      id: "categories",
      title: "Lead categories",
      explanation: "The services or inquiry types you offer.",
      done: categories > 0,
      tab: "categories",
    },
    {
      id: "sources",
      title: "Lead sources",
      explanation: "Where your leads come from.",
      done: sources > 0,
      tab: "sources",
    },
    {
      id: "rules",
      title: "Assignment rules",
      explanation: "Route each category to the right person.",
      done: matchCount > 0 || assignedCats > 0,
      tab: "rules",
    },
    {
      id: "capture",
      title: "Connect lead capture",
      explanation: "Point a website form at a lead source.",
      done: websites > 0,
      tab: "capture",
    },
    {
      id: "test",
      title: "Send a test lead",
      explanation: "Confirm routing works end to end.",
      done: Boolean(testLead),
      tab: "rules",
    },
  ];

  const doneCount = steps.filter((s) => s.done).length;
  return {
    org: { name: org.name, timezone: org.timezone, setupCompletedAt: org.setupCompletedAt },
    steps,
    percent: Math.round((doneCount / steps.length) * 100),
    progressLabel: `${doneCount} of ${steps.length} steps complete`,
    complete: Boolean(org.setupCompletedAt),
  };
}

export async function completeSetup(user: SessionUser) {
  requirePermission(user, "settings.manage");
  await prisma.organization.update({
    where: { id: user.organizationId },
    data: { setupCompletedAt: new Date() },
  });
  await writeAudit({
    organizationId: user.organizationId,
    actor: user,
    action: "setup.completed",
    entityType: "organization",
    entityId: user.organizationId,
    target: user.orgName,
  });
  return { ok: true, progress: await setupProgress(user) };
}

export async function sendTestLead(user: SessionUser) {
  requirePermission(user, "leads.create");
  const website = await prisma.website.findFirst({
    where: { organizationId: user.organizationId },
    orderBy: { createdAt: "asc" },
  });
  const category = await prisma.leadCategory.findFirst({
    where: { organizationId: user.organizationId, active: true, archivedAt: null },
    orderBy: { sortOrder: "asc" },
  });
  const source = await prisma.leadSource.findFirst({
    where: {
      organizationId: user.organizationId,
      archivedAt: null,
      name: { in: ["Website Form", "API", "Webhook"] },
    },
  });
  const result = await createLead(user, {
    name: "Test Lead",
    email: user.email,
    phone: "5550100000",
    message: "Cadence test lead — sent from Setup Center",
    categoryId: category?.id,
    sourceId: source?.id,
    websiteId: website?.id,
    forceCreate: true,
  });
  await writeAudit({
    organizationId: user.organizationId,
    actor: user,
    action: "lead.test_created",
    entityType: "lead",
    entityId: (result as { lead?: { id: string } }).lead?.id,
    target: "Test Lead",
  });
  return result;
}

export async function addAssignmentRule(
  user: SessionUser,
  input: { categoryId: string; sourceId?: string | null; staffId: string },
) {
  requirePermission(user, "settings.manage");
  const orgId = user.organizationId;
  const cat = await prisma.leadCategory.findFirst({
    where: { id: input.categoryId, organizationId: orgId },
  });
  if (!cat) throw errors.notFound("Category not found");
  const staff = await prisma.user.findFirst({
    where: { id: input.staffId, organizationId: orgId, status: "active" },
  });
  if (!staff) throw errors.notFound("Staff not found");
  if (input.sourceId) {
    const src = await prisma.leadSource.findFirst({
      where: { id: input.sourceId, organizationId: orgId },
    });
    if (!src) throw errors.notFound("Source not found");
  }
  const row = await prisma.assignmentRule.create({
    data: {
      organizationId: orgId,
      strategy: "match",
      name: encodeMatchRule({
        categoryId: input.categoryId,
        sourceId: input.sourceId || null,
        staffId: input.staffId,
      }),
      active: true,
    },
  });
  if (!input.sourceId) {
    await prisma.leadCategory.update({
      where: { id: cat.id },
      data: { defaultAssigneeId: input.staffId },
    });
  }
  await writeAudit({
    organizationId: orgId,
    actor: user,
    action: "assignment_rule.created",
    entityType: "assignment_rule",
    entityId: row.id,
    target: cat.name,
  });
  return { ok: true, rule: parseMatchRule({ ...row, active: true }) };
}

export async function deleteAssignmentRule(user: SessionUser, id: string) {
  requirePermission(user, "settings.manage");
  const row = await prisma.assignmentRule.findFirst({
    where: { id, organizationId: user.organizationId },
  });
  if (!row) throw errors.notFound("Rule not found");
  await prisma.assignmentRule.delete({ where: { id } });
  await writeAudit({
    organizationId: user.organizationId,
    actor: user,
    action: "assignment_rule.deleted",
    entityType: "assignment_rule",
    entityId: id,
    target: row.name,
  });
  return { ok: true };
}

const READY_TYPES = new Set(["import", "manual", "referral", "organic"]);

export async function connectSource(user: SessionUser, sourceId: string, domain?: string) {
  requirePermission(user, "settings.manage");
  const source = await prisma.leadSource.findFirst({
    where: { id: sourceId, organizationId: user.organizationId },
  });
  if (!source) throw errors.notFound("Source not found");
  await prisma.leadSource.update({ where: { id: source.id }, data: { active: true, archivedAt: null } });
  const type = (source.type || "").toLowerCase();
  const name = source.name.toLowerCase();
  const ready =
    READY_TYPES.has(type) ||
    name.includes("csv") ||
    name.includes("manual") ||
    name.includes("referral") ||
    name.includes("organic");
  if (ready) {
    return { mode: "ready" as const, source: { id: source.id, name: source.name, type: source.type } };
  }
  const websites = await prisma.website.findMany({
    where: { organizationId: user.organizationId },
    include: { forms: { orderBy: { createdAt: "asc" } }, _count: { select: { leads: true } } },
  });
  const existing = websites.find((w) => parseFormConfig(w.forms[0]?.configuration).sourceId === source.id);
  const url = `${appUrl()}/api/ingest/leads`;
  if (existing) {
    return {
      mode: "ingest" as const,
      created: false,
      ingestUrl: url,
      websiteId: existing.id,
      websiteName: existing.name,
      apiKey: null as string | null,
    };
  }
  const created = await createWebsite(user, {
    name: source.name,
    domain: domain || "*",
    formName: source.name,
    sourceId: source.id,
  });
  return {
    mode: "ingest" as const,
    created: true,
    ingestUrl: created.ingestUrl,
    websiteId: created.id,
    websiteName: created.name,
    apiKey: created.apiKey,
  };
}
