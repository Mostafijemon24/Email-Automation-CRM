import { NextRequest } from "next/server";
import { z } from "zod";
import { handleError, json, readJson } from "@/lib/http";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { errors } from "@/lib/errors";
import { resendRegistrationOtp } from "@/lib/services/register";

const schema = z.object({ email: z.string().email() });

export async function POST(req: NextRequest) {
  try {
    if (!rateLimit(`otp-resend:${clientIp(req)}`, 5)) throw errors.rateLimited();
    const { email } = schema.parse(await readJson(req));
    return json(await resendRegistrationOtp(email));
  } catch (e) {
    return handleError(e);
  }
}
