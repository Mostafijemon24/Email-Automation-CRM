import { after, NextRequest } from "next/server";
import { handleError, json, readJson } from "@/lib/http";
import { errors } from "@/lib/errors";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { extractHubCredential, hubDashboardKey, hubKeyMatches } from "@/lib/hub-auth";
import { ingestHubLead } from "@/lib/services/hub-ingest";
import { parseHubLeadPayload } from "@/lib/hub-payload";
import { buildLeadWebhookPayload, dispatchOutgoingWebhooks } from "@/lib/services/outgoing-webhooks";
import { logError } from "@/lib/log";

export async function POST(req: NextRequest) {
  try {
    if (!rateLimit(`hub-ingest-ip:${clientIp(req)}`, 120)) throw errors.rateLimited();
    const expected = hubDashboardKey();
    if (!expected) throw errors.unauthorized("Unauthorized");
    const body = await readJson<Record<string, unknown>>(req);
    const provided = extractHubCredential(req, body);
    if (!hubKeyMatches(provided, expected)) throw errors.unauthorized("Unauthorized");

    const result = await ingestHubLead(body);

    if (result.status === 201 && "lead" in result.body && result.body.lead) {
      const parsed = parseHubLeadPayload(body);
      const payload = buildLeadWebhookPayload({
        siteUrl: parsed.siteUrl,
        formName: parsed.formName,
        fields: {
          name: parsed.name,
          email: parsed.email,
          phone: parsed.phone,
          message: parsed.message,
          source: parsed.source,
          category: parsed.category,
        },
        lead: result.body.lead,
        occurredAt: parsed.timestamp || result.body.lead.createdAt,
      });
      after(() =>
        dispatchOutgoingWebhooks({
          organizationId: result.organizationId,
          leadId: result.body.lead.id,
          payload,
        }).catch((e) => logError(e, { code: "webhook_dispatch", organizationId: result.organizationId })),
      );
    }

    return json(result.body, result.status);
  } catch (e) {
    return handleError(e);
  }
}
