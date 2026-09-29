import { prisma } from "../db";
import { normalizeEmail, normalizePhone } from "../normalize";
import { getOrgStatus } from "../tenant";
import { notify, writeActivity, writeAudit } from "./activity";
import { resolveDefaultAssignee } from "./assignment";
import { findDuplicates, nextPublicId } from "./leads";
import { requireInboundContact } from "../lead-quality";

export async function createInboundLead(input: {
  organizationId: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  message?: string | null;
  sourceId?: string | null;
  idempotencyKey?: string | null;
  actorLabel?: string;
}) {
  const name = input.name.trim();
  requireInboundContact({ name, email: input.email, phone: input.phone });
  if (input.idempotencyKey) {
    const existing = await prisma.idempotencyKey.findUnique({
      where: { organizationId_key: { organizationId: input.organizationId, key: input.idempotencyKey } },
    });
    if (existing) return { replayed: true, leadId: JSON.parse(existing.responseBody).id as string };
  }
  const dups = await findDuplicates(input.organizationId, { email: input.email, phone: input.phone });
  if (dups.length) {
    return { replayed: false, duplicate: true, leadId: dups[0].id };
  }
  const newStatus = await getOrgStatus(input.organizationId, "new");
  const category = await prisma.leadCategory.findFirst({
    where: { organizationId: input.organizationId, active: true, archivedAt: null },
    orderBy: { sortOrder: "asc" },
  });
  const assignedUserId = await resolveDefaultAssignee(input.organizationId, category?.id || null, input.sourceId || null);
  const actor = input.actorLabel || "Connected source";
  const lead = await prisma.$transaction(async (tx) => {
    const publicId = await nextPublicId(input.organizationId, tx);
    const created = await tx.lead.create({
      data: {
        organizationId: input.organizationId,
        publicId,
        name,
        email: input.email?.trim() || null,
        emailNormalized: normalizeEmail(input.email),
        phone: input.phone?.trim() || null,
        phoneNormalized: normalizePhone(input.phone),
        message: input.message || null,
        categoryId: category?.id || null,
        sourceId: input.sourceId || null,
        statusId: newStatus.id,
        assignedUserId,
        lastContactAt: new Date(),
        nextFollowUpAt: new Date(Date.now() + 86400000),
      },
    });
    await writeActivity({
      tx,
      organizationId: input.organizationId,
      leadId: created.id,
      actorName: actor,
      type: "created",
      title: "Lead captured",
      description: actor,
    });
    if (assignedUserId) {
      const assignee = await tx.user.findUnique({ where: { id: assignedUserId } });
      await tx.leadAssignment.create({ data: { leadId: created.id, assignedToId: assignedUserId } });
      if (assignee) {
        await notify({
          tx,
          userId: assignee.id,
          leadId: created.id,
          type: "new_lead",
          title: "New lead assigned",
          body: `${name} arrived from ${actor}.`,
        });
      }
    }
    await writeAudit({
      tx,
      organizationId: input.organizationId,
      action: "lead.ingested",
      entityType: "lead",
      entityId: created.id,
      target: name,
      changeSummary: actor,
    });
    if (input.idempotencyKey) {
      await tx.idempotencyKey.create({
        data: {
          organizationId: input.organizationId,
          key: input.idempotencyKey,
          requestHash: input.idempotencyKey,
          responseBody: JSON.stringify({ id: created.id }),
          statusCode: 201,
        },
      });
    }
    return created;
  });
  return { replayed: false, duplicate: false, leadId: lead.id };
}
