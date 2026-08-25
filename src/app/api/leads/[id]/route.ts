import { NextRequest } from "next/server";
import { api } from "@/lib/api";
import { json } from "@/lib/http";
import { getLeadDetail } from "@/lib/services/leads";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return api(req, async (user) => {
    const { id } = await ctx.params;
    return json(await getLeadDetail(user, id));
  });
}
