import { NextRequest } from "next/server";
import { z } from "zod";
import { handleError, json, readJson } from "@/lib/http";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { errors } from "@/lib/errors";
import { registerOwner } from "@/lib/services/register";

const schema = z.object({
  name: z.string().min(1).max(120),
  email: z.string().email(),
  password: z.string().min(10).max(200),
  confirmPassword: z.string().min(10).max(200),
  organizationName: z.string().min(1).max(120),
  acceptTerms: z.boolean(),
  timezone: z.string().max(80).optional(),
});

export async function POST(req: NextRequest) {
  try {
    if (!rateLimit(`register:${clientIp(req)}`, 5)) throw errors.rateLimited();
    const body = schema.parse(await readJson(req));
    return json(await registerOwner(body), 201);
  } catch (e) {
    return handleError(e);
  }
}
