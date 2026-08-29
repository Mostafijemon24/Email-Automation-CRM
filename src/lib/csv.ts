const FORMULA_PREFIX = /^[=+\-@\t\r]/;

export function sanitizeCsvCell(value: string) {
  const v = value.replace(/\0/g, "");
  if (FORMULA_PREFIX.test(v)) return `'${v}`;
  return v;
}

export function parseCsv(text: string): { headers: string[]; rows: string[][] } {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === ",") {
      row.push(cell);
      cell = "";
      continue;
    }
    if (ch === "\n") {
      if (cell.endsWith("\r")) cell = cell.slice(0, -1);
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }
    cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const nonempty = rows.filter((r) => r.some((c) => c.trim()));
  if (!nonempty.length) return { headers: [], rows: [] };
  const headers = nonempty[0].map((h) => h.trim());
  return { headers, rows: nonempty.slice(1) };
}

export const IMPORT_FIELDS = [
  "name",
  "first",
  "last",
  "email",
  "phone",
  "category",
  "source",
  "message",
  "status",
  "assignedStaff",
  "skip",
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number];

export function suggestMapping(headers: string[]): Record<string, ImportField> {
  const map: Record<string, ImportField> = {};
  for (const h of headers) {
    const n = h.toLowerCase().replace(/[^a-z0-9]+/g, "");
    if (["name", "fullname", "leadname", "contact"].includes(n)) map[h] = "name";
    else if (["firstname", "first", "givenname"].includes(n)) map[h] = "first";
    else if (["lastname", "last", "surname", "familyname"].includes(n)) map[h] = "last";
    else if (["email", "emailaddress", "mail"].includes(n)) map[h] = "email";
    else if (["phone", "mobile", "tel", "telephone", "phonenumber"].includes(n)) map[h] = "phone";
    else if (["category", "service", "interest"].includes(n)) map[h] = "category";
    else if (["source", "leadsource", "origin"].includes(n)) map[h] = "source";
    else if (["message", "notes", "comment", "inquiry"].includes(n)) map[h] = "message";
    else if (["status"].includes(n)) map[h] = "status";
    else if (["staff", "assigned", "assignee", "owner", "agent"].includes(n)) map[h] = "assignedStaff";
    else map[h] = "skip";
  }
  return map;
}
