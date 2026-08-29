import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { rotateWebsiteKey, updateWebsite } from "@/lib/services/websites";

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return api(req, async (user) => {
    const { id } = await ctx.params;
    const body = z
      .object({
        name: z.string().min(1).max(120).optional(),
        domain: z.string().max(200).optional(),
        status: z.enum(["active", "paused"]).optional(),
        sourceId: z.string().nullable().optional(),
        rotateKey: z.boolean().optional(),
      })
      .parse(await readJson(req));
    if (body.rotateKey) return json(await rotateWebsiteKey(user, id));
    return json(await updateWebsite(user, id, body));
  });
}
