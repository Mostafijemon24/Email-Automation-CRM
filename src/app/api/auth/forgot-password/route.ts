import { NextRequest } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { prisma } from "@/lib/db";
import { handleError, json, readJson } from "@/lib/http";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { errors } from "@/lib/errors";

const schema = z.object({ email: z.string().email() });

export async function POST(req: NextRequest) {
  try {
    if (!rateLimit(`forgot:${clientIp(req)}`, 5)) throw errors.rateLimited();
    const { email } = schema.parse(await readJson(req));
    const user = await prisma.user.findFirst({
      where: { email: email.trim().toLowerCase(), status: "active" },
    });
    // Always succeed to avoid account enumeration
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
      const url = `${process.env.APP_URL || "http://localhost:3000"}/reset-password?token=${token}`;
      if (process.env.SMTP_HOST) {
        console.info(`[email] password reset for ${user.email}: ${url}`);
      } else {
        console.info(`[dev] Password reset link for ${user.email}: ${url}`);
      }
    }
    return json({ ok: true, message: "If that account exists, a reset link was sent." });
  } catch (e) {
    return handleError(e);
  }
}
