import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { disconnectOauth, listOauthConnections, oauthPlatformStatus } from "@/lib/services/oauth";

export async function GET(req: NextRequest) {
  return api(req, async (user) => {
    return json({
      ...oauthPlatformStatus(),
      connections: await listOauthConnections(user),
    });
  });
}

export async function POST(req: NextRequest) {
  return api(req, async (user) => {
    const body = z
      .object({ action: z.literal("disconnect"), provider: z.string(), sourceId: z.string() })
      .parse(await readJson(req));
    return json(await disconnectOauth(user, body.provider, body.sourceId));
  });
}
