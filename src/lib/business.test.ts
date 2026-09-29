import { describe, expect, it } from "vitest";
import { canConvertFrom, canScheduleAppointmentFrom, canTransition } from "./status-machine";
import { isDueToday, isOverdue, normalizeEmail, normalizePhone } from "./normalize";
import { ROLE_PERMISSION_MAP } from "./permissions";
import { isPostgresUrl } from "./db-dialect";
import { containsCi } from "./prisma-filters";
import { normalizeWebsiteDomain } from "./website-domain";
import { parseCsv, sanitizeCsvCell, suggestMapping } from "./csv";
import { passwordIssues, passwordScore } from "./password-policy";
import { generateOtpCode, hashOtp, otpMatches } from "./otp";
import { resolveCategoryMatch } from "./ingest-category";
import { extractHubCredential, hubKeyMatches } from "./hub-auth";
import { parseHubLeadPayload } from "./hub-payload";
import { hostLooksPrivate, isPrivateIp, parseWebhookUrl } from "./webhook-url";
import { inboundContactIssue } from "./lead-quality";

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
    expect(normalizeEmail('UZNV)()\\"\\\'")')).toBeNull();
    expect(normalizeEmail("user+tag@gmail.com")).toBe("user+tag@gmail.com");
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
    expect(ROLE_PERMISSION_MAP.staff.includes("leads.delete")).toBe(true);
    expect(ROLE_PERMISSION_MAP.staff.includes("leads.convert")).toBe(true);
    expect(ROLE_PERMISSION_MAP.staff.includes("leads.export")).toBe(true);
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

describe("website domain", () => {
  it("normalizes URLs to hostname", () => {
    expect(normalizeWebsiteDomain("https://www.AvonixAI.com/contact")).toBe("avonixai.com");
    expect(normalizeWebsiteDomain("avonixai.com")).toBe("avonixai.com");
    expect(normalizeWebsiteDomain("*")).toBe("*");
    expect(normalizeWebsiteDomain("")).toBe("*");
  });
});

describe("csv", () => {
  it("parses quoted commas", () => {
    const { headers, rows } = parseCsv('Name,Email\n"Lee, Ann",lee@example.com\n');
    expect(headers).toEqual(["Name", "Email"]);
    expect(rows[0]).toEqual(["Lee, Ann", "lee@example.com"]);
  });
  it("neutralizes formula injection", () => {
    expect(sanitizeCsvCell("=CMD()")).toBe("'=CMD()");
    expect(sanitizeCsvCell("+1-202")).toBe("'+1-202");
  });
  it("suggests name/email columns", () => {
    const m = suggestMapping(["Full Name", "E-mail", "Mobile"]);
    expect(m["Full Name"]).toBe("name");
    expect(m["E-mail"]).toBe("email");
    expect(m["Mobile"]).toBe("phone");
  });
});

describe("password policy", () => {
  it("rejects short passwords", () => {
    expect(passwordIssues("short").length).toBeGreaterThan(0);
    expect(passwordIssues("LongEnough1").length).toBe(0);
  });
  it("scores strength", () => {
    expect(passwordScore("")).toBe(0);
    expect(passwordScore("abcdefghij")).toBeGreaterThan(0);
  });
});

describe("otp hashing", () => {
  it("never equals the raw code", () => {
    const prev = process.env.AUTH_SECRET;
    process.env.AUTH_SECRET = "test-secret-at-least-16";
    const code = generateOtpCode();
    expect(code).toMatch(/^\d{6}$/);
    const h = hashOtp("owner@example.com", code);
    expect(h).not.toBe(code);
    expect(h.length).toBe(64);
    expect(otpMatches("owner@example.com", code, h)).toBe(true);
    expect(otpMatches("owner@example.com", "000000", h)).toBe(false);
    process.env.AUTH_SECRET = prev;
  });
});

