import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { addFollowUp, updateFollowUp } from "@/lib/services/followups";

const schema = z.object({
  contactMethodId: z.string().optional(),
  method: z.string().optional(),
  result: z.string().optional(),
  notes: z.string().optional(),
  next: z.string().optional(),
  nextFollowUpAt: z.string().optional(),
  statusKey: z.string().optional(),
});

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return api(req, async (user) => {
    const { id } = await ctx.params;
    const body = schema.parse(await readJson(req));
    return json(await addFollowUp(user, id, body), 201);
  });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return api(req, async (user) => {
    const { id } = await ctx.params;
    const body = z
      .object({
        followUpId: z.string(),
        result: z.string().optional(),
        notes: z.string().optional(),
        nextFollowUpAt: z.string().nullable().optional(),
        followUpAt: z.string().optional(),
        method: z.string().optional(),
        contactMethodId: z.string().optional(),
      })
      .parse(await readJson(req));
    return json(await updateFollowUp(user, id, body.followUpId, body));
  });
}
