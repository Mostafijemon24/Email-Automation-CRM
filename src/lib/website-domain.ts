export function normalizeWebsiteDomain(input: string): string {
  const raw = input.trim();
  if (!raw || raw === "*") return "*";
  let host = raw.replace(/^https?:\/\//i, "").split("/")[0] || "";
  host = host.replace(/^www\./i, "").toLowerCase();
  return host || "*";
}
