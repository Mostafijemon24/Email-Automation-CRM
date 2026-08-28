import { prisma } from "./db";
import { PERMISSIONS, ROLE_PERMISSION_MAP, ROLE_KEYS } from "./permissions";

const STATUS_DEFS = [
  { key: "new", name: "New Lead", color: "var(--st-new)", icon: "ph ph-sparkle", sortOrder: 0 },
  { key: "contacted", name: "Contacted", color: "var(--st-contacted)", icon: "ph ph-phone-outgoing", sortOrder: 1 },
  { key: "followup", name: "Follow-Up Needed", color: "var(--st-followup)", icon: "ph ph-arrow-clockwise", sortOrder: 2 },
  { key: "interested", name: "Interested", color: "var(--st-interested)", icon: "ph ph-star", sortOrder: 3 },
  { key: "appointment", name: "Appointment Scheduled", color: "var(--st-appt)", icon: "ph ph-calendar-check", sortOrder: 4 },
  { key: "converted", name: "Converted", color: "var(--st-converted)", icon: "ph ph-check-circle", sortOrder: 5, isTerminal: true },
  { key: "notconv", name: "Not Converted", color: "var(--st-notconv)", icon: "ph ph-minus-circle", sortOrder: 6, isTerminal: true },
  { key: "closed", name: "Bad Lead / Closed", color: "var(--st-closed)", icon: "ph ph-x-circle", sortOrder: 7, isTerminal: true },
];

const SOURCES: { name: string; type: string; description: string }[] = [
  { name: "Website Form", type: "website", description: "Leads from a website contact form" },
  { name: "WordPress Form", type: "wordpress", description: "Leads from a WordPress form plugin" },
  { name: "Google Ads", type: "ads", description: "Paid search or display campaigns" },
  { name: "Google Business", type: "directory", description: "Google Business Profile inquiries" },
  { name: "Facebook", type: "social", description: "Facebook ads or messages" },
  { name: "Instagram", type: "social", description: "Instagram ads or messages" },
  { name: "Organic Search", type: "organic", description: "People who found you in search" },
  { name: "Referral", type: "referral", description: "Referred by a customer or partner" },
  { name: "Manual Entry", type: "manual", description: "Added by your team" },
  { name: "CSV Import", type: "import", description: "Uploaded from a spreadsheet" },
  { name: "API", type: "api", description: "Sent by another system" },
  { name: "Webhook", type: "webhook", description: "Sent automatically from a website or tool" },
];

const METHODS: [string, string][] = [
  ["Phone Call", "ph ph-phone"],
  ["SMS", "ph ph-chat-circle"],
  ["Email", "ph ph-envelope-simple"],
  ["WhatsApp", "ph ph-whatsapp-logo"],
  ["No Answer", "ph ph-phone-slash"],
  ["Voicemail", "ph ph-voicemail"],
  ["Other", "ph ph-dots-three"],
];
const RESULTS = [
  "No Answer",
  "Left Voicemail",
  "Interested",
  "Needs More Information",
  "Wants Pricing",
  "Appointment Requested",
  "Appointment Scheduled",
  "Not Interested",
  "Wrong Number",
  "Call Back Later",
];
const CLOSE_REASONS = ["No Response", "Not Interested", "Wrong Number", "Competitor", "Price", "Duplicate", "Invalid Lead", "Other"];

export async function seedGlobalPermissions() {
  for (const p of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { key: p.key },
      update: { description: p.description, groupName: p.groupName },
      create: p,
    });
  }
}

