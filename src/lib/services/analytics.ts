import { prisma } from "../db";
import type { SessionUser } from "../auth";
import { canViewAllLeads } from "../auth";
import { leadScopeWhere } from "../tenant";
import { serializeLead } from "./leads";
import { displayRole } from "../permissions";

function pct(n: number, d: number) {
  return d ? Math.round((n / d) * 100) : 0;
}

export async function dashboardMetrics(user: SessionUser) {
  const where = leadScopeWhere(user);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startWeek = new Date(startToday);
  startWeek.setDate(startWeek.getDate() - startWeek.getDay());
  const startMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const all = await prisma.lead.findMany({
    where,
    include: {
      status: true,
      category: true,
      source: true,
      website: true,
      assignedUser: { include: { role: true } },
      followUps: { select: { id: true } },
      conversion: true,
      appointments: { take: 1, orderBy: { scheduledAt: "desc" } },
    },
  });

  const cnt = (fn: (l: (typeof all)[0]) => boolean) => all.filter(fn).length;
  const total = all.length;
  const converted = cnt((l) => l.status.key === "converted");
  const contacted = cnt((l) => l.status.key !== "new");
  const overdue = cnt((l) => !!(l.nextFollowUpAt && l.nextFollowUpAt < now && !l.status.isTerminal));
  const dueToday = cnt(
    (l) =>
      !!(
        l.nextFollowUpAt &&
        l.nextFollowUpAt >= startToday &&
        l.nextFollowUpAt < new Date(startToday.getTime() + 86400000) &&
        !l.status.isTerminal
      ),
  );
  const appointments = cnt((l) => l.status.key === "appointment" || l.appointments.length > 0);
  const newLeads = cnt((l) => l.status.key === "new");
  const today = cnt((l) => l.createdAt >= startToday);
  const week = cnt((l) => l.createdAt >= startWeek);
  const month = cnt((l) => l.createdAt >= startMonth);
  const interested = cnt((l) => ["interested", "appointment", "converted"].includes(l.status.key));
  const apptFunnel = cnt((l) => ["appointment", "converted"].includes(l.status.key));
  const notConverted = cnt((l) => l.status.key === "notconv");
  const closed = cnt((l) => l.status.key === "closed");
  const followPending = cnt((l) => l.status.key === "followup" || (!!l.nextFollowUpAt && !l.status.isTerminal));

  const trend = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(startToday);
    d.setDate(d.getDate() - i);
    const next = new Date(d.getTime() + 86400000);
    const c = all.filter((l) => l.createdAt >= d && l.createdAt < next).length;
    trend.push({ date: d.toISOString(), label: String(d.getDate()), value: c });
  }
  const maxc = Math.max(...trend.map((t) => t.value), 1);

  const srcMap = new Map<string, { name: string; leads: number; conv: number; appts: number }>();
  all.forEach((l) => {
    const name = l.source?.name || "Unknown";
    const cur = srcMap.get(name) || { name, leads: 0, conv: 0, appts: 0 };
    cur.leads++;
    if (l.status.key === "converted") cur.conv++;
    if (l.appointments.length) cur.appts++;
    srcMap.set(name, cur);
  });
  const sourceRows = [...srcMap.values()]
    .sort((a, b) => b.leads - a.leads)
    .map((s) => ({ ...s, cr: pct(s.conv, s.leads), rate: pct(s.conv, s.leads) }));
  const maxsrc = Math.max(...sourceRows.map((s) => s.leads), 1);

  const catMap = new Map<
    string,
    { name: string; color: string; leads: number; conv: number; appts: number }
  >();
  all.forEach((l) => {
    if (!l.category) return;
    const cur = catMap.get(l.category.id) || {
      name: l.category.name,
      color: l.category.color,
      leads: 0,
      conv: 0,
      appts: 0,
    };
    cur.leads++;
    if (l.status.key === "converted") cur.conv++;
    if (l.appointments.length) cur.appts++;
    catMap.set(l.category.id, cur);
  });
  const categoryRows = [...catMap.values()]
    .sort((a, b) => b.leads - a.leads)
    .map((c) => ({ ...c, cr: pct(c.conv, c.leads), rate: pct(c.conv, c.leads) }));

  const staff = await staffPerformance(user);

  const attention = all
    .filter((l) => l.nextFollowUpAt && l.nextFollowUpAt < now && !l.status.isTerminal)
    .slice(0, 8)
    .map(serializeLead);

  const recent = await prisma.activity.findMany({
    where: { organizationId: user.organizationId, ...(canViewAllLeads(user) ? {} : { actorId: user.id }) },
    orderBy: { createdAt: "desc" },
    take: 12,
    include: { lead: { select: { name: true } } },
  });

  const revenue = all.filter((l) => l.conversion).reduce((a, l) => a + (l.conversion?.value || 0), 0);

  return {
    counts: {
      total,
      newLeads,
      today,
      week,
      month,
      contacted,
      followPending,
      overdue,
      dueToday,
      appointments,
      converted,
      notConverted,
      closed,
    },
    rates: {
      contact: pct(contacted, total),
      appointment: pct(appointments, total),
      conversion: pct(converted, total),
      avgRevenue: converted ? Math.round(revenue / converted) : 0,
    },
    funnel: [
      { name: "Leads", count: total, pct: 100 },
      { name: "Contacted", count: contacted, pct: pct(contacted, total) },
      { name: "Interested", count: interested, pct: pct(interested, total) },
      { name: "Appointments", count: apptFunnel, pct: pct(apptFunnel, total) },
      { name: "Converted", count: converted, pct: pct(converted, total) },
    ],
    leadsTrend: trend.map((t) => ({ ...t, h: Math.round((t.value / maxc) * 100) })),
    leadsTrendTotal: trend.reduce((a, b) => a + b.value, 0),
    sourceRows: sourceRows.slice(0, 8).map((s) => ({ ...s, width: Math.round((s.leads / maxsrc) * 100) })),
    categoryRows: categoryRows.slice(0, 8),
    sourceReport: sourceRows,
    categoryReport: categoryRows,
    staff,
    attention,
    recentActivity: recent.map((r) => ({
      actor: r.actorName,
      title: r.title,
      lead: r.lead?.name,
      type: r.type,
      when: r.createdAt.toISOString(),
      text: r.title,
    })),
  };
}

