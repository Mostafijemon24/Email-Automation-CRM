import { NextRequest } from "next/server";
import { api } from "@/lib/api";
import { json } from "@/lib/http";
import { prisma } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  return api(req, async (user) => {
    const roles = await prisma.role.findMany({
      where: { organizationId: user.organizationId },
      include: { permissions: { include: { permission: true } } },
      orderBy: { name: "asc" },
    });
    const keys = ["owner", "admin", "staff", "viewer"];
    const ordered = keys
      .map((k) => roles.find((r) => r.key === k))
      .filter(Boolean) as typeof roles;
    const groups = [...new Set(PERMISSIONS.map((p) => p.groupName))];
    const matrix = groups.map((group) => ({
      group,
      perms: PERMISSIONS.filter((p) => p.groupName === group).map((p) => ({
        key: p.key,
        cells: ordered.map((r) => r.permissions.some((rp) => rp.permission.key === p.key)),
      })),
    }));
    return json({ roles: ordered.map((r) => r.name), matrix });
  });
}
