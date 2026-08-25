import { describe, expect, it } from "vitest";
import { canTransition } from "./status-machine";
import { isOverdue, normalizeEmail, normalizePhone } from "./normalize";

describe("status machine", () => {
  it("allows New → Contacted → Interested → Appointment → Converted", () => {
    expect(canTransition("new", "contacted")).toBe(true);
    expect(canTransition("contacted", "interested")).toBe(true);
    expect(canTransition("interested", "appointment")).toBe(true);
    expect(canTransition("appointment", "converted")).toBe(true);
  });
  it("blocks Converted → New", () => {
    expect(canTransition("converted", "new")).toBe(false);
  });
  it("allows Closed → Follow-Up Needed (reopen)", () => {
    expect(canTransition("closed", "followup")).toBe(true);
    expect(canTransition("notconv", "followup")).toBe(true);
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
