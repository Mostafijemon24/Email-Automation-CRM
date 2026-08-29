import { NextRequest, NextResponse } from "next/server";
import { readOAuthState, oauthReturnUrl } from "@/lib/oauth/config";
import { finishGoogleOAuth } from "@/lib/oauth/google";
import { logError } from "@/lib/log";

export async function GET(req: NextRequest) {
  const err = req.nextUrl.searchParams.get("error_description") || req.nextUrl.searchParams.get("error");
  if (err) return NextResponse.redirect(oauthReturnUrl(false, err));
  const code = req.nextUrl.searchParams.get("code") || "";
  const state = await readOAuthState(req.nextUrl.searchParams.get("state") || "");
  if (!code || !state || state.provider !== "google") {
    return NextResponse.redirect(oauthReturnUrl(false, "Invalid Google reply"));
  }
  try {
    await finishGoogleOAuth({ code, organizationId: state.orgId, sourceId: state.sourceId });
    return NextResponse.redirect(oauthReturnUrl(true));
  } catch (e) {
    logError(e, { code: "oauth_google" });
    return NextResponse.redirect(oauthReturnUrl(false, (e as Error).message));
  }
}
