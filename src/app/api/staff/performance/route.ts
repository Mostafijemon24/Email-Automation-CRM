import { NextRequest } from "next/server";
import { api } from "@/lib/api";
import { json } from "@/lib/http";
import { requirePermission } from "@/lib/auth";
import { staffPerformance } from "@/lib/services/analytics";

export async function GET(req: NextRequest) {
  return api(req, async (user) => {
    requirePermission(user, "reports.staff_performance");
    return json({ staff: await staffPerformance(user) });
  });
}
