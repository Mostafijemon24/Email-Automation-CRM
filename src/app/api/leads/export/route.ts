import { NextRequest } from "next/server";
import { api } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { listLeads } from "@/lib/services/leads";

export async function GET(req: NextRequest) {
  return api(req, async (user) => {
    requirePermission(user, "leads.export");
    const sp = req.nextUrl.searchParams;
    const result = await listLeads(user, {
      search: sp.get("search") || undefined,
      status: sp.get("status") || undefined,
      staff: sp.get("staff") || undefined,
      category: sp.get("category") || undefined,
      flag: sp.get("flag") || undefined,
      page: 1,
      pageSize: 5000,
    });
    const header = ["Lead ID", "Name", "Phone", "Email", "Category", "Source", "Status", "Assigned", "Created"];
    const lines = [header.join(",")];
    for (const l of result.data) {
      const row = [
        l.publicId,
        l.name,
        l.phone || "",
        l.email || "",
        l.category?.name || "",
        l.source?.name || "",
        l.status.name,
        l.assignee?.name || "",
        l.createdAt,
      ].map((v) => `"${String(v).replace(/"/g, '""')}"`);
      lines.push(row.join(","));
    }
    return new Response(lines.join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": "attachment; filename=leads.csv",
      },
    });
  });
}
