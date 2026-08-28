import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { prisma } from "@/lib/db";
import { generateOverdueNotifications } from "@/lib/services/overdue";
import { errors } from "@/lib/errors";

export async function GET(req: NextRequest) {
  return api(req, async (user) => {
    await generateOverdueNotifications(user.organizationId).catch(() => {});
    const rows = await prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 40,
    });
    return json({
      unread: rows.filter((n) => !n.readAt).length,
      items: rows.map((n) => ({
        id: n.id,
        leadId: n.leadId,
        type: n.type,
        title: n.title,
        body: n.body,
        unread: !n.readAt,
        createdAt: n.createdAt.toISOString(),
      })),
    });
  });
}

export async function POST(req: NextRequest) {
  return api(req, async (user) => {
    await prisma.notification.updateMany({
      where: { userId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
    return json({ ok: true });
  });
}

export async function PATCH(req: NextRequest) {
  return api(req, async (user) => {
    const body = z.object({ id: z.string() }).parse(await readJson(req));
    const row = await prisma.notification.findFirst({
      where: { id: body.id, userId: user.id },
    });
    if (!row) throw errors.notFound("Notification not found");
    await prisma.notification.update({
      where: { id: row.id },
      data: { readAt: row.readAt || new Date() },
    });
    return json({ ok: true, id: row.id });
  });
}
