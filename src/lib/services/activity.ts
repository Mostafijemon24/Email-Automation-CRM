import { prisma } from "../db";
import type { SessionUser } from "../auth";
import { Prisma } from "@prisma/client";

export async function writeActivity(opts: {
  organizationId: string;
  leadId?: string | null;
  actor?: SessionUser | null;
  actorName?: string;
  type: string;
  title: string;
  description?: string;
  metadata?: Record<string, unknown>;
  tx?: Prisma.TransactionClient;
}) {
  const db = opts.tx || prisma;
  return db.activity.create({
    data: {
      organizationId: opts.organizationId,
      leadId: opts.leadId || null,
      actorId: opts.actor?.id || null,
      actorName: opts.actorName || opts.actor?.name || "System",
      type: opts.type,
      title: opts.title,
      description: opts.description || null,
      metadata: JSON.stringify(opts.metadata || {}),
    },
  });
}

export async function writeAudit(opts: {
  organizationId: string;
  actor?: SessionUser | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  target?: string | null;
  changeSummary?: string | null;
  metadata?: Record<string, unknown>;
  tx?: Prisma.TransactionClient;
}) {
  const db = opts.tx || prisma;
  return db.auditLog.create({
    data: {
      organizationId: opts.organizationId,
      actorId: opts.actor?.id || null,
      actorName: opts.actor?.name || "System",
      action: opts.action,
      entityType: opts.entityType,
      entityId: opts.entityId || null,
      target: opts.target || null,
      changeSummary: opts.changeSummary || null,
      metadata: JSON.stringify(opts.metadata || {}),
    },
  });
}

export async function notify(opts: {
  userId: string;
  leadId?: string | null;
  type: string;
  title: string;
  body: string;
  dedupeKey?: string | null;
  tx?: Prisma.TransactionClient;
}) {
  const db = opts.tx || prisma;
  if (opts.dedupeKey) {
    const existing = await db.notification.findUnique({
      where: { userId_dedupeKey: { userId: opts.userId, dedupeKey: opts.dedupeKey } },
    });
    if (existing) return existing;
  }
  try {
    return await db.notification.create({
      data: {
        userId: opts.userId,
        leadId: opts.leadId || null,
        type: opts.type,
        title: opts.title,
        body: opts.body,
        dedupeKey: opts.dedupeKey || null,
      },
    });
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "P2002" && opts.dedupeKey) {
      return db.notification.findUnique({
        where: { userId_dedupeKey: { userId: opts.userId, dedupeKey: opts.dedupeKey } },
      });
    }
    throw e;
  }
}
