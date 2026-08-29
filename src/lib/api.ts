import { NextRequest } from "next/server";
import { requireSession, type SessionUser } from "./auth";
import { handleError } from "./http";
import { errors } from "./errors";
import { rateLimit, clientIp } from "./rate-limit";

export async function api(
  req: NextRequest,
  handler: (user: SessionUser, req: NextRequest) => Promise<Response>,
) {
  try {
    if (!rateLimit(`api:${clientIp(req)}`, 300)) throw errors.rateLimited();
    const user = await requireSession(req);
    return await handler(user, req);
  } catch (err) {
    return handleError(err);
  }
}
