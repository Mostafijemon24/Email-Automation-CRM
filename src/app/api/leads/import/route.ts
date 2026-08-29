import { NextRequest } from "next/server";
import { z } from "zod";
import { api } from "@/lib/api";
import { json, readJson } from "@/lib/http";
import { analyzeImport, confirmImport, listImports, previewImport, type ColumnMap } from "@/lib/services/import";
import { errors } from "@/lib/errors";
import { rateLimit, clientIp } from "@/lib/rate-limit";

const mapSchema = z.record(z.string(), z.enum(["name", "first", "last", "email", "phone", "category", "source", "message", "status", "assignedStaff", "skip"]));

export async function GET(req: NextRequest) {
  return api(req, async (user) => json({ jobs: await listImports(user) }));
}

export async function POST(req: NextRequest) {
  return api(req, async (user) => {
    if (!rateLimit(`import:${user.organizationId}:${clientIp(req)}`, 8)) throw errors.rateLimited();
    const ct = req.headers.get("content-type") || "";
    if (ct.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      const stage = String(form.get("stage") || "analyze");
      if (!(file instanceof File)) throw errors.validation("Choose a CSV file");
      const text = await file.text();
      if (stage === "analyze") return json(await analyzeImport(user, file.name, text));
      const mapping = JSON.parse(String(form.get("mapping") || "{}")) as ColumnMap;
      mapSchema.parse(mapping);
      if (stage === "preview") return json(await previewImport(user, text, mapping));
      const duplicateMode = String(form.get("duplicateMode") || "skip") === "create" ? "create" : "skip";
      return json(await confirmImport(user, file.name, text, mapping, duplicateMode), 201);
    }
    const body = z
      .object({
        stage: z.enum(["analyze", "preview", "confirm"]),
        filename: z.string().optional(),
        csv: z.string().min(1),
        mapping: mapSchema.optional(),
        duplicateMode: z.enum(["skip", "create"]).optional(),
        defaultSourceId: z.string().optional(),
        defaultCategoryId: z.string().optional(),
        defaultStaffId: z.string().optional(),
      })
      .parse(await readJson(req));
    if (body.stage === "analyze") return json(await analyzeImport(user, body.filename || "leads.csv", body.csv));
    if (!body.mapping) throw errors.validation("Column mapping is required");
    if (body.stage === "preview") return json(await previewImport(user, body.csv, body.mapping));
    return json(await confirmImport(user, body.filename || "leads.csv", body.csv, body.mapping, body.duplicateMode || "skip", {
      sourceId: body.defaultSourceId,
      categoryId: body.defaultCategoryId,
      assignedUserId: body.defaultStaffId,
    }), 201);
  });
}
