import { prisma } from "../db";
import type { SessionUser } from "../auth";
import { can, canViewAllLeads } from "../auth";
import { leadScopeWhere } from "../tenant";
import { serializeLead } from "./leads";
import { displayRole } from "../permissions";
import { orgDayRange, orgMonthRange, orgWeekRange } from "../timezone";

function pct(n: number, d: number) {
  return d ? Math.round((n / d) * 100) : 0;
}

type Range = { from?: Date; to?: Date };

export async function dashboardMetrics(user: SessionUser, range?: Range) {
  const scope = leadScopeWhere(user);
  const where = {
    ...scope,
    ...(range?.from || range?.to
      ? { createdAt: { gte: range?.from, lt: range?.to } }
      : {}),
  };
  const now = new Date();
  const tz = user.timezone;
  const today = orgDayRange(tz, now);
  const week = orgWeekRange(tz, now);
  const month = orgMonthRange(tz, now);

  const [
    total,
    newLeads,
    todayCount,
    weekCount,
    monthCount,
    contacted,
    overdue,
    dueToday,
    converted,
    notConverted,
    closed,
    followPending,
    appointmentStatus,
    withAppointments,
    appointmentsThisWeek,
    interested,
    apptFunnel,
    revenueAgg,
    bySource,
    convBySource,
    apptBySource,
    byCategory,
    convByCategory,
    apptByCategory,
    sources,
    categories,
  ] = await Promise.all([
    prisma.lead.count({ where }),
    prisma.lead.count({ where: { ...where, status: { key: "new" } } }),
    prisma.lead.count({ where: { ...scope, createdAt: { gte: today.start, lt: today.end } } }),
    prisma.lead.count({ where: { ...scope, createdAt: { gte: week.start, lt: week.end } } }),
    prisma.lead.count({ where: { ...scope, createdAt: { gte: month.start, lt: month.end } } }),
    prisma.lead.count({ where: { ...where, NOT: { status: { key: "new" } } } }),
    prisma.lead.count({
      where: { ...scope, nextFollowUpAt: { lt: now }, status: { isTerminal: false } },
    }),
    prisma.lead.count({
      where: {
        ...scope,
        nextFollowUpAt: { gte: today.start, lt: today.end },
        status: { isTerminal: false },
      },
    }),
    prisma.lead.count({ where: { ...where, status: { key: "converted" } } }),
    prisma.lead.count({ where: { ...where, status: { key: "notconv" } } }),
    prisma.lead.count({ where: { ...where, status: { key: "closed" } } }),
    prisma.lead.count({
      where: {
        ...scope,
        status: { isTerminal: false },
        OR: [{ status: { key: "followup" } }, { nextFollowUpAt: { not: null } }],
      },
    }),
    prisma.lead.count({ where: { ...where, status: { key: "appointment" } } }),
    prisma.lead.count({ where: { ...where, appointments: { some: {} } } }),
    prisma.appointment.count({
      where: {
        scheduledAt: { gte: week.start, lt: week.end },
        lead: scope,
      },
    }),
    prisma.lead.count({
      where: { ...where, status: { key: { in: ["interested", "appointment", "converted"] } } },
    }),
    prisma.lead.count({
      where: { ...where, status: { key: { in: ["appointment", "converted"] } } },
    }),
    prisma.conversion.aggregate({
      where: { lead: where },
      _sum: { value: true },
    }),
    prisma.lead.groupBy({ by: ["sourceId"], where, _count: true }),
    prisma.lead.groupBy({
      by: ["sourceId"],
      where: { ...where, status: { key: "converted" } },
      _count: true,
    }),
    prisma.lead.groupBy({
      by: ["sourceId"],
      where: { ...where, appointments: { some: {} } },
      _count: true,
    }),
    prisma.lead.groupBy({ by: ["categoryId"], where, _count: true }),
    prisma.lead.groupBy({
      by: ["categoryId"],
      where: { ...where, status: { key: "converted" } },
      _count: true,
    }),
    prisma.lead.groupBy({
      by: ["categoryId"],
      where: { ...where, appointments: { some: {} } },
      _count: true,
    }),
    prisma.leadSource.findMany({ where: { organizationId: user.organizationId } }),
    prisma.leadCategory.findMany({ where: { organizationId: user.organizationId } }),
  ]);

  const appointments = Math.max(appointmentStatus, withAppointments);
  const revenue = revenueAgg._sum.value || 0;

  const trend = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(today.start.getTime() - i * 86400000);
    const next = new Date(d.getTime() + 86400000);
    const c = await prisma.lead.count({ where: { ...scope, createdAt: { gte: d, lt: next } } });
    const labelParts = orgDayRange(tz, new Date(d.getTime() + 12 * 3600000));
    const label = new Intl.DateTimeFormat("en-US", { timeZone: tz, day: "numeric" }).format(d);
    trend.push({ date: labelParts.start.toISOString(), label, value: c });
  }
  const maxc = Math.max(...trend.map((t) => t.value), 1);

  const srcName = (id: string | null) => sources.find((s) => s.id === id)?.name || "Unknown";
  const convSrc = new Map(convBySource.map((r) => [r.sourceId, r._count]));
  const apptSrc = new Map(apptBySource.map((r) => [r.sourceId, r._count]));
  const sourceRows = bySource
    .map((r) => {
      const leads = r._count;
      const conv = convSrc.get(r.sourceId) || 0;
      const appts = apptSrc.get(r.sourceId) || 0;
      return { name: srcName(r.sourceId), leads, conv, appts, cr: pct(conv, leads), rate: pct(conv, leads) };
    })
    .sort((a, b) => b.leads - a.leads);
  const maxsrc = Math.max(...sourceRows.map((s) => s.leads), 1);

  const catMeta = (id: string | null) => categories.find((c) => c.id === id);
  const convCat = new Map(convByCategory.map((r) => [r.categoryId, r._count]));
  const apptCat = new Map(apptByCategory.map((r) => [r.categoryId, r._count]));
  const categoryRows = byCategory
    .filter((r) => r.categoryId)
    .map((r) => {
      const meta = catMeta(r.categoryId);
      const leads = r._count;
      const conv = convCat.get(r.categoryId) || 0;
      const appts = apptCat.get(r.categoryId) || 0;
      return {
        name: meta?.name || "Uncategorized",
        color: meta?.color || "#64748b",
        leads,
        conv,
        appts,
        cr: pct(conv, leads),
        rate: pct(conv, leads),
      };
    })
    .sort((a, b) => b.leads - a.leads);

  const canStaff = can(user, "reports.staff_performance");
  const canReports = can(user, "reports.view") || canStaff;
  const staff = await staffPerformance(user);

  const attentionRows = await prisma.lead.findMany({
    where: { ...scope, nextFollowUpAt: { lt: now }, status: { isTerminal: false } },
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
    orderBy: { nextFollowUpAt: "asc" },
    take: 8,
  });

  const recent = await prisma.activity.findMany({
    where: { organizationId: user.organizationId, ...(canViewAllLeads(user) ? {} : { actorId: user.id }) },
    orderBy: { createdAt: "desc" },
    take: 12,
    include: { lead: { select: { name: true } } },
  });

  return {
    counts: {
      total,
      newLeads,
      today: todayCount,
      week: weekCount,
      month: monthCount,
      contacted,
      followPending,
      overdue,
      dueToday,
      appointments,
      appointmentsThisWeek,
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
    sourceRows: canReports ? sourceRows.slice(0, 8).map((s) => ({ ...s, width: Math.round((s.leads / maxsrc) * 100) })) : [],
    categoryRows: canReports ? categoryRows.slice(0, 8) : [],
    sourceReport: canReports ? sourceRows : [],
    categoryReport: canReports ? categoryRows : [],
    staff,
    attention: attentionRows.map((l) => serializeLead(l, { timeZone: tz })),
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
  const whereUser = can(user, "reports.staff_performance")
    ? { organizationId: user.organizationId, status: "active" as const, role: { key: { not: "owner" } } }
    : { id: user.id, organizationId: user.organizationId };

  const staff = await prisma.user.findMany({
    where: whereUser,
    include: { role: true },
  });
  const now = new Date();
  const results = await Promise.all(
    staff.map(async (u) => {
      const assignedWhere = { organizationId: user.organizationId, assignedUserId: u.id, archivedAt: null };
      const [assigned, contacted, converted, pending, overdue, followups, appointments] = await Promise.all([
        prisma.lead.count({ where: assignedWhere }),
        prisma.lead.count({ where: { ...assignedWhere, NOT: { status: { key: "new" } } } }),
        prisma.lead.count({ where: { ...assignedWhere, status: { key: "converted" } } }),
        prisma.lead.count({ where: { ...assignedWhere, status: { isTerminal: false } } }),
        prisma.lead.count({
          where: { ...assignedWhere, nextFollowUpAt: { lt: now }, status: { isTerminal: false } },
        }),
        prisma.followUp.count({ where: { staffId: u.id, lead: { organizationId: user.organizationId } } }),
        prisma.appointment.count({ where: { createdById: u.id, lead: { organizationId: user.organizationId } } }),
      ]);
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
