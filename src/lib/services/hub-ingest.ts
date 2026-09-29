import crypto from "node:crypto";
import { prisma } from "../db";
import { errors } from "../errors";
import { hashPassword } from "../auth";
import { normalizeEmail, normalizePhone } from "../normalize";
import { getOrgStatus } from "../tenant";
import { notify, writeActivity, writeAudit } from "./activity";
import { findDuplicates, nextPublicId, serializeLead, reloadLead } from "./leads";
import { resolveDefaultAssignee } from "./assignment";
import { resolveCategoryMatch } from "../ingest-category";
import { normalizeWebsiteDomain } from "../website-domain";
import { parseHubLeadPayload } from "../hub-payload";
import { requireInboundContact } from "../lead-quality";

async function resolveHubOrg() {
  const raw = (process.env.EVONICX_DEFAULT_ORG_ID || "").trim();
  if (raw) {
    const byId = await prisma.organization.findUnique({ where: { id: raw } });
    if (byId) return byId;
    const byName = await prisma.organization.findFirst({
      where: { name: raw },
      orderBy: { createdAt: "asc" },
    });
    if (byName) return byName;
  }
  return prisma.organization.findFirst({ orderBy: { createdAt: "asc" } });
}

async function resolveHubWebsite(organizationId: string, siteUrl: string, formName: string) {
  const domain = normalizeWebsiteDomain(siteUrl || "*");
  const include = { forms: true } as const;
  let website =
    domain === "*"
      ? null
      : await prisma.website.findFirst({
          where: { organizationId, status: "active", domain },
          include,
          orderBy: { createdAt: "asc" },
        });
  if (!website) {
    website = await prisma.website.findFirst({
      where: { organizationId, status: "active", domain: "*" },
      include,
      orderBy: { createdAt: "asc" },
    });
  }
  const wantedForm = formName.trim() || "Contact form";
  if (website) {
    const hasForm = website.forms.some((f) => f.name.toLowerCase() === wantedForm.toLowerCase());
    if (!hasForm && formName.trim()) {
      await prisma.form.create({
        data: { websiteId: website.id, name: wantedForm, status: "active", configuration: "{}" },
      });
      return prisma.website.findUniqueOrThrow({ where: { id: website.id }, include });
    }
    return website;
  }
  const apiKey = `cad_${crypto.randomBytes(24).toString("hex")}`;
  return prisma.website.create({
    data: {
      organizationId,
      name: domain === "*" ? "Central Hub" : domain,
      domain,
      status: "active",
      apiKeyHash: await hashPassword(apiKey),
      apiKeyPrefix: apiKey.slice(0, 12),
      forms: { create: { name: wantedForm, status: "active", configuration: "{}" } },
    },
    include,
  });
}

export async function ingestHubLead(body: Record<string, unknown>) {
  const parsed = parseHubLeadPayload(body);
  requireInboundContact(parsed);
  const org = await resolveHubOrg();
  if (!org) throw errors.validation("No organization is set up to receive hub leads");
  const website = await resolveHubWebsite(org.id, parsed.siteUrl, parsed.formName);

  const dups = await findDuplicates(org.id, { email: parsed.email, phone: parsed.phone });
  if (dups.length) {
    return {
      status: 409 as const,
      organizationId: org.id,
      body: {
        error: "Possible duplicate",
        code: "duplicate",
        duplicates: dups.map((d) => serializeLead(d)),
      },
    };
  }

  const newStatus = await getOrgStatus(org.id, "new");
  const orgCategories = await prisma.leadCategory.findMany({
    where: { organizationId: org.id, archivedAt: null },
    orderBy: { sortOrder: "asc" },
  });
  const matched = resolveCategoryMatch(orgCategories, parsed.category, website.name);
  let category = matched.existing;
  if (!category && matched.createName) {
    const max = await prisma.leadCategory.aggregate({
      where: { organizationId: org.id },
      _max: { sortOrder: true },
    });
    category = await prisma.leadCategory.create({
      data: {
        organizationId: org.id,
        name: matched.createName,
        color: "#6366f1",
        icon: "ph-tag",
        websiteName: website.name,
        sortOrder: (max._max.sortOrder || 0) + 1,
        active: true,
      },
    });
  }

  const form =
    (parsed.formName ? website.forms.find((f) => f.name.toLowerCase() === parsed.formName.toLowerCase()) : null) ||
    website.forms[0];
  let source = parsed.source
    ? await prisma.leadSource.findFirst({ where: { organizationId: org.id, name: parsed.source } })
    : null;
  if (!source) {
    source = await prisma.leadSource.findFirst({
      where: { organizationId: org.id, name: "Website Form" },
    });
  }
  const assignedUserId = await resolveDefaultAssignee(org.id, category?.id || null, source?.id || null);

  const lead = await prisma.$transaction(async (tx) => {
    const publicId = await nextPublicId(org.id, tx);
    const created = await tx.lead.create({
      data: {
        organizationId: org.id,
        publicId,
        name: parsed.name,
        email: parsed.email || null,
        emailNormalized: normalizeEmail(parsed.email),
        phone: parsed.phone || null,
        phoneNormalized: normalizePhone(parsed.phone),
        message: parsed.message || parsed.timestamp || null,
        websiteId: website.id,
        formId: form?.id || null,
        categoryId: category?.id || null,
        sourceId: source?.id || null,
        statusId: newStatus.id,
        assignedUserId,
        lastContactAt: new Date(),
        nextFollowUpAt: new Date(Date.now() + 86400000),
      },
    });
    await writeActivity({
      tx,
      organizationId: org.id,
      leadId: created.id,
      actorName: "Central Hub",
      type: "created",
      title: "Hub form submitted",
      description: `Via ${website.name}${parsed.formName ? ` · ${parsed.formName}` : ""}`,
    });
    if (assignedUserId) {
      const assignee = await tx.user.findUnique({ where: { id: assignedUserId } });
      await tx.leadAssignment.create({ data: { leadId: created.id, assignedToId: assignedUserId } });
      await writeActivity({
        tx,
        organizationId: org.id,
        leadId: created.id,
        actorName: "Auto-assign",
        type: "assigned",
        title: `Assigned to ${assignee?.name || "staff"}`,
      });
      if (assignee) {
        await notify({
          tx,
          userId: assignee.id,
          leadId: created.id,
          type: "new_lead",
          title: "New lead assigned",
          body: `${parsed.name} came in via Central Hub.`,
        });
      }
    }
    await writeAudit({
      tx,
      organizationId: org.id,
      action: "lead.ingested",
      entityType: "lead",
      entityId: created.id,
      target: parsed.name,
      changeSummary: "Central Hub",
    });
    return created;
  });

  return { status: 201 as const, organizationId: org.id, body: { lead: serializeLead(await reloadLead(lead.id)) } };
}
