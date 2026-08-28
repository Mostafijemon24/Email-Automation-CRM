import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { bulkUpdate } from "@/lib/services/leads";

const schema = z.object({
  ids: z.array(z.string()).min(1),
  action: z.enum(["assign", "status", "close", "tag", "archive"]),
  assignedUserId: z.string().optional(),
  statusKey: z.string().optional(),
  reason: z.string().optional(),
  tag: z.string().optional(),
});

export async function POST(req: NextRequest) {
  return api(req, async (user) => {
    const body = schema.parse(await readJson(req));
    return json(await bulkUpdate(user, body.ids, body.action, body));
  });
}
