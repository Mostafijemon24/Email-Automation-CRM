import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import {
  addAssignmentRule,
  completeSetup,
  connectSource,
  deleteAssignmentRule,
  sendTestLead,
  setupProgress,
} from "@/lib/services/setup-center";

export async function GET(req: NextRequest) {
  return api(req, async (user) => json(await setupProgress(user)));
}

export async function POST(req: NextRequest) {
  return api(req, async (user) => {
    const body = z
      .object({
        action: z.enum(["complete", "test-lead", "add-rule", "delete-rule", "connect-source"]),
        categoryId: z.string().optional(),
        sourceId: z.string().nullable().optional(),
        staffId: z.string().optional(),
        id: z.string().optional(),
        domain: z.string().optional(),
      })
      .parse(await readJson(req));
    if (body.action === "test-lead") return json(await sendTestLead(user), 201);
    if (body.action === "add-rule") {
      if (!body.categoryId || !body.staffId) return json({ error: "category and staff are required" }, 400);
      return json(await addAssignmentRule(user, { categoryId: body.categoryId, sourceId: body.sourceId, staffId: body.staffId }), 201);
    }
    if (body.action === "connect-source") {
      if (!body.sourceId) return json({ error: "source is required" }, 400);
      return json(await connectSource(user, body.sourceId, body.domain), 201);
    }
    if (body.action === "delete-rule") {
      if (!body.id) return json({ error: "id required" }, 400);
      return json(await deleteAssignmentRule(user, body.id));
    }
    return json(await completeSetup(user));
  });
}
