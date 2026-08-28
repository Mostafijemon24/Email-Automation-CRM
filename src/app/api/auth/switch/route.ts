import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { prisma } from "@/lib/db";
import { setSessionCookie, requirePermission } from "@/lib/auth";
import { errors } from "@/lib/errors";
import { writeAudit } from "@/lib/services/activity";
import { isDemoMode } from "@/lib/config";

const schema = z.object({ userId: z.string().min(1) });

export async function POST(req: NextRequest) {
  return api(req, async (user) => {
    if (!isDemoMode()) throw errors.forbidden("User switching is disabled");
    requirePermission(user, "staff.manage");
    const { userId } = schema.parse(await readJson(req));
    const target = await prisma.user.findFirst({
      where: { id: userId, organizationId: user.organizationId, status: "active" },
    });
    if (!target) throw errors.notFound("User not found");
    await writeAudit({
      organizationId: user.organizationId,
      actor: user,
      action: "auth.switch_user",
      entityType: "user",
      entityId: target.id,
      target: target.name,
      changeSummary: `${user.name} → ${target.name}`,
    });
    await setSessionCookie(target.id);
    return json({ ok: true });
  });
}
