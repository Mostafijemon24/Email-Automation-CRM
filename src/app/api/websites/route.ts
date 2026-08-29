import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { createWebsite, listWebsites } from "@/lib/services/websites";

export async function GET(req: NextRequest) {
  return api(req, async (user) => json(await listWebsites(user)));
}

export async function POST(req: NextRequest) {
  return api(req, async (user) => {
    const body = z
      .object({
        name: z.string().min(1).max(120),
        domain: z.string().max(200).optional(),
        formName: z.string().max(120).optional(),
        sourceId: z.string().nullable().optional(),
      })
      .parse(await readJson(req));
    return json(await createWebsite(user, body), 201);
  });
}
