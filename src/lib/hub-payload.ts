function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  return {};
}

function str(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export function parseHubLeadPayload(body: Record<string, unknown>) {
  const fields = asRecord(body.fields || body.leadFields || body.lead);
  const pick = (...keys: string[]) => {
    for (const k of keys) {
      const v = str(body[k]) || str(fields[k]) || str(fields[k.replace(/([A-Z])/g, "_$1").toLowerCase()]);
      if (v) return v;
    }
    return "";
  };
  const name = pick("name", "fullName", "full_name") || pick("email") || "Website lead";
  return {
    siteUrl: pick("siteUrl", "site_url", "url", "website", "origin"),
    formName: pick("formName", "form_name", "form"),
    name,
    email: pick("email"),
    phone: pick("phone", "mobile"),
    message: pick("message", "notes", "comment"),
    source: pick("source"),
    category: pick("category"),
    timestamp: pick("timestamp", "submittedAt", "createdAt"),
  };
}
