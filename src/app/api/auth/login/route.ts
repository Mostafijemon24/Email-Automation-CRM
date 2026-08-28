import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { handleError, json, readJson } from "@/lib/http";
import { setSessionCookie, verifyPassword } from "@/lib/auth";
import { findUsersByEmail } from "@/lib/auth-lookup";
import { errors } from "@/lib/errors";
import { rateLimit, clientIp } from "@/lib/rate-limit";

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  organization: z.string().optional(),
  remember: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  try {
    if (!rateLimit(`login:${clientIp(req)}`, 10)) throw errors.rateLimited("Too many login attempts");
    const { email, password, organization, remember } = schema.parse(await readJson(req));
    const matches = await findUsersByEmail(email, {
      statuses: ["active", "pending_verification"],
      organizationHint: organization,
    });
    if (matches.length > 1) {
      throw errors.conflict("This email is used in more than one workspace. Enter your organization name.", {
        reason: "multiple_organizations",
      });
    }
    const user = matches[0];
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      throw errors.unauthorized("Invalid email or password");
    }
    if (user.status === "pending_verification") {
      throw errors.forbidden("Please enter the verification code we emailed you.", {
        reason: "verify_otp",
        email: user.email,
      });
    }
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await setSessionCookie(user.id, { remember: Boolean(remember) });
    return json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
