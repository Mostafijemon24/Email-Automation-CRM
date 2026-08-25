import { NextRequest } from "next/server";
import { api } from "@/lib/api";
import { json } from "@/lib/http";
import { dashboardMetrics } from "@/lib/services/analytics";

export async function GET(req: NextRequest) {
  return api(req, async (user) => json(await dashboardMetrics(user)));
}
