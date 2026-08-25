import { NextRequest } from "next/server";
import { api } from "@/lib/api";
import { json } from "@/lib/http";
import { bootstrap } from "@/lib/services/meta";

export async function GET(req: NextRequest) {
  return api(req, async (user) => json(await bootstrap(user)));
}
