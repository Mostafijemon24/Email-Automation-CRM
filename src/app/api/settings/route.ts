import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { requirePermission } from "@/lib/auth";
import { archiveConfigItem, removeConfigItem, reorderCategories, toggleCategory, toggleSource, updateOrg, upsertConfigItem } from "@/lib/services/meta";

export async function PATCH(req: NextRequest) {
  return api(req, async (user) => {
    requirePermission(user, "settings.manage");
    const body = z
      .object({
        name: z.string().optional(),
        businessType: z.string().optional(),
        timezone: z.string().optional(),
        currency: z.string().optional(),
        maxFollowUps: z.number().optional(),
        followUpClosePolicy: z.string().optional(),
      })
      .parse(await readJson(req));
    const org = await updateOrg(user, body);
    return json(org);
  });
}

const itemSchema = z.object({
  kind: z.enum(["category", "source", "status", "method", "custom_field"]),
  id: z.string().optional(),
  name: z.string().min(1),
  color: z.string().optional(),
  icon: z.string().optional(),
  websiteName: z.string().optional(),
  defaultAssigneeId: z.string().nullable().optional(),
  type: z.string().optional(),
  description: z.string().optional(),
  key: z.string().optional(),
  active: z.boolean().optional(),
  isTerminal: z.boolean().optional(),
  fieldType: z.string().optional(),
  options: z.array(z.string()).optional(),
  required: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  return api(req, async (user) => {
    const body = itemSchema.parse(await readJson(req));
    const row = await upsertConfigItem(user, body);
    return json(row, body.id ? 200 : 201);
  });
}

export async function PUT(req: NextRequest) {
  return api(req, async (user) => {
    const body = z
      .object({
        categoryId: z.string().optional(),
        id: z.string().optional(),
        kind: z.enum(["category", "source", "status", "method", "custom_field"]).optional(),
        active: z.boolean().optional(),
        reorderIds: z.array(z.string()).optional(),
        remove: z.boolean().optional(),
      })
      .parse(await readJson(req));
    if (body.reorderIds) return json(await reorderCategories(user, body.reorderIds));
    if (body.remove && body.id && (body.kind === "category" || body.kind === "source")) {
      return json(await removeConfigItem(user, body.kind, body.id));
    }
    if (body.active === undefined) return json({ error: "active required" }, 400);
    if (body.kind && body.id) {
      if (body.kind === "category") return json(await toggleCategory(user, body.id, body.active));
      if (body.kind === "source") return json(await toggleSource(user, body.id, body.active));
      return json(await archiveConfigItem(user, body.kind, body.id));
    }
    const id = body.categoryId || body.id;
    if (!id) return json({ error: "id required" }, 400);
    return json(await toggleCategory(user, id, body.active));
  });
}
