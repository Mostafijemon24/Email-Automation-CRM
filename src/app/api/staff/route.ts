import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { activateStaff, deactivateStaff, inviteStaff } from "@/lib/services/meta";

export async function POST(req: NextRequest) {
  return api(req, async (user) => {
    const body = z
      .object({
        name: z.string().min(1),
        email: z.string().email(),
        roleId: z.string().optional(),
        roleKey: z.string().optional(),
      })
      .parse(await readJson(req));
    return json(await inviteStaff(user, body), 201);
  });
}

export async function PATCH(req: NextRequest) {
  return api(req, async (user) => {
    const body = z
      .object({
        staffId: z.string(),
        action: z.enum(["activate", "deactivate"]),
        strategy: z.string().optional(),
      })
      .parse(await readJson(req));
    if (body.action === "activate") return json(await activateStaff(user, body.staffId));
    return json(await deactivateStaff(user, body.staffId, body.strategy || "manager"));
  });
}
