import { orgDayRange } from "./timezone";

export function normalizeEmail(email?: string | null): string | null {
  if (!email) return null;
  const v = email.trim().toLowerCase();
  if (v.length > 254 || /[\s"'\\<>]/.test(v)) return null;
  if (!/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/i.test(v)) return null;
  return v;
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
  return orgDayRange(timeZone, d).start;
}

export function hashRequest(body: unknown): string {
  const s = typeof body === "string" ? body : JSON.stringify(body);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return String(h);
}

export {
  orgNowParts,
  orgDayRange,
  orgWeekRange,
  orgMonthRange,
  isSameOrgDay,
  isOverdue,
  isDueToday,
} from "./timezone";
