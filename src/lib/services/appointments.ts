import { prisma } from "../db";
import { errors } from "../errors";
import { requirePermission } from "../auth";
import type { SessionUser } from "../auth";
import { getAccessibleLead, getOrgStatus } from "../tenant";
import { assertTransition } from "../status-machine";
import { writeActivity, writeAudit, notify } from "./activity";
import { reloadLead, serializeLead } from "./leads";

const VALID = ["Scheduled", "Confirmed", "Completed", "Cancelled", "Rescheduled", "No Show"];

export async function createAppointment(
  user: SessionUser,
  leadId: string,
  input: { scheduledAt: string; notes?: string; status?: string },
) {
  requirePermission(user, "appointments.create");
  const lead = await getAccessibleLead(user, leadId);
  if (!input.scheduledAt) throw errors.validation("Appointment date/time is required");
  const when = new Date(input.scheduledAt);
  if (Number.isNaN(when.getTime())) throw errors.validation("Invalid appointment date");
  const status = VALID.includes(input.status || "") ? input.status! : "Scheduled";

  if (!["appointment", "converted"].includes(lead.status.key)) {
    try {
      assertTransition(lead.status.key, "appointment");
    } catch (e) {
      throw errors.validation((e as Error).message);
    }
  }

  const apptStatus = await getOrgStatus(user.organizationId, "appointment");

  await prisma.$transaction(async (tx) => {
    await tx.appointment.create({
      data: {
        leadId,
        scheduledAt: when,
        status,
        notes: input.notes || null,
        createdById: user.id,
      },
    });
    await tx.lead.update({
      where: { id: leadId },
      data: {
        ...(lead.status.key === "converted" ? {} : { statusId: apptStatus.id }),
        version: { increment: 1 },
      },
    });
    await writeActivity({
      tx,
      organizationId: user.organizationId,
      leadId,
      actor: user,
      type: "appointment",
      title: "Appointment scheduled",
      description: when.toISOString(),
    });
    await writeAudit({
      tx,
      organizationId: user.organizationId,
      actor: user,
      action: "appointment.created",
      entityType: "lead",
      entityId: leadId,
      target: lead.name,
    });
    if (lead.assignedUserId) {
      await notify({
        tx,
        userId: lead.assignedUserId,
        leadId,
        type: "appointment_scheduled",
        title: "Appointment scheduled",
        body: `Appointment set for ${lead.name}.`,
      });
    }
  });
  return serializeLead(await reloadLead(leadId), { timeZone: user.timezone });
}

export async function updateAppointment(
  user: SessionUser,
  leadId: string,
  appointmentId: string,
  input: { status?: string; scheduledAt?: string; notes?: string },
) {
  requirePermission(user, "appointments.edit");
  await getAccessibleLead(user, leadId);
  const appt = await prisma.appointment.findFirst({ where: { id: appointmentId, leadId } });
  if (!appt) throw errors.notFound("Appointment not found");
  if (input.status && !VALID.includes(input.status)) throw errors.validation("Invalid appointment status");

  await prisma.$transaction(async (tx) => {
    await tx.appointment.update({
      where: { id: appointmentId },
      data: {
        status: input.status ?? appt.status,
        scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : appt.scheduledAt,
        notes: input.notes ?? appt.notes,
      },
    });
    await writeActivity({
      tx,
      organizationId: user.organizationId,
      leadId,
      actor: user,
      type: "appointment",
      title: `Appointment ${input.status || "updated"}`,
    });
    await writeAudit({
      tx,
      organizationId: user.organizationId,
      actor: user,
      action: "appointment.updated",
      entityType: "lead",
      entityId: leadId,
      changeSummary: input.status || (input.scheduledAt ? "rescheduled" : "updated"),
    });
  });
  return serializeLead(await reloadLead(leadId), { timeZone: user.timezone });
}
