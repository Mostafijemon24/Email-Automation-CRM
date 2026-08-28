import { prisma } from "../db";
import type { SessionUser } from "../auth";
import { requirePermission } from "../auth";
import { mailConfigured } from "../mail";
import { writeAudit } from "./activity";
import { createLead } from "./leads";

export type SetupStep = {
  id: string;
  title: string;
  explanation: string;
  done: boolean;
  optional?: boolean;
};

export async function setupProgress(user: SessionUser) {
  requirePermission(user, "settings.manage");
  const orgId = user.organizationId;
  const [org, categories, sources, assignedCats, websites, staff, importCount, testLead] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: orgId } }),
    prisma.leadCategory.count({ where: { organizationId: orgId, archivedAt: null } }),
    prisma.leadSource.count({ where: { organizationId: orgId, archivedAt: null } }),
    prisma.leadCategory.count({ where: { organizationId: orgId, archivedAt: null, defaultAssigneeId: { not: null } } }),
    prisma.website.count({ where: { organizationId: orgId } }),
    prisma.user.count({ where: { organizationId: orgId, status: { in: ["active", "invited"] } } }),
    prisma.importJob.count({ where: { organizationId: orgId } }),
    prisma.lead.findFirst({
      where: { organizationId: orgId, message: { contains: "Cadence test lead" } },
      select: { id: true },
    }),
  ]);

  const steps: SetupStep[] = [
    {
      id: "profile",
      title: "Business profile",
      explanation: "Your business name and timezone are used on reports and follow-up dates.",
      done: Boolean(org.name.trim()),
    },
    {
      id: "team",
      title: "Team",
      explanation: "Invite the people who will call and follow up with leads. You can skip this and add them later.",
      done: staff > 1,
      optional: true,
    },
    {
      id: "categories",
      title: "Lead categories",
      explanation: "Categories are the types of work people ask for (for example: a service, a product, or a case type).",
      done: categories > 0,
    },
    {
      id: "sources",
      title: "Lead sources",
      explanation: "Sources tell you where each lead came from so you can see what is working.",
      done: sources > 0,
    },
    {
      id: "assignment",
      title: "Who should receive new leads",
      explanation: "Choose a default teammate for each category so new inquiries are not left unassigned.",
      done: assignedCats > 0 || staff === 1,
      optional: true,
    },
    {
      id: "capture",
      title: "Connect your website",
      explanation: "Add the website that should send form submissions into Cadence.",
      done: websites > 0,
    },
    {
      id: "email",
      title: "Email delivery",
      explanation: "Cadence uses Postmark (or SMTP) to send sign-in codes, password resets, and team invites.",
      done: mailConfigured(),
    },
    {
      id: "import",
      title: "Import existing leads",
      explanation: "If you already have a spreadsheet of leads, upload it. You can skip this.",
      done: importCount > 0,
      optional: true,
    },
    {
      id: "test",
      title: "Send a test lead",
      explanation: "Create a sample lead so you can see how intake, assignment, and the timeline work.",
      done: Boolean(testLead),
    },
    {
      id: "finish",
      title: "Finish setup",
      explanation: "When you are ready, mark setup complete and go to your dashboard.",
      done: Boolean(org.setupCompletedAt),
    },
  ];

  const required = steps.filter((s) => !s.optional);
  const requiredDone = required.filter((s) => s.done).length;
  const doneCount = steps.filter((s) => s.done).length;
  return {
    org: { name: org.name, timezone: org.timezone, setupCompletedAt: org.setupCompletedAt },
    steps,
    percent: Math.round((doneCount / steps.length) * 100),
    requiredPercent: Math.round((requiredDone / required.length) * 100),
    complete: Boolean(org.setupCompletedAt),
    mailConfigured: mailConfigured(),
  };
}

export async function completeSetup(user: SessionUser) {
  requirePermission(user, "settings.manage");
  const progress = await setupProgress(user);
  const blocking = progress.steps.filter((s) => !s.optional && !s.done && s.id !== "finish");
  if (blocking.length) {
    return { ok: false, blocking: blocking.map((s) => s.title), progress };
  }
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
