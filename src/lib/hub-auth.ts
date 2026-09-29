import { timingSafeEqual } from "node:crypto";

export function hubDashboardKey() {
  return (process.env.EVONICX_LEAD_DASHBOARD_KEY || "").trim();
}

export function extractHubCredential(req: Request, body: Record<string, unknown>) {
  const header =
    req.headers.get("x-api-key") ||
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
    "";
  const fromBody = [body.dashboardKey, body.apiKey, body.key].find((v) => typeof v === "string" && v.trim());
  return (header || String(fromBody || "")).trim();
}

export function hubKeyMatches(provided: string, expected: string) {
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
