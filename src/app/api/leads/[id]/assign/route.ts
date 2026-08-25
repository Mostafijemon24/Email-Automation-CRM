import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { assignLead } from "@/lib/services/leads";

const schema = z.object({ assignedUserId: z.string().min(1) });

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return api(req, async (user) => {
    const { id } = await ctx.params;
    const { assignedUserId } = schema.parse(await readJson(req));
    return json(await assignLead(user, id, assignedUserId));
  });
}
