import { googleRedirectUri } from "./config";
import { upsertOauthConnection } from "../services/oauth";

export function googleAuthUrl(state: string) {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID || "",
    redirect_uri: googleRedirectUri(),
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    scope: [
      "openid",
      "email",
      "profile",
      ...(process.env.GOOGLE_ADS_DEVELOPER_TOKEN ? ["https://www.googleapis.com/auth/adwords"] : []),
    ].join(" "),
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

export async function finishGoogleOAuth(opts: { code: string; organizationId: string; sourceId: string }) {
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: opts.code,
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      redirect_uri: googleRedirectUri(),
      grant_type: "authorization_code",
    }),
  });
  const tokenJson = (await tokenRes.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!tokenJson.access_token) {
    throw new Error(tokenJson.error_description || tokenJson.error || "Google did not return a token");
  }
  const meRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  const me = (await meRes.json()) as { id?: string; email?: string; name?: string };
  const expires = tokenJson.expires_in ? new Date(Date.now() + tokenJson.expires_in * 1000) : null;
  await upsertOauthConnection({
    organizationId: opts.organizationId,
    provider: "google",
    sourceId: opts.sourceId,
    accountId: me.id || me.email || "",
    accountName: me.name || me.email || "Google account",
    accessToken: tokenJson.access_token,
    refreshToken: tokenJson.refresh_token,
    tokenExpiresAt: expires,
    extra: { email: me.email || "" },
  });
}
