import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { errors } from "@/lib/errors";
import { activateStaff, changeStaffRole, deactivateStaff, inviteStaff, resendStaffInvite } from "@/lib/services/meta";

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
        action: z.enum(["activate", "deactivate", "resend", "role"]),
        strategy: z.string().optional(),
        roleKey: z.string().optional(),
      })
      .parse(await readJson(req));
    if (body.action === "activate") return json(await activateStaff(user, body.staffId));
    if (body.action === "resend") return json(await resendStaffInvite(user, body.staffId));
    if (body.action === "role") {
      if (!body.roleKey) throw errors.validation("Role is required");
      return json(await changeStaffRole(user, body.staffId, body.roleKey));
    }
    return json(await deactivateStaff(user, body.staffId, body.strategy || "manager"));
  });
}
