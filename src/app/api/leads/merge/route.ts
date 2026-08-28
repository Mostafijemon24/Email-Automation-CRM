import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { mergeLeads } from "@/lib/services/leads";

export async function POST(req: NextRequest) {
  return api(req, async (user) => {
    const body = z.object({ targetId: z.string(), sourceId: z.string() }).parse(await readJson(req));
    return json(await mergeLeads(user, body.targetId, body.sourceId));
  });
}
