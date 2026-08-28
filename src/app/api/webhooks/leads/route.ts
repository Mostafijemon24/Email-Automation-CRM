import { NextRequest } from "next/server";
import { handleError, json, readJson } from "@/lib/http";
import { ingestLead } from "@/lib/services/ingest";
import { errors } from "@/lib/errors";
import { rateLimit, clientIp } from "@/lib/rate-limit";

/** Same intake as /api/ingest/leads. Tenant is the API key, never a client org id. */
export async function POST(req: NextRequest) {
  try {
    if (!rateLimit(`webhook-ip:${clientIp(req)}`, 120)) throw errors.rateLimited();
    const apiKey =
      req.headers.get("x-api-key") ||
      req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
      "";
    const idem = req.headers.get("idempotency-key");
    const body = await readJson<Record<string, unknown>>(req);
    const result = await ingestLead(apiKey, idem, body, req.headers.get("origin"));
    return json(result.body, result.status);
  } catch (e) {
    return handleError(e);
  }
}
