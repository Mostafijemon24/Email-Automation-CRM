import { NextRequest, NextResponse } from "next/server";
import { readOAuthState, oauthReturnUrl } from "@/lib/oauth/config";
import { finishMetaOAuth } from "@/lib/oauth/meta";
import { logError } from "@/lib/log";

export async function GET(req: NextRequest) {
  const err = req.nextUrl.searchParams.get("error_description") || req.nextUrl.searchParams.get("error");
  if (err) return NextResponse.redirect(oauthReturnUrl(false, err));
  const code = req.nextUrl.searchParams.get("code") || "";
  const state = await readOAuthState(req.nextUrl.searchParams.get("state") || "");
  if (!code || !state || state.provider !== "meta") {
    return NextResponse.redirect(oauthReturnUrl(false, "Invalid Facebook reply"));
  }
  try {
    await finishMetaOAuth({ code, organizationId: state.orgId, sourceId: state.sourceId });
    return NextResponse.redirect(oauthReturnUrl(true));
  } catch (e) {
    logError(e, { code: "oauth_meta" });
    return NextResponse.redirect(oauthReturnUrl(false, (e as Error).message));
  }
}