describe("ingest category match", () => {
  const cats = [
    { id: "1", name: "Dental Implants", websiteName: "BrightSmile Dental", active: true },
    { id: "2", name: "Logo Design Memphis", websiteName: "Logo Design Memphis", active: true },
  ];

  it("matches the requested category case-insensitively", () => {
    expect(resolveCategoryMatch(cats, "logo design memphis", "Logo Design Memphis").existing?.id).toBe("2");
  });

  it("creates the requested name instead of falling back to Dental Implants", () => {
    const r = resolveCategoryMatch(cats, "Logo Design", "Logo Design Memphis");
    expect(r.existing).toBeNull();
    expect(r.createName).toBe("Logo Design");
  });

  it("uses the website-linked category when none is requested", () => {
    expect(resolveCategoryMatch(cats, "", "Logo Design Memphis").existing?.id).toBe("2");
  });

  it("leaves the lead uncategorized rather than picking an unrelated default", () => {
    const r = resolveCategoryMatch(cats, undefined, "Unknown Site");
    expect(r.existing).toBeNull();
    expect(r.createName).toBeNull();
  });
});

describe("hub receive-leads auth", () => {
  it("accepts matching keys and rejects mismatches", () => {
    expect(hubKeyMatches("avonix_dashboard_secure_key_2026", "avonix_dashboard_secure_key_2026")).toBe(true);
    expect(hubKeyMatches("wrong", "avonix_dashboard_secure_key_2026")).toBe(false);
    expect(hubKeyMatches("", "secret")).toBe(false);
  });

  it("reads Bearer, x-api-key, and body credentials", () => {
    const bearer = new Request("https://email.avonixai.com/api/receive-leads", {
      headers: { authorization: "Bearer abc123" },
    });
    expect(extractHubCredential(bearer, {})).toBe("abc123");
    const header = new Request("https://email.avonixai.com/api/receive-leads", {
      headers: { "x-api-key": "from-header" },
    });
    expect(extractHubCredential(header, { dashboardKey: "from-body" })).toBe("from-header");
    const bodyOnly = new Request("https://email.avonixai.com/api/receive-leads");
    expect(extractHubCredential(bodyOnly, { dashboardKey: "from-body" })).toBe("from-body");
  });
});

describe("hub lead payload", () => {
  it("reads site, form, and nested lead fields", () => {
    const p = parseHubLeadPayload({
      siteUrl: "https://www.avonixai.com/contact",
      formName: "Quote",
      fields: { email: "ada@avonixai.com", name: "Ada Lovelace", phone: "555" },
      timestamp: "2026-01-01T00:00:00Z",
    });
    expect(p.siteUrl).toBe("https://www.avonixai.com/contact");
    expect(p.formName).toBe("Quote");
    expect(p.email).toBe("ada@avonixai.com");
    expect(p.name).toBe("Ada Lovelace");
    expect(p.phone).toBe("555");
    expect(p.timestamp).toBe("2026-01-01T00:00:00Z");
  });
});

describe("outgoing webhook URL safety", () => {
  it("accepts public https destinations", () => {
    expect(parseWebhookUrl("https://n8n.avonixai.com/webhook/leads").hostname).toBe("n8n.avonixai.com");
  });

  it("rejects non-http schemes and credentials", () => {
    expect(() => parseWebhookUrl("javascript:alert(1)")).toThrow();
    expect(() => parseWebhookUrl("https://user:pass@hooks.zapier.com/x")).toThrow();
  });

  it("flags loopback and RFC1918 hosts", () => {
    expect(isPrivateIp("127.0.0.1")).toBe(true);
    expect(isPrivateIp("10.0.0.8")).toBe(true);
    expect(isPrivateIp("192.168.1.1")).toBe(true);
    expect(isPrivateIp("8.8.8.8")).toBe(false);
    expect(hostLooksPrivate("localhost")).toBe(true);
    expect(hostLooksPrivate("hooks.zapier.com")).toBe(false);
  });
});

describe("inbound lead quality", () => {
  it("accepts a real website form submission", () => {
    expect(inboundContactIssue({ name: "Sharon", email: "sharonmackey64@gmail.com", phone: "(954) 806-5886" })).toBeNull();
  });
  it("rejects bot rows with garbage contact fields", () => {
    expect(inboundContactIssue({ name: "VGsh", email: 'UZNV)()\\"\\\')"', phone: "nEUu" })).toBeTruthy();
    expect(inboundContactIssue({ name: "HMbA", email: "zRHM", phone: "UvtF" })).toBeTruthy();
    expect(inboundContactIssue({ name: "zbhe", email: "DwvJ\\'OajDRf", phone: "bYhJ" })).toBeTruthy();
  });
  it("requires a valid email or phone", () => {
    expect(inboundContactIssue({ name: "Alex Reyes" })).toBe("email or phone is required");
  });
});
