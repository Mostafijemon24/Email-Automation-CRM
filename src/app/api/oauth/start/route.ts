import { NextRequest, NextResponse } from "next/server";
import { api } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { googleConfigured, metaConfigured, oauthReturnUrl, signOAuthState } from "@/lib/oauth/config";
import { googleAuthUrl } from "@/lib/oauth/google";
import { metaAuthUrl } from "@/lib/oauth/meta";
import { errors } from "@/lib/errors";

export async function GET(req: NextRequest) {
  return api(req, async (user) => {
    requirePermission(user, "settings.manage");
    const provider = req.nextUrl.searchParams.get("provider");
    const sourceId = req.nextUrl.searchParams.get("sourceId") || "";
    if (!sourceId) throw errors.validation("sourceId is required");
    if (provider !== "google" && provider !== "meta") throw errors.validation("Unknown provider");
    if (provider === "google" && !googleConfigured()) {
      return NextResponse.redirect(oauthReturnUrl(false, "Google is not set on this server"));
    }
    if (provider === "meta" && !metaConfigured()) {
      return NextResponse.redirect(oauthReturnUrl(false, "Facebook is not set on this server"));
    }
    const state = await signOAuthState({
      orgId: user.organizationId,
      userId: user.id,
      sourceId,
      provider,
    });
    return NextResponse.redirect(provider === "google" ? googleAuthUrl(state) : metaAuthUrl(state));
  });
}
