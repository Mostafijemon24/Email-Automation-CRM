import { errors } from "./errors";
import { isProduction } from "./config";

export function isPrivateIp(ip: string): boolean {
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  const h = ip.toLowerCase();
  if (h === "::1" || h === "::" || h.startsWith("fe80:") || h.startsWith("fc") || h.startsWith("fd")) return true;
  if (h.startsWith("::ffff:")) return isPrivateIp(h.slice(7));
  return false;
}

export function hostLooksPrivate(hostname: string): boolean {
  const h = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h === "0.0.0.0") return true;
  return isPrivateIp(h);
}

export function parseWebhookUrl(raw: string): URL {
  const trimmed = raw.trim();
  if (!trimmed) throw errors.validation("Webhook URL is required");
  if (trimmed.length > 2000) throw errors.validation("Webhook URL is too long");
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw errors.validation("Enter a valid http(s) webhook URL");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw errors.validation("Webhook URL must start with https://");
  }
  if (isProduction() && url.protocol !== "https:") {
    throw errors.validation("Production webhooks must use HTTPS");
  }
  if (url.username || url.password) {
    throw errors.validation("Remove credentials from the webhook URL");
  }
  if (isProduction() && hostLooksPrivate(url.hostname)) {
    throw errors.validation("That destination is not allowed");
  }
  return url;
}
