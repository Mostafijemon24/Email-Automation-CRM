import { after } from "next/server";
import { prisma } from "../db";
import { errors } from "../errors";
import { requirePermission, type SessionUser } from "../auth";
import { writeAudit } from "./activity";
import { parseWebhookUrl } from "../webhook-url";
import { logError } from "../log";

const DELIVER_MS = 8_000;
const PAYLOAD_LOG_MAX = 8_000;

export type LeadWebhookPayload = {
  event: string;
  occurredAt: string;
  date: string;
  siteUrl: string;
  formName: string;
  fields: Record<string, string>;
  lead: unknown;
};

export function buildLeadWebhookPayload(opts: {
  siteUrl?: string;
  formName?: string;
  fields?: Record<string, string>;
  lead: { id: string; createdAt: string; name?: string; email?: string | null; phone?: string | null; message?: string | null; website?: { name: string } | null; form?: { name: string } | null };
  occurredAt?: string;
}): LeadWebhookPayload {
  const occurredAt = opts.occurredAt || opts.lead.createdAt || new Date().toISOString();
  return {
    event: "lead.created",
    occurredAt,
    date: occurredAt,
    siteUrl: opts.siteUrl || "",
    formName: opts.formName || opts.lead.form?.name || "",
    fields: opts.fields || {
      name: opts.lead.name || "",
      email: opts.lead.email || "",
      phone: opts.lead.phone || "",
      message: opts.lead.message || "",
    },
    lead: opts.lead,
  };
}

