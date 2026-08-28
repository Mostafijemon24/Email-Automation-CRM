import { NextRequest } from "next/server";
import { z } from "zod";
import { handleError, json, readJson } from "@/lib/http";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { errors } from "@/lib/errors";
import { setSessionCookie } from "@/lib/auth";
import { verifyRegistrationOtp } from "@/lib/services/register";

const schema = z.object({
  email: z.string().email(),
  code: z.string().min(4).max(12),
});

export async function POST(req: NextRequest) {
  try {
    if (!rateLimit(`otp:${clientIp(req)}`, 10)) throw errors.rateLimited("Too many attempts");
    const { email, code } = schema.parse(await readJson(req));
    const user = await verifyRegistrationOtp(email, code);
    await setSessionCookie(user.id);
    return json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
