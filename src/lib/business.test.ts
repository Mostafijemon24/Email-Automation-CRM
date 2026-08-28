import { describe, expect, it } from "vitest";
import { canConvertFrom, canScheduleAppointmentFrom, canTransition } from "./status-machine";
import { isDueToday, isOverdue, normalizeEmail, normalizePhone } from "./normalize";
import { ROLE_PERMISSION_MAP } from "./permissions";
import { isPostgresUrl } from "./db-dialect";
import { containsCi } from "./prisma-filters";

describe("status machine", () => {
  it("allows New → Contacted → Interested → Appointment → Converted", () => {
    expect(canTransition("new", "contacted")).toBe(true);
    expect(canTransition("contacted", "interested")).toBe(true);
    expect(canTransition("interested", "appointment")).toBe(true);
    expect(canTransition("appointment", "converted")).toBe(true);
  });
  it("blocks New → Converted", () => {
    expect(canConvertFrom("new")).toBe(false);
    expect(canTransition("new", "converted")).toBe(false);
  });
  it("blocks Converted → New", () => {
    expect(canTransition("converted", "new")).toBe(false);
  });
  it("allows Closed → Follow-Up Needed (reopen)", () => {
    expect(canTransition("closed", "followup")).toBe(true);
    expect(canTransition("notconv", "followup")).toBe(true);
  });
  it("allows appointment from interested, not from new", () => {
    expect(canScheduleAppointmentFrom("interested")).toBe(true);
    expect(canScheduleAppointmentFrom("new")).toBe(false);
  });
});

describe("normalize", () => {
  it("normalizes emails", () => {
    expect(normalizeEmail("  Alex@Northwind.CO ")).toBe("alex@northwind.co");
    expect(normalizeEmail("nope")).toBeNull();
  });
  it("normalizes phones", () => {
    expect(normalizePhone("+1 (415) 555-0100")).toBe("4155550100");
    expect(normalizePhone("123")).toBeNull();
  });
});

describe("overdue detection", () => {
  const now = new Date("2026-08-25T09:00:00");
  it("is overdue when next follow-up is in the past and not terminal", () => {
    expect(isOverdue(new Date("2026-08-24T15:00:00"), now, false)).toBe(true);
  });
  it("is not overdue for terminal leads", () => {
    expect(isOverdue(new Date("2026-08-24T15:00:00"), now, true)).toBe(false);
  });
  it("is not overdue when date is in the future", () => {
    expect(isOverdue(new Date("2026-08-26T11:00:00"), now, false)).toBe(false);
  });
});

describe("timezone due-today", () => {
  it("treats a same-calendar-day follow-up as due today in the org zone", () => {
    const now = new Date("2026-08-25T18:00:00Z");
    const laterSameNyDay = new Date("2026-08-26T02:00:00Z");
    expect(isDueToday(laterSameNyDay, now, false, "America/New_York")).toBe(true);
  });
});

describe("RBAC map", () => {
  it("does not grant staff org-wide performance or audit", () => {
    expect(ROLE_PERMISSION_MAP.staff.includes("reports.staff_performance")).toBe(false);
    expect(ROLE_PERMISSION_MAP.staff.includes("audit.view")).toBe(false);
    expect(ROLE_PERMISSION_MAP.staff.includes("leads.create")).toBe(true);
    expect(ROLE_PERMISSION_MAP.staff.includes("leads.convert")).toBe(true);
    expect(ROLE_PERMISSION_MAP.staff.includes("followups.edit")).toBe(true);
  });
});

describe("postgres dialect helpers", () => {
  it("detects postgres URLs", () => {
    expect(isPostgresUrl("file:./dev.db")).toBe(false);
    expect(isPostgresUrl("postgresql://u:p@localhost:5432/cadence")).toBe(true);
    expect(isPostgresUrl("postgres://u:p@localhost:5432/cadence")).toBe(true);
  });

  it("uses insensitive contains only for postgres", () => {
    const prev = process.env.DATABASE_URL;
    process.env.DATABASE_URL = "file:./dev.db";
    expect(containsCi("Alex")).toEqual({ contains: "Alex" });
    process.env.DATABASE_URL = "postgresql://u:p@localhost:5432/cadence";
    expect(containsCi("Alex")).toEqual({ contains: "Alex", mode: "insensitive" });
    process.env.DATABASE_URL = prev;
  });
});
