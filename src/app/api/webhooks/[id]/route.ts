import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { deleteWebhook, sendTestWebhook, updateWebhook } from "@/lib/services/outgoing-webhooks";

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return api(req, async (user) => {
    const { id } = await ctx.params;
    const body = z
      .object({
        name: z.string().min(1).max(120).optional(),
        url: z.string().min(1).max(2000).optional(),
        isActive: z.boolean().optional(),
      })
      .parse(await readJson(req));
    return json(await updateWebhook(user, id, body));
  });
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return api(req, async (user) => {
    const { id } = await ctx.params;
    return json(await deleteWebhook(user, id));
  });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return api(req, async (user) => {
    const { id } = await ctx.params;
    const body = z.object({ sendTest: z.boolean().optional() }).parse(await readJson(req).catch(() => ({})));
    if (body.sendTest !== false) return json(await sendTestWebhook(user, id));
    return json({ ok: true });
  });
}
