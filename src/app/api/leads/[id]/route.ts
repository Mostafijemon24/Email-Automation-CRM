import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { archiveLead, getLeadDetail, updateLead } from "@/lib/services/leads";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return api(req, async (user) => {
    const { id } = await ctx.params;
    return json(await getLeadDetail(user, id));
  });
}

const patchSchema = z.object({
  name: z.string().optional(),
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  message: z.string().nullable().optional(),
  categoryId: z.string().nullable().optional(),
  sourceId: z.string().nullable().optional(),
  priority: z.string().optional(),
  customValues: z.array(z.object({ customFieldId: z.string(), value: z.string() })).optional(),
  forceUpdate: z.boolean().optional(),
});

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return api(req, async (user) => {
    const { id } = await ctx.params;
    const body = patchSchema.parse(await readJson(req));
    return json(await updateLead(user, id, body));
  });
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return api(req, async (user) => {
    const { id } = await ctx.params;
    return json(await archiveLead(user, id));
  });
}
