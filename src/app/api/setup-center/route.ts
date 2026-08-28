import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { completeSetup, sendTestLead, setupProgress } from "@/lib/services/setup-center";

export async function GET(req: NextRequest) {
  return api(req, async (user) => json(await setupProgress(user)));
}

export async function POST(req: NextRequest) {
  return api(req, async (user) => {
    const body = z.object({ action: z.enum(["complete", "test-lead"]) }).parse(await readJson(req));
    if (body.action === "test-lead") return json(await sendTestLead(user), 201);
    return json(await completeSetup(user));
  });
}