export async function staffPerformance(user: SessionUser) {
  const staff = await prisma.user.findMany({
    where: { organizationId: user.organizationId, status: "active", role: { key: { not: "owner" } } },
    include: { role: true },
  });
  const now = new Date();
  const results = await Promise.all(
    staff.map(async (u) => {
      const ls = await prisma.lead.findMany({
        where: { organizationId: user.organizationId, assignedUserId: u.id, archivedAt: null },
        include: { status: true, followUps: true, conversion: true, appointments: true },
      });
      const assigned = ls.length;
      const contacted = ls.filter((l) => l.status.key !== "new").length;
      const followups = ls.reduce((a, l) => a + l.followUps.length, 0);
      const appointments = ls.filter((l) => l.appointments.length > 0).length;
      const converted = ls.filter((l) => l.status.key === "converted").length;
      const pending = ls.filter((l) => !l.status.isTerminal).length;
      const overdue = ls.filter(
        (l) => l.nextFollowUpAt && l.nextFollowUpAt < now && !l.status.isTerminal,
      ).length;
      return {
        id: u.id,
        name: u.name,
        role: displayRole(u.email, u.role.key, u.role.name),
        color: u.color,
        email: u.email,
        assigned,
        contacted,
        followups,
        appointments,
        converted,
        pending,
        overdue,
        cr: pct(converted, assigned),
      };
    }),
  );
  return results.sort((a, b) => b.cr - a.cr);
}
