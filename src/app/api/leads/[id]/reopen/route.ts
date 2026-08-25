import { NextRequest } from "next/server";
import { api } from "@/lib/api";
import { json } from "@/lib/http";
import { reopenLead } from "@/lib/services/leads";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return api(req, async (user) => {
    const { id } = await ctx.params;
    return json(await reopenLead(user, id));
  });
}
