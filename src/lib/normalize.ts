export function normalizeEmail(email?: string | null): string | null {
  if (!email) return null;
  const v = email.trim().toLowerCase();
  return v.includes("@") ? v : null;
}

export function normalizePhone(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 7) return null;
  return digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
}

export function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export function statusBg(color: string): string {
  return `color-mix(in oklab,${color} 14%,transparent)`;
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function startOfDay(d: Date, timeZone?: string): Date {
  if (!timeZone) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return new Date(Date.UTC(get("year"), get("month") - 1, get("day")));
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
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
  };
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

export function hashRequest(body: unknown): string {
  const s = typeof body === "string" ? body : JSON.stringify(body);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return String(h);
}