export async function seedOrgDefaults(organizationId: string) {
  const allPerms = await prisma.permission.findMany();
  const permByKey = Object.fromEntries(allPerms.map((p) => [p.key, p.id]));

  const roleNames: Record<string, string> = {
    [ROLE_KEYS.owner]: "Owner",
    [ROLE_KEYS.admin]: "Manager",
    [ROLE_KEYS.staff]: "Sales Agent",
    [ROLE_KEYS.viewer]: "Viewer",
  };
  for (const key of Object.values(ROLE_KEYS)) {
    const role = await prisma.role.upsert({
      where: { organizationId_key: { organizationId, key } },
      update: { name: roleNames[key] },
      create: { organizationId, key, name: roleNames[key] },
    });
    const wanted = ROLE_PERMISSION_MAP[key] || [];
    for (const permKey of wanted) {
      const permissionId = permByKey[permKey];
      if (!permissionId) continue;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId } },
        update: {},
        create: { roleId: role.id, permissionId },
      });
    }
  }

  for (const s of STATUS_DEFS) {
    await prisma.leadStatus.upsert({
      where: { organizationId_key: { organizationId, key: s.key } },
      update: { name: s.name, color: s.color, icon: s.icon, sortOrder: s.sortOrder, isTerminal: Boolean(s.isTerminal) },
      create: { organizationId, ...s },
    });
  }

  for (const src of SOURCES) {
    await prisma.leadSource.upsert({
      where: { organizationId_name: { organizationId, name: src.name } },
      update: { type: src.type, description: src.description },
      create: { organizationId, name: src.name, type: src.type, description: src.description, active: true },
    });
  }

  for (let i = 0; i < METHODS.length; i++) {
    const [name, icon] = METHODS[i];
    await prisma.contactMethod.upsert({
      where: { organizationId_name: { organizationId, name } },
      update: { icon, sortOrder: i },
      create: { organizationId, name, icon, sortOrder: i },
    });
  }
  for (let i = 0; i < RESULTS.length; i++) {
    await prisma.followUpResult.upsert({
      where: { organizationId_name: { organizationId, name: RESULTS[i] } },
      update: { sortOrder: i },
      create: { organizationId, name: RESULTS[i], sortOrder: i },
    });
  }
  for (let i = 0; i < CLOSE_REASONS.length; i++) {
    await prisma.closeReason.upsert({
      where: { organizationId_name: { organizationId, name: CLOSE_REASONS[i] } },
      update: { sortOrder: i },
      create: { organizationId, name: CLOSE_REASONS[i], sortOrder: i },
    });
  }

  const filterCount = await prisma.savedFilter.count({ where: { organizationId, userId: null } });
  if (filterCount === 0) {
    await prisma.savedFilter.createMany({
      data: [
        { organizationId, name: "My Overdue", flag: "overdue" },
        { organizationId, name: "Due Today", flag: "today" },
        { organizationId, name: "Converted", flag: "converted" },
      ],
    });
  }
  const ruleCount = await prisma.assignmentRule.count({ where: { organizationId } });
  if (ruleCount === 0) {
    await prisma.assignmentRule.create({
      data: { organizationId, name: "Category default assignee", strategy: "category_default", active: true },
    });
  }
}

/** Always creates a new tenant. Used by self-serve registration. */
export async function provisionOrganization(opts: { name: string; timezone?: string }) {
  await seedGlobalPermissions();
  const org = await prisma.organization.create({
    data: {
      name: opts.name.trim() || "My business",
      timezone: opts.timezone || "America/New_York",
      businessType: "multi",
      currency: "USD",
      maxFollowUps: 5,
      followUpClosePolicy: "confirm",
      leadSeq: 2400,
    },
  });
  await seedOrgDefaults(org.id);
  return org;
}

/**
 * First-owner / VPS bootstrap only. Reuses the oldest org if one already exists
 * (production seed). Does not create extra tenants.
 */
export async function ensureProductionBootstrap(opts?: { organizationName?: string; timezone?: string }) {
  await seedGlobalPermissions();
  let org = await prisma.organization.findFirst({ orderBy: { createdAt: "asc" } });
  if (!org) {
    org = await provisionOrganization({
      name: opts?.organizationName || process.env.SETUP_ORG_NAME || "Cadence",
      timezone: opts?.timezone || process.env.SETUP_TIMEZONE || "America/New_York",
    });
    return org;
  }
  if (opts?.organizationName || opts?.timezone) {
    org = await prisma.organization.update({
      where: { id: org.id },
      data: {
        name: opts.organizationName || org.name,
        timezone: opts.timezone || org.timezone,
      },
    });
  }
  await seedOrgDefaults(org.id);
  return org;
}
