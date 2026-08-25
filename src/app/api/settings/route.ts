import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { requirePermission } from "@/lib/auth";
import { toggleCategory, updateOrg } from "@/lib/services/meta";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/services/activity";

export async function PATCH(req: NextRequest) {
  return api(req, async (user) => {
    requirePermission(user, "settings.manage");
    const body = z
      .object({
        name: z.string().optional(),
        timezone: z.string().optional(),
        maxFollowUps: z.number().optional(),
        followUpClosePolicy: z.string().optional(),
      })
      .parse(await readJson(req));
    const org = await updateOrg(user, body);
    return json(org);
  });
}

export async function POST(req: NextRequest) {
  return api(req, async (user) => {
    requirePermission(user, "settings.manage");
    const body = z
      .object({
        kind: z.enum(["category", "source", "status", "method"]),
        name: z.string().min(1),
        color: z.string().optional(),
        icon: z.string().optional(),
        websiteName: z.string().optional(),
      })
      .parse(await readJson(req));
    if (body.kind === "category") {
      const max = await prisma.leadCategory.aggregate({
        where: { organizationId: user.organizationId },
        _max: { sortOrder: true },
      });
      const row = await prisma.leadCategory.create({
        data: {
          organizationId: user.organizationId,
          name: body.name,
          color: body.color || "#6366f1",
          icon: body.icon || "ph-tag",
          websiteName: body.websiteName,
          sortOrder: (max._max.sortOrder || 0) + 1,
        },
      });
      await writeAudit({
        organizationId: user.organizationId,
        actor: user,
        action: "category.created",
        entityType: "category",
        entityId: row.id,
        target: row.name,
      });
      return json(row, 201);
    }
    if (body.kind === "source") {
      const row = await prisma.leadSource.create({
        data: { organizationId: user.organizationId, name: body.name },
      });
      return json(row, 201);
    }
    return json({ ok: false }, 400);
  });
}

export async function PUT(req: NextRequest) {
  return api(req, async (user) => {
    const body = z.object({ categoryId: z.string(), active: z.boolean() }).parse(await readJson(req));
    return json(await toggleCategory(user, body.categoryId, body.active));
  });
}
