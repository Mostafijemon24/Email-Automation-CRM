import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { convertLead } from "@/lib/services/leads";

const schema = z.object({
  value: z.coerce.number().optional(),
  notes: z.string().optional(),
  convertedAt: z.string().optional(),
  conversionType: z.string().optional(),
});

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return api(req, async (user) => {
    const { id } = await ctx.params;
    const body = schema.parse(await readJson(req));
    return json(await convertLead(user, id, body));
  });
}
