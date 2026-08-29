import { appUrl } from "../config";
import { metaRedirectUri } from "./config";
import { upsertOauthConnection } from "../services/oauth";
import { createInboundLead } from "../services/inbound";
import { decryptSecret } from "../secret-box";
import { prisma } from "../db";

const GRAPH = "https://graph.facebook.com/v21.0";

export function metaAuthUrl(state: string) {
  const params = new URLSearchParams({
    client_id: process.env.META_APP_ID || "",
    redirect_uri: metaRedirectUri(),
    state,
    response_type: "code",
    scope: [
      "pages_show_list",
      "pages_read_engagement",
      "pages_manage_metadata",
      "pages_manage_ads",
      "leads_retrieval",
      "instagram_basic",
    ].join(","),
  });
  return `https://www.facebook.com/v21.0/dialog/oauth?${params}`;
}

export async function finishMetaOAuth(opts: { code: string; organizationId: string; sourceId: string }) {
  const tokenRes = await fetch(`${GRAPH}/oauth/access_token?` + new URLSearchParams({
    client_id: process.env.META_APP_ID || "",
    client_secret: process.env.META_APP_SECRET || "",
    redirect_uri: metaRedirectUri(),
    code: opts.code,
  }));
  const tokenJson = (await tokenRes.json()) as { access_token?: string; error?: { message?: string } };
  if (!tokenJson.access_token) throw new Error(tokenJson.error?.message || "Facebook did not return a token");
  const meRes = await fetch(`${GRAPH}/me?fields=id,name&access_token=${encodeURIComponent(tokenJson.access_token)}`);
  const me = (await meRes.json()) as { id?: string; name?: string };
  const pagesRes = await fetch(
    `${GRAPH}/me/accounts?fields=id,name,access_token,instagram_business_account&access_token=${encodeURIComponent(tokenJson.access_token)}`,
  );
  const pagesJson = (await pagesRes.json()) as {
    data?: { id: string; name: string; access_token: string; instagram_business_account?: { id: string } }[];
  };
  const pages = pagesJson.data || [];
  const page = pages[0];
  if (!page) throw new Error("No Facebook Page found on this account. Create or grant a Page, then try again.");
  const subscribe = await fetch(`${GRAPH}/${page.id}/subscribed_apps`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      subscribed_fields: "leadgen",
      access_token: page.access_token,
    }),
  });
  const subJson = (await subscribe.json()) as { success?: boolean; error?: { message?: string } };
  if (subJson.error) throw new Error(subJson.error.message || "Could not subscribe this Page for leads");
  await upsertOauthConnection({
    organizationId: opts.organizationId,
    provider: "meta",
    sourceId: opts.sourceId,
    accountId: me.id || "",
    accountName: me.name || "",
    pageId: page.id,
    pageName: page.name,
    accessToken: page.access_token,
    extra: { pages: pages.map((p) => ({ id: p.id, name: p.name, ig: p.instagram_business_account?.id || null })), appUrl: appUrl() },
  });
}

export async function ingestMetaLeadgen(leadgenId: string, pageId: string) {
  const row = await prisma.oauthConnection.findFirst({
    where: { provider: "meta", pageId, status: "connected" },
    orderBy: { updatedAt: "desc" },
  });
  if (!row) return { skipped: true };
  const token = decryptSecret(row.accessTokenEnc);
  const leadRes = await fetch(`${GRAPH}/${leadgenId}?access_token=${encodeURIComponent(token)}`);
  const leadJson = (await leadRes.json()) as {
    field_data?: { name: string; values: string[] }[];
    error?: { message?: string };
  };
  if (leadJson.error) throw new Error(leadJson.error.message);
  const fields = new Map<string, string>();
  for (const f of leadJson.field_data || []) {
    fields.set(f.name.toLowerCase(), (f.values || []).filter(Boolean).join(" ").trim());
  }
  const first = fields.get("first_name") || "";
  const last = fields.get("last_name") || "";
  const name = fields.get("full_name") || fields.get("name") || `${first} ${last}`.trim() || "Facebook lead";
  const email = fields.get("email") || "";
  const phone = fields.get("phone_number") || fields.get("phone") || fields.get("mobile_number") || "";
  const message = fields.get("message") || fields.get("comments") || "";
  await createInboundLead({
    organizationId: row.organizationId,
    name,
    email: email || null,
    phone: phone || null,
    message: message || `Facebook Lead Ads · ${row.pageName || pageId}`,
    sourceId: row.sourceId,
    idempotencyKey: `meta:${leadgenId}`,
    actorLabel: `Facebook · ${row.pageName || "Page"}`,
  });
  return { skipped: false };
}
