import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { handleError, json } from "@/lib/http";
import { ingestMetaLeadgen } from "@/lib/oauth/meta";
import { logError } from "@/lib/log";

function verifyMetaSignature(raw: string, header: string | null) {
  const secret = process.env.META_APP_SECRET || "";
  if (!secret || !header) return false;
  const expected = "sha256=" + crypto.createHmac("sha256", secret).update(raw).digest("hex");
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function GET(req: NextRequest) {
  const mode = req.nextUrl.searchParams.get("hub.mode");
  const token = req.nextUrl.searchParams.get("hub.verify_token");
  const challenge = req.nextUrl.searchParams.get("hub.challenge");
  const expected = process.env.META_WEBHOOK_VERIFY_TOKEN || "";
  if (mode === "subscribe" && expected && token === expected && challenge) {
    return new NextResponse(challenge, { status: 200 });
  }
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

export async function POST(req: NextRequest) {
  try {
    const raw = await req.text();
    if (!verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const body = JSON.parse(raw || "{}") as {
      object?: string;
      entry?: { id?: string; changes?: { field?: string; value?: { leadgen_id?: string; page_id?: string } }[] }[];
    };
    if (body.object !== "page") return json({ ok: true });
    for (const entry of body.entry || []) {
      for (const change of entry.changes || []) {
        if (change.field !== "leadgen") continue;
        const leadgenId = change.value?.leadgen_id;
        const pageId = change.value?.page_id || entry.id || "";
        if (!leadgenId || !pageId) continue;
        await ingestMetaLeadgen(leadgenId, pageId);
      }
    }
    return json({ ok: true });
  } catch (e) {
    logError(e, { code: "meta_webhook" });
    return handleError(e);
  }
}
