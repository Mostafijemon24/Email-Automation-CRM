import { NextRequest } from "next/server";
import { api } from "@/lib/api";
import { json } from "@/lib/http";
import { requirePermission } from "@/lib/auth";
import { appUrl } from "@/lib/config";

const LIVE_WEBHOOK_URL = "https://email.avonixai.com/api/receive-leads";

export async function GET(req: NextRequest) {
  return api(req, async (user) => {
    requirePermission(user, "settings.manage");
    const origin = appUrl();
    return json({
      webhookUrl: LIVE_WEBHOOK_URL,
      environmentWebhookUrl: `${origin}/api/receive-leads`,
      ingestUrl: `${origin}/api/ingest/leads`,
      dashboardKey: (process.env.EVONICX_LEAD_DASHBOARD_KEY || "").trim(),
      hubToken: (process.env.EVONICX_SITE_TOKENS || "").trim(),
      orgId: (process.env.EVONICX_DEFAULT_ORG_ID || "").trim() || user.organizationId,
      notifyEmail: (process.env.EVONICX_NOTIFY_EMAIL || "").trim(),
      resolvedOrganizationId: user.organizationId,
    });
  });
}
