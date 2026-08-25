import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { changeStatus } from "@/lib/services/leads";

const schema = z.object({ statusKey: z.string().min(1) });

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return api(req, async (user) => {
    const { id } = await ctx.params;
    const { statusKey } = schema.parse(await readJson(req));
    return json(await changeStatus(user, id, statusKey));
  });
}
