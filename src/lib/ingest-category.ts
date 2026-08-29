export type IngestCategory = { id: string; name: string; websiteName: string | null; active: boolean };

/** Resolve the category for an ingested lead. Never fall back to an unrelated first category. */
export function resolveCategoryMatch(
  categories: IngestCategory[],
  requested: string | undefined,
  websiteName: string,
): { existing: IngestCategory | null; createName: string | null } {
  const wanted = requested?.trim();
  if (wanted) {
    const q = wanted.toLowerCase();
    const exact = categories.find((c) => c.name.toLowerCase() === q);
    if (exact) return { existing: exact, createName: null };
    return { existing: null, createName: wanted.slice(0, 80) };
  }
  const site = websiteName.trim().toLowerCase();
  const bySite = categories.find(
    (c) => c.active && c.websiteName && c.websiteName.toLowerCase() === site,
  );
  return { existing: bySite || null, createName: null };
}
