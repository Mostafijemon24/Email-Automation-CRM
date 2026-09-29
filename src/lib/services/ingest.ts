import bcrypt from "bcryptjs";
import { prisma } from "../db";
import { errors } from "../errors";
import { hashRequest, normalizeEmail, normalizePhone } from "../normalize";
import { rateLimit } from "../rate-limit";
import { getOrgStatus } from "../tenant";
import { notify, writeActivity, writeAudit } from "./activity";
import { findDuplicates, nextPublicId, serializeLead, reloadLead } from "./leads";
import { resolveDefaultAssignee } from "./assignment";
import { resolveCategoryMatch } from "../ingest-category";
import { requireInboundContact } from "../lead-quality";
import { buildLeadWebhookPayload, scheduleOutgoingWebhooks } from "./outgoing-webhooks";

export async function ingestLead(
  apiKey: string,
  idempotencyKey: string | null,
  body: {
    name?: string;
    email?: string;
    phone?: string;
    message?: string;
    category?: string;
    source?: string;
    form?: string;
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    utmContent?: string;
    utmTerm?: string;
    forceCreate?: boolean;
  },
  origin?: string | null,
) {
  if (!apiKey) throw errors.unauthorized("Missing API key");
  const prefix = apiKey.slice(0, 12);
  const websites = await prisma.website.findMany({
    where: { apiKeyPrefix: prefix, status: "active" },
    include: { organization: true, forms: true },
  });
  let website = null;
  for (const w of websites) {
    if (await bcrypt.compare(apiKey, w.apiKeyHash)) {
      website = w;
      break;
    }
  }
  if (!website) throw errors.unauthorized("Invalid API key");

  const limit = Number(process.env.WEBHOOK_RATE_LIMIT_PER_MIN || 60);
  if (!rateLimit(`ingest:${website.id}`, limit)) throw errors.rateLimited();

  if (origin && website.domain && website.domain !== "*") {
    try {
      const host = new URL(origin).hostname.replace(/^www\./, "");
      const allowed = website.domain.replace(/^www\./, "");
      if (host !== allowed && !host.endsWith(`.${allowed}`)) {
        throw errors.forbidden("Origin is not allowed for this website");
      }
    } catch (e) {
      if ((e as { code?: string }).code === "forbidden") throw e;
    }
  }

  if (idempotencyKey) {
    const existing = await prisma.idempotencyKey.findUnique({
      where: { organizationId_key: { organizationId: website.organizationId, key: idempotencyKey } },
    });
    if (existing) {
      return { replayed: true, status: existing.statusCode, body: JSON.parse(existing.responseBody) };
    }
  }

  const name = (body.name || "").trim();
  requireInboundContact({ name, email: body.email, phone: body.phone });

  const dups = await findDuplicates(website.organizationId, { email: body.email, phone: body.phone });
  if (dups.length && !body.forceCreate) {
    const payload = {
      error: "Possible duplicate",
      code: "duplicate",
      duplicates: dups.map((d) => serializeLead(d)),
    };
    return { replayed: false, status: 409, body: payload };
  }

  const newStatus = await getOrgStatus(website.organizationId, "new");
  const orgCategories = await prisma.leadCategory.findMany({
    where: { organizationId: website.organizationId, archivedAt: null },
    orderBy: { sortOrder: "asc" },
  });
  const matched = resolveCategoryMatch(orgCategories, body.category, website.name);
  let category = matched.existing;
  if (!category && matched.createName) {
    const max = await prisma.leadCategory.aggregate({
      where: { organizationId: website.organizationId },
      _max: { sortOrder: true },
    });
    category = await prisma.leadCategory.create({
      data: {
        organizationId: website.organizationId,
        name: matched.createName,
        color: "#6366f1",
        icon: "ph-tag",
        websiteName: website.name,
        sortOrder: (max._max.sortOrder || 0) + 1,
        active: true,
      },
    });
  }
  const form = body.form
    ? website.forms.find((f) => f.name === body.form) || website.forms[0]
    : website.forms[0];
  let mappedSourceId: string | undefined;
  try {
    mappedSourceId = (JSON.parse(form?.configuration || "{}") as { sourceId?: string }).sourceId;
  } catch {
    mappedSourceId = undefined;
  }
  let source = body.source
    ? await prisma.leadSource.findFirst({
        where: { organizationId: website.organizationId, name: body.source },
      })
    : null;
  if (!source && mappedSourceId) {
    source = await prisma.leadSource.findFirst({
      where: { id: mappedSourceId, organizationId: website.organizationId },
    });
  }
  if (!source) {
    source = await prisma.leadSource.findFirst({
      where: { organizationId: website.organizationId, name: "Website Form" },
    });
  }

  const assignedUserId = await resolveDefaultAssignee(website.organizationId, category?.id || null, source?.id || null);

  const lead = await prisma.$transaction(async (tx) => {
    const publicId = await nextPublicId(website.organizationId, tx);
    const created = await tx.lead.create({
      data: {
        organizationId: website.organizationId,
        publicId,
        name,
        email: body.email?.trim() || null,
        emailNormalized: normalizeEmail(body.email),
        phone: body.phone?.trim() || null,
        phoneNormalized: normalizePhone(body.phone),
        message: body.message || null,
        websiteId: website.id,
        formId: form?.id || null,
        categoryId: category?.id || null,
        sourceId: source?.id || null,
        statusId: newStatus.id,
        assignedUserId,
        utmSource: body.utmSource || null,
        utmMedium: body.utmMedium || null,
        utmCampaign: body.utmCampaign || null,
        utmContent: body.utmContent || null,
        utmTerm: body.utmTerm || null,
        lastContactAt: new Date(),
        nextFollowUpAt: new Date(Date.now() + 86400000),
      },
    });
    await writeActivity({
      tx,
      organizationId: website.organizationId,
      leadId: created.id,
      actorName: "System",
      type: "created",
      title: "Website form submitted",
      description: `Via ${website.name}${category ? ` — "${category.name}" inquiry` : ""}`,
    });
    if (assignedUserId) {
      const assignee = await tx.user.findUnique({ where: { id: assignedUserId } });
      await tx.leadAssignment.create({
        data: { leadId: created.id, assignedToId: assignedUserId },
      });
      await writeActivity({
        tx,
        organizationId: website.organizationId,
        leadId: created.id,
        actorName: "Auto-assign",
        type: "assigned",
        title: `Assigned to ${assignee?.name || "staff"}`,
        description: category ? `${category.name} category rule` : undefined,
      });
      if (assignee) {
        await notify({
          tx,
          userId: assignee.id,
          leadId: created.id,
          type: "new_lead",
          title: "New lead assigned",
          body: `${name} came in via ${source?.name || website.name}.`,
        });
      }
    }
    await writeAudit({
      tx,
      organizationId: website.organizationId,
      action: "lead.ingested",
      entityType: "lead",
      entityId: created.id,
      target: name,
      changeSummary: website.name,
    });
    return created;
  });

  const full = serializeLead(await reloadLead(lead.id));
  const payload = { lead: full };
  if (idempotencyKey) {
    await prisma.idempotencyKey.create({
      data: {
        organizationId: website.organizationId,
        key: idempotencyKey,
        requestHash: hashRequest(body),
        responseBody: JSON.stringify(payload),
        statusCode: 201,
      },
    });
  }
  scheduleOutgoingWebhooks({
    organizationId: website.organizationId,
    leadId: lead.id,
    payload: buildLeadWebhookPayload({
      siteUrl: website.domain && website.domain !== "*" ? `https://${website.domain}` : "",
      formName: form?.name || body.form || "",
      fields: {
        name,
        email: body.email?.trim() || "",
        phone: body.phone?.trim() || "",
        message: body.message || "",
        category: body.category || "",
        source: body.source || "",
      },
      lead: full,
    }),
  });
  return { replayed: false, status: 201, body: payload };
}
