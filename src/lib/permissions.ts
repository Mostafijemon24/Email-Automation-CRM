export const PERMISSIONS = [
  { key: "leads.view_all", groupName: "Leads", description: "View all organization leads" },
  { key: "leads.view_assigned", groupName: "Leads", description: "View assigned leads only" },
  { key: "leads.create", groupName: "Leads", description: "Create leads" },
  { key: "leads.edit", groupName: "Leads", description: "Edit leads" },
  { key: "leads.convert", groupName: "Leads", description: "Convert leads" },
  { key: "leads.assign", groupName: "Leads", description: "Assign leads" },
  { key: "leads.reassign", groupName: "Leads", description: "Reassign leads" },
  { key: "leads.delete", groupName: "Leads", description: "Archive leads" },
  { key: "leads.export", groupName: "Leads", description: "Export leads" },
  { key: "followups.view_all", groupName: "Follow-ups", description: "View all follow-ups" },
  { key: "followups.view_assigned", groupName: "Follow-ups", description: "View assigned follow-ups" },
  { key: "followups.create", groupName: "Follow-ups", description: "Create follow-ups" },
  { key: "followups.edit", groupName: "Follow-ups", description: "Edit follow-ups" },
  { key: "appointments.view", groupName: "Appointments", description: "View appointments" },
  { key: "appointments.create", groupName: "Appointments", description: "Create appointments" },
  { key: "appointments.edit", groupName: "Appointments", description: "Edit appointments" },
  { key: "reports.view", groupName: "Reports", description: "View reports" },
  { key: "reports.staff_performance", groupName: "Reports", description: "View staff performance" },
  { key: "reports.conversion", groupName: "Reports", description: "View conversion reports" },
  { key: "settings.manage", groupName: "Settings", description: "Manage configuration" },
  { key: "settings.roles", groupName: "Settings", description: "Manage roles" },
  { key: "audit.view", groupName: "Audit", description: "View audit log" },
  { key: "staff.manage", groupName: "Staff", description: "Manage staff accounts" },
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number]["key"];

export const ROLE_KEYS = {
  owner: "owner",
  admin: "admin",
  staff: "staff",
  viewer: "viewer",
} as const;

const ROLE_LABEL: Record<string, string> = {
  owner: "Owner",
  admin: "Manager",
  staff: "Sales Agent",
  viewer: "Viewer",
};

export function displayRole(_email: string, roleKey: string, roleName?: string) {
  return ROLE_LABEL[roleKey] || roleName || roleKey;
}

export const ROLE_PERMISSION_MAP: Record<string, PermissionKey[]> = {
  owner: PERMISSIONS.map((p) => p.key),
  admin: PERMISSIONS.map((p) => p.key).filter((k) => k !== "settings.roles"),
  staff: [
    "leads.view_assigned",
    "leads.create",
    "leads.edit",
    "leads.delete",
    "leads.convert",
    "leads.export",
    "followups.view_assigned",
    "followups.create",
    "followups.edit",
    "appointments.view",
    "appointments.create",
    "appointments.edit",
  ],
  viewer: ["leads.view_assigned", "reports.view", "appointments.view"],
};
