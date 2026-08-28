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

const SOURCES = ["Website Form", "Google Ads", "Google Business", "Facebook", "Instagram", "Organic Search", "Referral"];
const METHODS: [string, string][] = [
  ["Phone Call", "ph ph-phone"],
  ["SMS", "ph ph-chat-circle"],
  ["Email", "ph ph-envelope-simple"],
  ["WhatsApp", "ph ph-whatsapp-logo"],
  ["No Answer", "ph ph-phone-slash"],
  ["Voicemail", "ph ph-voicemail"],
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

export async function ensureProductionBootstrap(opts?: { organizationName?: string; timezone?: string }) {
  for (const p of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { key: p.key },
      update: { description: p.description, groupName: p.groupName },
      create: p,
    });
  }
  const allPerms = await prisma.permission.findMany();
  const permByKey = Object.fromEntries(allPerms.map((p) => [p.key, p.id]));

  let org = await prisma.organization.findFirst({ orderBy: { createdAt: "asc" } });
  if (!org) {
    org = await prisma.organization.create({
      data: {
        name: opts?.organizationName || process.env.SETUP_ORG_NAME || "Cadence",
        timezone: opts?.timezone || process.env.SETUP_TIMEZONE || "America/New_York",
        businessType: "multi",
        currency: "USD",
        maxFollowUps: 5,
        followUpClosePolicy: "confirm",
        leadSeq: 2400,
      },
    });
  }

  const roleNames: Record<string, string> = {
    [ROLE_KEYS.owner]: "Owner",
    [ROLE_KEYS.admin]: "Manager",
    [ROLE_KEYS.staff]: "Sales Agent",
    [ROLE_KEYS.viewer]: "Viewer",
  };
  for (const key of Object.values(ROLE_KEYS)) {
    const role = await prisma.role.upsert({
      where: { organizationId_key: { organizationId: org.id, key } },
      update: { name: roleNames[key] },
      create: { organizationId: org.id, key, name: roleNames[key] },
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
      where: { organizationId_key: { organizationId: org.id, key: s.key } },
      update: { name: s.name, color: s.color, icon: s.icon, sortOrder: s.sortOrder, isTerminal: Boolean(s.isTerminal) },
      create: { organizationId: org.id, ...s },
    });
  }

  for (const name of SOURCES) {
    await prisma.leadSource.upsert({
      where: { organizationId_name: { organizationId: org.id, name } },
      update: {},
      create: { organizationId: org.id, name, active: true },
    });
  }

  for (let i = 0; i < METHODS.length; i++) {
    const [name, icon] = METHODS[i];
    await prisma.contactMethod.upsert({
      where: { organizationId_name: { organizationId: org.id, name } },
      update: { icon, sortOrder: i },
      create: { organizationId: org.id, name, icon, sortOrder: i },
    });
  }
  for (let i = 0; i < RESULTS.length; i++) {
    await prisma.followUpResult.upsert({
      where: { organizationId_name: { organizationId: org.id, name: RESULTS[i] } },
      update: { sortOrder: i },
      create: { organizationId: org.id, name: RESULTS[i], sortOrder: i },
    });
  }
  for (let i = 0; i < CLOSE_REASONS.length; i++) {
    await prisma.closeReason.upsert({
      where: { organizationId_name: { organizationId: org.id, name: CLOSE_REASONS[i] } },
      update: { sortOrder: i },
      create: { organizationId: org.id, name: CLOSE_REASONS[i], sortOrder: i },
    });
  }

  const filterCount = await prisma.savedFilter.count({ where: { organizationId: org.id, userId: null } });
  if (filterCount === 0) {
    await prisma.savedFilter.createMany({
      data: [
        { organizationId: org.id, name: "My Overdue", flag: "overdue" },
        { organizationId: org.id, name: "Due Today", flag: "today" },
        { organizationId: org.id, name: "Converted", flag: "converted" },
      ],
    });
  }
  const ruleCount = await prisma.assignmentRule.count({ where: { organizationId: org.id } });
  if (ruleCount === 0) {
    await prisma.assignmentRule.create({
      data: { organizationId: org.id, name: "Category default assignee", strategy: "category_default", active: true },
    });
  }

  return org;
}