function clip(value: string, max = PAYLOAD_LOG_MAX) {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

function serializeHook(row: { id: string; name: string; url: string; isActive: boolean; createdAt: Date; updatedAt: Date }) {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listWebhooks(user: SessionUser) {
  requirePermission(user, "settings.manage");
  const [webhooks, logs] = await Promise.all([
    prisma.webhook.findMany({
      where: { organizationId: user.organizationId },
      orderBy: { createdAt: "desc" },
    }),
    prisma.webhookLog.findMany({
      where: { webhook: { organizationId: user.organizationId } },
      include: { webhook: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ]);
  return {
    webhooks: webhooks.map(serializeHook),
    logs: logs.map((l) => ({
      id: l.id,
      webhookId: l.webhookId,
      webhookName: l.webhook.name,
      leadId: l.leadId,
      responseStatus: l.responseStatus,
      error: l.error,
      durationMs: l.durationMs,
      createdAt: l.createdAt.toISOString(),
    })),
  };
}

export async function createWebhook(user: SessionUser, input: { name: string; url: string }) {
  requirePermission(user, "settings.manage");
  const name = input.name.trim();
  if (!name) throw errors.validation("Give this connection a name");
  if (name.length > 120) throw errors.validation("Name is too long");
  const url = parseWebhookUrl(input.url).toString();
  const existing = await prisma.webhook.count({ where: { organizationId: user.organizationId } });
  if (existing >= 25) throw errors.validation("You can add up to 25 webhook connections");
  const row = await prisma.webhook.create({
    data: { organizationId: user.organizationId, name, url, isActive: true },
  });
  await writeAudit({
    organizationId: user.organizationId,
    actor: user,
    action: "webhook.created",
    entityType: "webhook",
    entityId: row.id,
    target: name,
    changeSummary: url,
  });
  return serializeHook(row);
}

export async function updateWebhook(
  user: SessionUser,
  id: string,
  input: { name?: string; url?: string; isActive?: boolean },
) {
  requirePermission(user, "settings.manage");
  const row = await prisma.webhook.findFirst({ where: { id, organizationId: user.organizationId } });
  if (!row) throw errors.notFound("Webhook not found");
  const data: { name?: string; url?: string; isActive?: boolean } = {};
  if (typeof input.name === "string") {
    const name = input.name.trim();
    if (!name) throw errors.validation("Give this connection a name");
    data.name = name;
  }
  if (typeof input.url === "string") data.url = parseWebhookUrl(input.url).toString();
  if (typeof input.isActive === "boolean") data.isActive = input.isActive;
  const updated = await prisma.webhook.update({ where: { id: row.id }, data });
  await writeAudit({
    organizationId: user.organizationId,
    actor: user,
    action: "webhook.updated",
    entityType: "webhook",
    entityId: row.id,
    target: updated.name,
    changeSummary: typeof input.isActive === "boolean" ? (input.isActive ? "Activated" : "Paused") : "Edited",
  });
  return serializeHook(updated);
}

export async function deleteWebhook(user: SessionUser, id: string) {
  requirePermission(user, "settings.manage");
  const row = await prisma.webhook.findFirst({ where: { id, organizationId: user.organizationId } });
  if (!row) throw errors.notFound("Webhook not found");
  await prisma.webhook.delete({ where: { id: row.id } });
  await writeAudit({
    organizationId: user.organizationId,
    actor: user,
    action: "webhook.deleted",
    entityType: "webhook",
    entityId: row.id,
    target: row.name,
  });
  return { ok: true };
}

async function deliverOne(
  hook: { id: string; url: string; name: string },
  opts: { leadId: string | null; payload: LeadWebhookPayload },
) {
  const started = Date.now();
  const body = JSON.stringify(opts.payload);
  let responseStatus: number | null = null;
  let error: string | null = null;
  try {
    const res = await fetch(hook.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/plain, */*",
        "User-Agent": "Cadence-Webhooks/1.0",
        "X-Cadence-Event": opts.payload.event,
      },
      body,
      signal: AbortSignal.timeout(DELIVER_MS),
      redirect: "error",
    });
    responseStatus = res.status;
    if (!res.ok) error = clip(await res.text().catch(() => res.statusText), 500);
  } catch (e) {
    error = clip(e instanceof Error ? e.message : "Delivery failed", 500);
  }
  try {
    await prisma.webhookLog.create({
      data: {
        webhookId: hook.id,
        leadId: opts.leadId,
        responseStatus,
        error,
        payload: clip(body),
        durationMs: Date.now() - started,
      },
    });
  } catch (e) {
    logError(e, { code: "webhook_log_failed", organizationId: undefined });
  }
}

export async function dispatchOutgoingWebhooks(opts: {
  organizationId: string;
  leadId: string | null;
  payload: LeadWebhookPayload;
}) {
  const hooks = await prisma.webhook.findMany({
    where: { organizationId: opts.organizationId, isActive: true },
    select: { id: true, url: true, name: true },
  });
  if (!hooks.length) return;
  await Promise.allSettled(hooks.map((hook) => deliverOne(hook, opts)));
}

/** Send after the HTTP response so n8n/Zapier/Make latency never blocks lead ingest. */
export function scheduleOutgoingWebhooks(opts: {
  organizationId: string;
  leadId: string | null;
  payload: LeadWebhookPayload;
}) {
  const run = () => dispatchOutgoingWebhooks(opts).catch((e) => logError(e, { code: "webhook_dispatch", organizationId: opts.organizationId }));
  try {
    after(run);
  } catch {
    void run();
  }
}

export async function sendTestWebhook(user: SessionUser, id: string) {
  requirePermission(user, "settings.manage");
  const row = await prisma.webhook.findFirst({ where: { id, organizationId: user.organizationId } });
  if (!row) throw errors.notFound("Webhook not found");
  const payload = buildLeadWebhookPayload({
    siteUrl: "https://email.avonixai.com",
    formName: "Test connection",
    fields: { name: "Cadence Test", email: "test@avonixai.com", phone: "", message: "This is a test delivery from Cadence." },
    lead: {
      id: "test",
      createdAt: new Date().toISOString(),
      name: "Cadence Test",
      email: "test@avonixai.com",
      phone: null,
      message: "This is a test delivery from Cadence.",
    },
  });
  payload.event = "lead.test";
  await deliverOne(row, { leadId: null, payload });
  return { ok: true };
}
