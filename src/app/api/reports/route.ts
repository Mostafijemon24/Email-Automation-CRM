import { NextRequest } from "next/server";
import { api } from "@/lib/api";
import { json } from "@/lib/http";
import { requirePermission } from "@/lib/auth";
import { dashboardMetrics } from "@/lib/services/analytics";

export async function GET(req: NextRequest) {
  return api(req, async (user) => {
    requirePermission(user, "reports.view");
    const sp = req.nextUrl.searchParams;
    const from = sp.get("from") ? new Date(sp.get("from")!) : undefined;
    const to = sp.get("to") ? new Date(sp.get("to")!) : undefined;
    return json(await dashboardMetrics(user, { from, to }));
  });
}
