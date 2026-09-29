import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { createLead, listLeads } from "@/lib/services/leads";

export async function GET(req: NextRequest) {
  return api(req, async (user) => {
    const sp = req.nextUrl.searchParams;
    const result = await listLeads(user, {
      search: sp.get("search") || undefined,
      status: sp.get("status") || undefined,
      staff: sp.get("staff") || undefined,
      category: sp.get("category") || undefined,
      source: sp.get("source") || undefined,
      website: sp.get("website") || undefined,
      priority: sp.get("priority") || undefined,
      flag: sp.get("flag") || undefined,
      date: sp.get("date") || undefined,
      cfId: sp.get("cfId") || undefined,
      cfValue: sp.get("cfValue") || undefined,
      page: Number(sp.get("page") || 1),
      pageSize: Number(sp.get("pageSize") || 9),
      sortCol: sp.get("sortCol") || "created",
      sortDir: sp.get("sortDir") || "desc",
    });
    return json(result);
  });
}

const createSchema = z.object({
  name: z.string().min(1),
  email: z.string().optional(),
  phone: z.string().optional(),
  message: z.string().optional(),
  categoryId: z.string().optional(),
  sourceId: z.string().optional(),
  assignedUserId: z.string().optional(),
  websiteId: z.string().optional(),
  priority: z.string().optional(),
  forceCreate: z.boolean().optional(),
  addInquiryToId: z.string().optional(),
  mergeIntoId: z.string().optional(),
  customValues: z.array(z.object({ customFieldId: z.string(), value: z.string() })).optional(),
});

export async function POST(req: NextRequest) {
  return api(req, async (user) => {
    const body = createSchema.parse(await readJson(req));
    const result = await createLead(user, body);
    return json(result, result.mode === "created" ? 201 : 200);
  });
}
