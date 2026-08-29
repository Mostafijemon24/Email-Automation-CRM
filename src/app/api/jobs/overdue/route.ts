import { NextRequest } from "next/server";
import { json, handleError } from "@/lib/http";
import { isProduction, overdueCronSecret } from "@/lib/config";
import { generateOverdueNotifications } from "@/lib/services/overdue";
import { errors } from "@/lib/errors";
import { loadSession, can } from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const secret = overdueCronSecret();
    const header = req.headers.get("x-cron-secret") || req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    if (isProduction() && !secret) {
      throw errors.server("CRON_SECRET is not configured");
    }
    if (secret) {
      if (header !== secret) throw errors.unauthorized("Invalid cron secret");
      return json(await generateOverdueNotifications());
    }
    const user = await loadSession(req);
    if (!user || !can(user, "settings.manage")) throw errors.unauthorized("CRON_SECRET is not configured");
    return json(await generateOverdueNotifications(user.organizationId));
  } catch (e) {
    return handleError(e);
  }
}

export async function GET() {
  return json({ error: "Use POST with header x-cron-secret", code: "method_not_allowed" }, 405);
}
