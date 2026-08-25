import { NextRequest } from "next/server";
import { api } from "@/lib/api";
import { json } from "@/lib/http";
import { queueLeads } from "@/lib/services/followups";

export async function GET(req: NextRequest) {
  return api(req, async (user) => json(await queueLeads(user)));
}
