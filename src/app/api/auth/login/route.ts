import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { handleError, json, readJson } from "@/lib/http";
import { setSessionCookie, verifyPassword } from "@/lib/auth";
import { errors } from "@/lib/errors";
import { rateLimit, clientIp } from "@/lib/rate-limit";

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(req: NextRequest) {
  try {
    if (!rateLimit(`login:${clientIp(req)}`, 10)) throw errors.rateLimited("Too many login attempts");
    const body = schema.parse(await readJson(req));
    const user = await prisma.user.findFirst({
      where: { email: body.email.trim().toLowerCase(), status: "active" },
    });
    if (!user || !(await verifyPassword(body.password, user.passwordHash))) {
      throw errors.unauthorized("Invalid email or password");
    }
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await setSessionCookie(user.id);
    return json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
