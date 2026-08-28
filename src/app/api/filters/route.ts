import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { deleteFilter, saveFilter } from "@/lib/services/meta";

export async function POST(req: NextRequest) {
  return api(req, async (user) => {
    const body = z
      .object({
        name: z.string().min(1),
        flag: z.string().optional(),
        query: z.record(z.string(), z.string()),
      })
      .parse(await readJson(req));
    return json(await saveFilter(user, body), 201);
  });
}

export async function DELETE(req: NextRequest) {
  return api(req, async (user) => {
    const id = req.nextUrl.searchParams.get("id");
    const body = id ? { id } : z.object({ id: z.string() }).parse(await readJson(req));
    return json(await deleteFilter(user, body.id));
  });
}
