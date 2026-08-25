import { NextRequest } from "next/server";
import { api } from "@/lib/api";
import { json } from "@/lib/http";
import { requirePermission } from "@/lib/auth";
import { dashboardMetrics } from "@/lib/services/analytics";

export async function GET(req: NextRequest) {
  return api(req, async (user) => {
    requirePermission(user, "reports.view");
    return json(await dashboardMetrics(user));
  });
}
