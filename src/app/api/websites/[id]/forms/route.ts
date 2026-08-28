import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { addWebsiteForm } from "@/lib/services/websites";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return api(req, async (user) => {
    const { id } = await ctx.params;
    const body = z.object({ name: z.string().min(1).max(120) }).parse(await readJson(req));
    return json(await addWebsiteForm(user, id, body.name), 201);
  });
}
