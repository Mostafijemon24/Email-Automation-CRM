import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { rolesMatrix, setRolePermission } from "@/lib/services/meta";
import type { PermissionKey } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  return api(req, async (user) => json(await rolesMatrix(user)));
}

export async function PATCH(req: NextRequest) {
  return api(req, async (user) => {
    const body = z
      .object({
        roleId: z.string(),
        permissionKey: z.string(),
        enabled: z.boolean(),
      })
      .parse(await readJson(req));
    return json(await setRolePermission(user, body.roleId, body.permissionKey as PermissionKey, body.enabled));
  });
}
