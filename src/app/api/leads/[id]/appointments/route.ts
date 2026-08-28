import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { createAppointment, updateAppointment } from "@/lib/services/appointments";

const schema = z.object({
  scheduledAt: z.string().min(1),
  notes: z.string().optional(),
  status: z.string().optional(),
});

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return api(req, async (user) => {
    const { id } = await ctx.params;
    const body = schema.parse(await readJson(req));
    return json(await createAppointment(user, id, body), 201);
  });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return api(req, async (user) => {
    const { id } = await ctx.params;
    const body = z
      .object({
        appointmentId: z.string(),
        status: z.string().optional(),
        scheduledAt: z.string().optional(),
        notes: z.string().optional(),
      })
      .parse(await readJson(req));
    return json(await updateAppointment(user, id, body.appointmentId, body));
  });
}
