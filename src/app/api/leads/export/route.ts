import { NextRequest } from "next/server";
import { api } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { listLeads } from "@/lib/services/leads";
import { sanitizeCsvCell } from "@/lib/csv";

function csvLine(cells: string[]) {
  return cells
    .map((v) => `"${sanitizeCsvCell(String(v ?? "")).replace(/"/g, '""')}"`)
    .join(",");
}

export async function GET(req: NextRequest) {
  return api(req, async (user) => {
    requirePermission(user, "leads.export");
    const sp = req.nextUrl.searchParams;
    const result = await listLeads(user, {
      search: sp.get("search") || undefined,
      status: sp.get("status") || undefined,
      staff: sp.get("staff") || undefined,
      category: sp.get("category") || undefined,
      source: sp.get("source") || undefined,
      website: sp.get("website") || undefined,
      priority: sp.get("priority") || undefined,
      flag: sp.get("flag") || undefined,
      date: sp.get("date") || undefined,
      cfId: sp.get("cfId") || undefined,
      cfValue: sp.get("cfValue") || undefined,
      sortCol: sp.get("sortCol") || "created",
      sortDir: sp.get("sortDir") || "desc",
      page: 1,
      pageSize: 5000,
      cap: 5000,
    });
    const header = ["Lead ID", "Name", "Phone", "Email", "Website", "Form", "Category", "Source", "Status", "Assigned", "Created"];
    const lines = [
      csvLine(header),
      ...result.data.map((l) =>
        csvLine([
          l.publicId,
          l.name,
          l.phone || "",
          l.email || "",
          l.website?.name || "",
          l.form?.name || "",
          l.category?.name || "",
          l.source?.name || "",
          l.status.name,
          l.assignee?.name || "",
          l.createdAt,
        ]),
      ),
    ];
    const body = `\uFEFF${lines.join("\r\n")}\r\n`;
    return new Response(body, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="cadence-leads.csv"`,
        "Cache-Control": "no-store",
      },
    });
  });
}
