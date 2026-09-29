import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { errors } from "@/lib/errors";
import { archiveMatchingLeads, bulkUpdate } from "@/lib/services/leads";

const schema = z.object({
  ids: z.array(z.string()).optional(),
  matchFilters: z.boolean().optional(),
  action: z.enum(["assign", "status", "close", "tag", "archive"]),
  assignedUserId: z.string().optional(),
  statusKey: z.string().optional(),
  reason: z.string().optional(),
  tag: z.string().optional(),
  search: z.string().optional(),
  status: z.string().optional(),
  staff: z.string().optional(),
  category: z.string().optional(),
  source: z.string().optional(),
  website: z.string().optional(),
  priority: z.string().optional(),
  flag: z.string().optional(),
  date: z.string().optional(),
  cfId: z.string().optional(),
  cfValue: z.string().optional(),
});

export async function POST(req: NextRequest) {
  return api(req, async (user) => {
    const body = schema.parse(await readJson(req));
    if (body.matchFilters) {
      if (body.action !== "archive") throw errors.validation("Filter clear only supports archive");
      return json(await archiveMatchingLeads(user, {
        search: body.search || undefined,
        status: body.status || undefined,
        staff: body.staff || undefined,
        category: body.category || undefined,
        source: body.source || undefined,
        website: body.website || undefined,
        priority: body.priority || undefined,
        flag: body.flag || undefined,
        date: body.date || undefined,
        cfId: body.cfId || undefined,
        cfValue: body.cfValue || undefined,
      }));
    }
    if (!body.ids?.length) throw errors.validation("No leads selected");
    return json(await bulkUpdate(user, body.ids, body.action, body));
  });
}
