import { NextRequest } from "next/server";
import { api } from "@/lib/api";
import { json } from "@/lib/http";
import { prisma } from "@/lib/db";

export async function GET(req: NextRequest) {
  return api(req, async (user) => {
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
