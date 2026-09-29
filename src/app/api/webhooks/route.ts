import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { errors } from "@/lib/errors";
import {
  createWebhook,
  deleteWebhook,
  listWebhooks,
  sendTestWebhook,
  updateWebhook,
} from "@/lib/services/outgoing-webhooks";

export async function GET(req: NextRequest) {
  return api(req, async (user) => json(await listWebhooks(user)));
}

export async function POST(req: NextRequest) {
  return api(req, async (user) => {
    const body = z
      .object({
        name: z.string().min(1).max(120).optional(),
        url: z.string().min(1).max(2000).optional(),
        id: z.string().optional(),
        sendTest: z.boolean().optional(),
      })
      .parse(await readJson(req));
    if (body.sendTest && body.id) return json(await sendTestWebhook(user, body.id));
    if (!body.name || !body.url) throw errors.validation("Name and webhook URL are required");
    return json(await createWebhook(user, { name: body.name, url: body.url }), 201);
  });
}

export async function PATCH(req: NextRequest) {
  return api(req, async (user) => {
    const body = z
      .object({
        id: z.string().min(1),
        name: z.string().min(1).max(120).optional(),
        url: z.string().min(1).max(2000).optional(),
        isActive: z.boolean().optional(),
      })
      .parse(await readJson(req));
    return json(await updateWebhook(user, body.id, body));
  });
}

export async function DELETE(req: NextRequest) {
  return api(req, async (user) => {
    const url = new URL(req.url);
    const fromQuery = url.searchParams.get("id");
    const body = z.object({ id: z.string().optional() }).parse(await readJson(req).catch(() => ({})));
    const id = fromQuery || body.id;
    if (!id) throw errors.validation("id is required");
    return json(await deleteWebhook(user, id));
  });
}
