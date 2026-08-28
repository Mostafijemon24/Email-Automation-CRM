import { NextRequest } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { prisma } from "@/lib/db";
import { handleError, json, readJson } from "@/lib/http";
import { hashPassword, setSessionCookie } from "@/lib/auth";
import { ensureProductionBootstrap } from "@/lib/bootstrap";
import { errors } from "@/lib/errors";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { ROLE_KEYS } from "@/lib/permissions";

const schema = z.object({
  organizationName: z.string().min(1).max(120).optional(),
  timezone: z.string().min(1).max(80).optional(),
  name: z.string().min(1).max(120),
  email: z.string().email(),
  password: z.string().min(10).max(200),
  signIn: z.boolean().optional(),
});

function secretsMatch(provided: string, expected: string) {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  try {
    if (!rateLimit(`setup:${clientIp(req)}`, 5)) throw errors.rateLimited();
    const expected = process.env.SETUP_SECRET || "";
    if (!expected) throw errors.unauthorized("SETUP_SECRET is not configured");
    const header = req.headers.get("x-setup-secret") || "";
    if (!secretsMatch(header, expected)) throw errors.unauthorized("Invalid setup secret");

    const existing = await prisma.user.count();
    if (existing > 0) throw errors.conflict("Setup has already been completed");

    const body = schema.parse(await readJson(req));
    const org = await ensureProductionBootstrap({
      organizationName: body.organizationName,
      timezone: body.timezone,
    });
    const ownerRole = await prisma.role.findUnique({
      where: { organizationId_key: { organizationId: org.id, key: ROLE_KEYS.owner } },
    });
    if (!ownerRole) throw errors.server("Owner role is missing");

    const user = await prisma.user.create({
      data: {
        organizationId: org.id,
        name: body.name,
        email: body.email.trim().toLowerCase(),
        passwordHash: await hashPassword(body.password),
        roleId: ownerRole.id,
        status: "active",
      },
    });
    if (body.signIn !== false) await setSessionCookie(user.id);
    return json({ ok: true, organizationId: org.id, userId: user.id, email: user.email });
  } catch (e) {
    return handleError(e);
  }
}
