import { NextRequest } from "next/server";
import { api } from "@/lib/api";
import { json } from "@/lib/http";
import { requirePermission } from "@/lib/auth";
import { sendNotificationEmail, mailConfigured, postmarkConfigured, smtpConfigured } from "@/lib/mail";
import { errors } from "@/lib/errors";
import { isProduction } from "@/lib/config";

export async function POST(req: NextRequest) {
  return api(req, async (user) => {
    requirePermission(user, "settings.manage");
    if (isProduction() && !mailConfigured()) {
      throw errors.server("Email delivery is not configured");
    }
    const result = await sendNotificationEmail(
      user.email,
      "Cadence email test",
      "If you received this message, Cadence can send email for your workspace.",
    );
    if (isProduction() && !result.sent) throw errors.server("Could not send test email");
    return json({
      ok: true,
      sent: result.sent,
      transport: postmarkConfigured() ? "postmark" : smtpConfigured() ? "smtp" : "none",
    });
  });
}
