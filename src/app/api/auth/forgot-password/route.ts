import { NextRequest } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { prisma } from "@/lib/db";
import { handleError, json, readJson } from "@/lib/http";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { errors } from "@/lib/errors";
import { sendPasswordResetMail, mailConfigured, mockMailEnabled } from "@/lib/mail";
import { isProduction } from "@/lib/config";
import { findUsersByEmail } from "@/lib/auth-lookup";

const schema = z.object({
  email: z.string().email(),
  organization: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    if (!rateLimit(`forgot:${clientIp(req)}`, 5)) throw errors.rateLimited();
    const { email, organization } = schema.parse(await readJson(req));
    const matches = await findUsersByEmail(email, {
      statuses: ["active", "invited"],
      organizationHint: organization,
    });
    if (matches.length > 1) {
      throw errors.conflict("This email is used in more than one workspace. Enter your organization name.", {
        reason: "multiple_organizations",
      });
    }
    const user = matches[0];
    if (isProduction() && !mailConfigured()) {
      throw errors.server("Email delivery is not configured");
    }
    if (user) {
      const token = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      });
      const mail = await sendPasswordResetMail(user.email, token);
      if (isProduction() && !mail.sent) throw errors.server("Could not send email");
      return json({
        ok: true,
        mailSent: mail.sent,
        message: mail.sent
          ? "If that account exists, a reset link was sent."
          : "If that account exists, a reset link was prepared. SMTP is not configured.",
      });
    }
    return json({
      ok: true,
      mailSent: mailConfigured() || mockMailEnabled(),
      message: "If that account exists, a reset link was sent.",
    });
  } catch (e) {
    return handleError(e);
  }
}
