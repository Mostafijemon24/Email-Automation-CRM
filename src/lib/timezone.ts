export function getTimeZoneOffsetMs(date: Date, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const p = Object.fromEntries(dtf.formatToParts(date).filter((x) => x.type !== "literal").map((x) => [x.type, x.value]));
  const asUTC = Date.UTC(
    Number(p.year),
    Number(p.month) - 1,
    Number(p.day),
    Number(p.hour),
    Number(p.minute),
    Number(p.second),
  );
  return asUTC - date.getTime();
}

export function orgNowParts(timeZone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute") };
}

export function orgDayRange(timeZone: string, now = new Date()) {
  const parts = orgNowParts(timeZone, now);
  const utcNoon = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12, 0, 0));
  const offset = getTimeZoneOffsetMs(utcNoon, timeZone);
  const start = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 0, 0, 0) - offset);
  const end = new Date(start.getTime() + 86400000);
  return { start, end };
}

export function orgWeekRange(timeZone: string, now = new Date()) {
  const { start } = orgDayRange(timeZone, now);
  const dayName = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(now);
  const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(dayName);
  const weekStart = new Date(start.getTime() - Math.max(0, dow) * 86400000);
  return { start: weekStart, end: new Date(weekStart.getTime() + 7 * 86400000) };
}

export function orgMonthRange(timeZone: string, now = new Date()) {
  const parts = orgNowParts(timeZone, now);
  const utcNoon = new Date(Date.UTC(parts.year, parts.month - 1, 1, 12, 0, 0));
  const offset = getTimeZoneOffsetMs(utcNoon, timeZone);
  const start = new Date(Date.UTC(parts.year, parts.month - 1, 1, 0, 0, 0) - offset);
  const nextMonthNoon = new Date(Date.UTC(parts.year, parts.month, 1, 12, 0, 0));
  const endOffset = getTimeZoneOffsetMs(nextMonthNoon, timeZone);
  const end = new Date(Date.UTC(parts.year, parts.month, 1, 0, 0, 0) - endOffset);
  return { start, end };
}

export function isSameOrgDay(a: Date, b: Date, timeZone: string): boolean {
  const pa = orgNowParts(timeZone, a);
  const pb = orgNowParts(timeZone, b);
  return pa.year === pb.year && pa.month === pb.month && pa.day === pb.day;
}

export function isOverdue(nextFollowUpAt: Date | null | undefined, now: Date, terminal: boolean): boolean {
  if (!nextFollowUpAt || terminal) return false;
  return nextFollowUpAt.getTime() < now.getTime();
}

export function isDueToday(
  nextFollowUpAt: Date | null | undefined,
  now: Date,
  terminal: boolean,
  timeZone: string,
): boolean {
  if (!nextFollowUpAt || terminal) return false;
  if (isOverdue(nextFollowUpAt, now, terminal)) return false;
  return isSameOrgDay(nextFollowUpAt, now, timeZone);
}
