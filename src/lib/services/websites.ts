import crypto from "node:crypto";
import { prisma } from "../db";
import { errors } from "../errors";
import { requirePermission, hashPassword, type SessionUser } from "../auth";
import { appUrl } from "../config";
import { writeAudit } from "./activity";
import { normalizeWebsiteDomain } from "../website-domain";

function ingestUrl() {
  return `${appUrl()}/api/ingest/leads`;
}

export type FormConfig = { sourceId?: string; categoryId?: string };

export function parseFormConfig(raw: string | null | undefined): FormConfig {
  try {
    const o = JSON.parse(raw || "{}") as FormConfig;
    return {
      sourceId: typeof o.sourceId === "string" && o.sourceId ? o.sourceId : undefined,
      categoryId: typeof o.categoryId === "string" && o.categoryId ? o.categoryId : undefined,
    };
  } catch {
    return {};
  }
}

async function applySourceToForms(websiteId: string, sourceId: string | null) {
  const forms = await prisma.form.findMany({ where: { websiteId } });
  for (const form of forms) {
    const cfg = parseFormConfig(form.configuration);
    if (sourceId) cfg.sourceId = sourceId;
    else delete cfg.sourceId;
    await prisma.form.update({
      where: { id: form.id },
      data: { configuration: JSON.stringify(cfg) },
    });
  }
}

function newApiKey() {
  return `cad_${crypto.randomBytes(24).toString("hex")}`;
}

function serialize(site: {
  id: string;
  name: string;
  domain: string;
  status: string;
  apiKeyPrefix: string;
  forms: { id: string; name: string; status: string; configuration?: string }[];
  _count?: { leads: number };
}) {
  const sourceId = parseFormConfig(site.forms[0]?.configuration).sourceId || null;
  return {
    id: site.id,
    name: site.name,
    domain: site.domain,
    status: site.status,
    apiKeyPrefix: site.apiKeyPrefix,
    sourceId,
    forms: site.forms.map((f) => ({ id: f.id, name: f.name, status: f.status })),
    leadCount: site._count?.leads ?? 0,
  };
}

export async function listWebsites(user: SessionUser) {
  requirePermission(user, "settings.manage");
  const websites = await prisma.website.findMany({
    where: { organizationId: user.organizationId },
    include: { forms: { orderBy: { createdAt: "asc" } }, _count: { select: { leads: true } } },
    orderBy: { createdAt: "asc" },
  });
  const sources = await prisma.leadSource.findMany({
    where: { organizationId: user.organizationId, active: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
  return { ingestUrl: ingestUrl(), websites: websites.map(serialize), sources };
}

export async function createWebsite(
  user: SessionUser,
  input: { name: string; domain?: string; formName?: string; sourceId?: string | null },
) {
  requirePermission(user, "settings.manage");
  const name = input.name.trim();
  if (!name) throw errors.validation("Give this website a name");
  const domain = normalizeWebsiteDomain(input.domain || "*");
  const formName = (input.formName || "Contact form").trim() || "Contact form";
  if (input.sourceId) {
    const src = await prisma.leadSource.findFirst({
      where: { id: input.sourceId, organizationId: user.organizationId },
    });
    if (!src) throw errors.notFound("Source not found");
  }
  const apiKey = newApiKey();
  const row = await prisma.website.create({
    data: {
      organizationId: user.organizationId,
      name,
      domain,
      status: "active",
      apiKeyHash: await hashPassword(apiKey),
      apiKeyPrefix: apiKey.slice(0, 12),
      forms: {
        create: {
          name: formName,
          status: "active",
          configuration: JSON.stringify({ sourceId: input.sourceId || undefined }),
        },
      },
    },
    include: { forms: true, _count: { select: { leads: true } } },
  });
  await writeAudit({
    organizationId: user.organizationId,
    actor: user,
    action: "website.created",
    entityType: "website",
    entityId: row.id,
    target: name,
    changeSummary: domain,
  });
  return { ...serialize(row), apiKey, ingestUrl: ingestUrl() };
}

export async function updateWebsite(
  user: SessionUser,
  id: string,
  input: { name?: string; domain?: string; status?: string; sourceId?: string | null },
) {
  requirePermission(user, "settings.manage");
  const site = await prisma.website.findFirst({ where: { id, organizationId: user.organizationId } });
  if (!site) throw errors.notFound("Website not found");
  if (input.status && !["active", "paused"].includes(input.status)) {
    throw errors.validation("Status must be active or paused");
  }
  if (input.sourceId) {
    const src = await prisma.leadSource.findFirst({
      where: { id: input.sourceId, organizationId: user.organizationId },
    });
    if (!src) throw errors.notFound("Source not found");
  }
  if (input.sourceId !== undefined) {
    await applySourceToForms(id, input.sourceId);
  }
  const updated = await prisma.website.update({
    where: { id },
    data: {
      name: input.name?.trim() || site.name,
      domain: input.domain != null ? normalizeWebsiteDomain(input.domain) : site.domain,
      status: input.status || site.status,
    },
    include: { forms: true, _count: { select: { leads: true } } },
  });
  await writeAudit({
    organizationId: user.organizationId,
    actor: user,
    action: "website.updated",
    entityType: "website",
    entityId: id,
    target: updated.name,
    changeSummary: input.status || updated.domain,
  });
  return serialize(updated);
}

export async function rotateWebsiteKey(user: SessionUser, id: string) {
  requirePermission(user, "settings.manage");
  const site = await prisma.website.findFirst({ where: { id, organizationId: user.organizationId } });
  if (!site) throw errors.notFound("Website not found");
  const apiKey = newApiKey();
  const updated = await prisma.website.update({
    where: { id },
    data: { apiKeyHash: await hashPassword(apiKey), apiKeyPrefix: apiKey.slice(0, 12) },
    include: { forms: true, _count: { select: { leads: true } } },
  });
  await writeAudit({
    organizationId: user.organizationId,
    actor: user,
    action: "website.key_rotated",
    entityType: "website",
    entityId: id,
    target: updated.name,
  });
  return { ...serialize(updated), apiKey, ingestUrl: ingestUrl() };
}

export async function addWebsiteForm(user: SessionUser, websiteId: string, name: string) {
  requirePermission(user, "settings.manage");
  const site = await prisma.website.findFirst({ where: { id: websiteId, organizationId: user.organizationId } });
  if (!site) throw errors.notFound("Website not found");
  const formName = name.trim();
  if (!formName) throw errors.validation("Form name is required");
  const existing = await prisma.form.findFirst({ where: { websiteId, name: formName } });
  if (existing) throw errors.conflict("A form with that name already exists on this website");
  const form = await prisma.form.create({ data: { websiteId, name: formName, status: "active" } });
  await writeAudit({
    organizationId: user.organizationId,
    actor: user,
    action: "website.form_added",
    entityType: "website",
    entityId: websiteId,
    target: site.name,
    changeSummary: formName,
  });
  return form;
}
