import { SignJWT, jwtVerify } from "jose";
import { appUrl } from "../config";

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error("AUTH_SECRET must be set (16+ chars)");
  return new TextEncoder().encode(s);
}

export type OAuthState = {
  orgId: string;
  userId: string;
  sourceId: string;
  provider: "meta" | "google";
};

export async function signOAuthState(data: OAuthState) {
  return new SignJWT(data)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("20m")
    .sign(secret());
}

export async function readOAuthState(token: string): Promise<OAuthState | null> {
  try {
    const { payload } = await jwtVerify(token, secret());
    if (payload.orgId && payload.userId && payload.sourceId && (payload.provider === "meta" || payload.provider === "google")) {
      return payload as unknown as OAuthState;
    }
    return null;
  } catch {
    return null;
  }
}

export function metaConfigured() {
  return Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET);
}

export function googleConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function metaRedirectUri() {
  return `${appUrl()}/api/oauth/meta/callback`;
}

export function googleRedirectUri() {
  return `${appUrl()}/api/oauth/google/callback`;
}

export function oauthReturnUrl(ok: boolean, extra?: string) {
  const q = new URLSearchParams({ setup: "sources", oauth: ok ? "connected" : "error" });
  if (extra) q.set("reason", extra.slice(0, 80));
  return `${appUrl()}/?${q.toString()}`;
}
