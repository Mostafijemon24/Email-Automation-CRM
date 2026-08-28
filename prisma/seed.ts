import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { PERMISSIONS, ROLE_PERMISSION_MAP } from "../src/lib/permissions";

const prisma = new PrismaClient();
const NOW = new Date(2026, 7, 25, 9, 0, 0);
const sqlite = (process.env.DATABASE_URL || "").startsWith("file:") || (process.env.DATABASE_URL || "").includes("sqlite");

function rng(seed: number) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function pick<T>(r: () => number, a: T[]): T {
  return a[Math.floor(r() * a.length)];
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("prisma/seed.ts is destructive (Northwind/demo). Use npm run db:seed:production on staging/production.");
  }
  if (sqlite) {
    await prisma.$executeRawUnsafe("PRAGMA foreign_keys = OFF");
  }
  const tables = [
    "custom_field_values",
    "custom_fields",
    "lead_tags",
    "tags",
    "notifications",
    "password_reset_tokens",
    "idempotency_keys",
    "saved_filters",
    "assignment_rules",
    "lead_inquiries",
    "lead_assignments",
    "follow_ups",
    "appointments",
    "conversions",
    "activities",
    "audit_logs",
    "leads",
    "forms",
    "websites",
    "lead_categories",
    "lead_sources",
    "lead_statuses",
    "contact_methods",
    "follow_up_results",
    "close_reasons",
    "role_permissions",
    "users",
    "roles",
    "permissions",
    "organizations",
  ];
  for (const t of tables) {
    if (sqlite) {
      await prisma.$executeRawUnsafe(`DELETE FROM ${t}`);
    } else {
      await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${t} CASCADE`);
    }
  }
  if (sqlite) {
    await prisma.$executeRawUnsafe("PRAGMA foreign_keys = ON");
  }

  for (const p of PERMISSIONS) {
    await prisma.permission.create({ data: p });
  }
  const allPerms = await prisma.permission.findMany();
  const permByKey = Object.fromEntries(allPerms.map((p) => [p.key, p.id]));

  const org = await prisma.organization.create({
    data: {
      name: "Northwind Group",
      businessType: "multi-vertical",
      timezone: "America/New_York",
      currency: "USD",
      maxFollowUps: 5,
      followUpClosePolicy: "confirm",
    },
  });

  const roleRows = await Promise.all(
    [
      { name: "Owner", key: "owner" },
      { name: "Admin", key: "admin" },
      { name: "Staff", key: "staff" },
      { name: "Viewer", key: "viewer" },
    ].map((r) => prisma.role.create({ data: { ...r, organizationId: org.id } })),
  );
  const roleByKey = Object.fromEntries(roleRows.map((r) => [r.key, r]));

  for (const role of roleRows) {
    const keys = ROLE_PERMISSION_MAP[role.key] || [];
    for (const k of keys) {
      await prisma.rolePermission.create({
        data: { roleId: role.id, permissionId: permByKey[k] },
      });
    }
  }

  const passwordHash = await bcrypt.hash("demopassword", 12);

  const alex = await prisma.user.create({
    data: {
      organizationId: org.id,
      name: "Alex Reyes",
      email: "alex@northwind.co",
      passwordHash,
      roleId: roleByKey.owner.id,
      color: "#3b82f6",
      status: "active",
    },
  });
  const sarah = await prisma.user.create({
    data: {
      organizationId: org.id,
      name: "Sarah Miller",
      email: "sarah@northwind.co",
      passwordHash,
      roleId: roleByKey.admin.id,
      color: "#6366f1",
      status: "active",
    },
  });
  const james = await prisma.user.create({
    data: {
      organizationId: org.id,
      name: "James Carter",
      email: "james@northwind.co",
      passwordHash,
      roleId: roleByKey.staff.id,
      color: "#0d9488",
      status: "active",
    },
  });
  const emily = await prisma.user.create({
    data: {
      organizationId: org.id,
      name: "Emily Wilson",
      email: "emily@northwind.co",
      passwordHash,
      roleId: roleByKey.staff.id,
      color: "#d97706",
      status: "active",
    },
  });
  const daniel = await prisma.user.create({
    data: {
      organizationId: org.id,
      name: "Daniel Brown",
      email: "daniel@northwind.co",
      passwordHash,
      roleId: roleByKey.staff.id,
      color: "#db2777",
      status: "active",
    },
  });
  const staffUsers = [sarah, james, emily, daniel];

  const websiteDefs = [
    { name: "BrightSmile Dental", vertical: "Dental", domain: "brightsmile.example", key: "cad_demo_brightsmile_northwind" },
    { name: "Vista Medical", vertical: "Medical", domain: "vistamedical.example", key: "cad_demo_vistamedical_northwind" },
    { name: "Keller Law", vertical: "Legal", domain: "kellerlaw.example", key: "cad_demo_kellerlaw_northwind" },
  ];
  const websites = [];
  for (const w of websiteDefs) {
    const apiKeyHash = await bcrypt.hash(w.key, 10);
    const site = await prisma.website.create({
      data: {
        organizationId: org.id,
        name: w.name,
        domain: w.domain,
        vertical: w.vertical,
        apiKeyHash,
        apiKeyPrefix: w.key.slice(0, 12),
        status: "active",
      },
    });
    await prisma.form.create({
      data: {
        websiteId: site.id,
        name: `${w.name} Contact Form`,
        configuration: JSON.stringify({ fields: ["name", "email", "phone", "message"] }),
      },
    });
    websites.push(site);
  }

  const categoryDefs = [
    { name: "Dental Implants", color: "#0ea5e9", website: "BrightSmile Dental" },
    { name: "Teeth Whitening", color: "#22c55e", website: "BrightSmile Dental" },
    { name: "Veneers", color: "#a855f7", website: "BrightSmile Dental" },
    { name: "Smile Design", color: "#06b6d4", website: "BrightSmile Dental" },
    { name: "Dental Cleaning", color: "#84cc16", website: "BrightSmile Dental" },
    { name: "Dermatology", color: "#f97316", website: "Vista Medical" },
    { name: "Physical Therapy", color: "#14b8a6", website: "Vista Medical" },
    { name: "Weight Management", color: "#eab308", website: "Vista Medical" },
    { name: "Personal Injury", color: "#ef4444", website: "Keller Law" },
    { name: "Estate Planning", color: "#6366f1", website: "Keller Law" },
    { name: "Family Law", color: "#ec4899", website: "Keller Law" },
  ];
  const categories = [];
  for (let i = 0; i < categoryDefs.length; i++) {
    const c = categoryDefs[i];
    const defaultAssignee = staffUsers[i % staffUsers.length];
    categories.push(
      await prisma.leadCategory.create({
        data: {
          organizationId: org.id,
          name: c.name,
          color: c.color,
          websiteName: c.website,
          sortOrder: i,
          defaultAssigneeId: defaultAssignee.id,
          active: true,
        },
      }),
    );
  }

  const sourceNames = [
    "Website Form",
    "Google Ads",
    "Google Business",
    "Facebook",
    "Instagram",
    "Organic Search",
    "Referral",
  ];
  const sources = [];
  for (const name of sourceNames) {
    sources.push(await prisma.leadSource.create({ data: { organizationId: org.id, name, active: true } }));
  }

  const statusDefs = [
    { key: "new", name: "New Lead", color: "var(--st-new)", icon: "ph ph-sparkle", sortOrder: 0 },
    { key: "contacted", name: "Contacted", color: "var(--st-contacted)", icon: "ph ph-phone-outgoing", sortOrder: 1 },
    { key: "followup", name: "Follow-Up Needed", color: "var(--st-followup)", icon: "ph ph-arrow-clockwise", sortOrder: 2 },
    { key: "interested", name: "Interested", color: "var(--st-interested)", icon: "ph ph-star", sortOrder: 3 },
    { key: "appointment", name: "Appointment Scheduled", color: "var(--st-appt)", icon: "ph ph-calendar-check", sortOrder: 4 },
    { key: "converted", name: "Converted", color: "var(--st-converted)", icon: "ph ph-check-circle", sortOrder: 5, isTerminal: true },
    { key: "notconv", name: "Not Converted", color: "var(--st-notconv)", icon: "ph ph-minus-circle", sortOrder: 6, isTerminal: true },
    { key: "closed", name: "Bad Lead / Closed", color: "var(--st-closed)", icon: "ph ph-x-circle", sortOrder: 7, isTerminal: true },
  ];
  const statuses: Record<string, { id: string; key: string }> = {};
  for (const s of statusDefs) {
    const row = await prisma.leadStatus.create({ data: { organizationId: org.id, ...s } });
    statuses[s.key] = row;
  }

  const methods = [
    ["Phone Call", "ph ph-phone"],
    ["SMS", "ph ph-chat-circle"],
    ["Email", "ph ph-envelope-simple"],
    ["WhatsApp", "ph ph-whatsapp-logo"],
    ["No Answer", "ph ph-phone-slash"],
    ["Voicemail", "ph ph-voicemail"],
  ];
  const methodRows = [];
  for (let i = 0; i < methods.length; i++) {
    methodRows.push(
      await prisma.contactMethod.create({
        data: { organizationId: org.id, name: methods[i][0], icon: methods[i][1], sortOrder: i },
      }),
    );
  }
  const methodByName = Object.fromEntries(methodRows.map((m) => [m.name, m]));

  const resultNames = [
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
  for (let i = 0; i < resultNames.length; i++) {
    await prisma.followUpResult.create({
      data: { organizationId: org.id, name: resultNames[i], sortOrder: i },
    });
  }
  const closeReasons = ["No Response", "Not Interested", "Wrong Number", "Competitor", "Price", "Duplicate", "Invalid Lead", "Other"];
  for (let i = 0; i < closeReasons.length; i++) {
    await prisma.closeReason.create({ data: { organizationId: org.id, name: closeReasons[i], sortOrder: i } });
  }

  await prisma.savedFilter.createMany({
    data: [
      { organizationId: org.id, name: "My Overdue", flag: "overdue" },
      { organizationId: org.id, name: "Due Today", flag: "today" },
      { organizationId: org.id, name: "Converted", flag: "converted" },
    ],
  });
  await prisma.assignmentRule.create({
    data: { organizationId: org.id, name: "Category default staff", strategy: "category_default" },
  });
  await prisma.customField.create({
    data: {
      organizationId: org.id,
      name: "Insurance Provider",
      key: "insurance_provider",
      fieldType: "text",
      sortOrder: 0,
    },
  });

  const r = rng(20260825);
  const first = ["Sarah","Michael","Emily","James","Sophia","Daniel","Olivia","William","Ava","Noah","Mia","Ethan","Isabella","Liam","Grace","Lucas","Chloe","Henry","Zoe","Owen","Nora","Leo","Ruby","Ian","Maya","Caleb","Aria","Jack","Elena","Ryan","Priya","Omar","Nina","Diego"];
  const last = ["Johnson","Williams","Davis","Anderson","Martinez","Brown","Garcia","Rodriguez","Lee","Thompson","White","Harris","Clark","Lewis","Walker","Young","King","Wright","Scott","Green","Adams","Nelson","Hill","Baker","Reed","Cruz","Foster","Patel","Nguyen","Rivera"];
  const statusPlan = ["new","new","new","new","contacted","contacted","contacted","contacted","followup","followup","followup","followup","followup","interested","interested","interested","interested","appointment","appointment","appointment","converted","converted","converted","converted","converted","converted","notconv","notconv","closed","closed","closed","followup","contacted","interested"];
  const depth: Record<string, number> = { new: 0, contacted: 1, followup: 2, interested: 3, appointment: 3, converted: 3, notconv: 4, closed: 4 };
  const priorities = ["Low", "Normal", "Normal", "Normal", "High", "High", "Urgent"];
  const activeOffsets = [-4, -3, -2, -1, -1, 0, 0, 0, 0, 1, 2, 3, 5, 7, -2, 0, 1, 4, -1, 0, 2, 3];
  let ai = 0;
  let n = 0;

  for (const st of statusPlan) {
    n++;
    const fn = pick(r, first);
    const ln = pick(r, last);
    const name = `${fn} ${ln}`;
    const cat = pick(r, categories);
    const site = websites.find((w) => w.name === cat.websiteName) || websites[0];
    const staff = pick(r, staffUsers);
    const source = pick(r, sources);
    const priority = st === "new" ? pick(r, ["Normal", "High", "Urgent"]) : pick(r, priorities);
    const submittedDays = 6 + Math.floor(r() * 24);
    const submitted = addDays(NOW, -submittedDays);
    submitted.setHours(8 + Math.floor(r() * 10), Math.floor(r() * 60));
    const email = `${fn.toLowerCase()}.${ln.toLowerCase()}@${pick(r, ["gmail.com", "outlook.com", "yahoo.com", "icloud.com"])}`;
    const phone = `+1 (${200 + Math.floor(r() * 700)}) ${String(100 + Math.floor(r() * 899))}-${String(1000 + Math.floor(r() * 8999))}`;
    const d = depth[st];
    const form = await prisma.form.findFirst({ where: { websiteId: site.id } });

    const lead = await prisma.lead.create({
      data: {
        organizationId: org.id,
        publicId: `LD-${2400 + n}`,
        websiteId: site.id,
        formId: form?.id,
        categoryId: cat.id,
        sourceId: source.id,
        statusId: statuses[st].id,
        assignedUserId: staff.id,
        createdById: alex.id,
        name,
        email,
        emailNormalized: email,
        phone,
        phoneNormalized: phone.replace(/\D/g, "").replace(/^1/, ""),
        message: `${cat.name} inquiry from ${source.name}`,
        priority,
        createdAt: submitted,
        lastContactAt: submitted,
      },
    });

    await prisma.activity.create({
      data: {
        organizationId: org.id,
        leadId: lead.id,
        actorName: "System",
        type: "created",
        title: "Website form submitted",
        description: `Via ${site.name} — "${cat.name}" inquiry`,
        createdAt: submitted,
      },
    });
    const assignedT = new Date(submitted.getTime() + (20 + Math.floor(r() * 90)) * 60000);
    await prisma.leadAssignment.create({
      data: { leadId: lead.id, assignedToId: staff.id, assignedAt: assignedT },
    });
    await prisma.activity.create({
      data: {
        organizationId: org.id,
        leadId: lead.id,
        actorName: "Auto-assign",
        type: "assigned",
        title: `Assigned to ${staff.name}`,
        description: `${cat.name} category rule`,
        createdAt: assignedT,
      },
    });

    let cursor = new Date(assignedT);
    const methodPool = ["Phone Call", "SMS", "Email", "WhatsApp"];
    const resPool = ["No Answer", "Left Voicemail", "Wants Pricing", "Needs More Information", "Call Back Later", "Interested"];
    let lastContact = submitted;
    for (let k = 0; k < d; k++) {
      cursor = addDays(cursor, 1 + Math.floor(r() * 3));
      cursor.setHours(9 + Math.floor(r() * 8), Math.floor(r() * 60));
      const method = pick(r, methodPool);
      const result =
        k === d - 1 && ["interested", "appointment", "converted"].includes(st) ? "Interested" : pick(r, resPool);
      await prisma.followUp.create({
        data: {
          leadId: lead.id,
          sequence: k + 1,
          staffId: staff.id,
          contactMethodId: methodByName[method]?.id,
          followUpAt: cursor,
          result,
          notes: k === 0 ? "Initial outreach after inquiry." : result === "Wants Pricing" ? "Sent pricing details, will review." : "Followed standard cadence.",
          completedAt: cursor,
        },
      });
      await prisma.activity.create({
        data: {
          organizationId: org.id,
          leadId: lead.id,
          actorId: staff.id,
          actorName: staff.name,
          type: "followup",
          title: `Follow-up #${k + 1} — ${method}`,
          description: `Result: ${result}`,
          createdAt: cursor,
        },
      });
      lastContact = cursor;
    }

    const terminal = ["converted", "notconv", "closed"].includes(st);
    let nextFollowUp: Date | null = null;
    if (!terminal) {
      const off = activeOffsets[ai % activeOffsets.length];
      ai++;
      nextFollowUp = addDays(NOW, off);
      nextFollowUp.setHours(off <= 0 ? 15 : 11, 30);
    }

    if (st === "appointment") {
      const ad = addDays(NOW, 1 + Math.floor(r() * 6));
      ad.setHours(10 + Math.floor(r() * 6), 0);
      await prisma.appointment.create({
        data: { leadId: lead.id, scheduledAt: ad, status: "Scheduled", createdById: staff.id },
      });
      await prisma.activity.create({
        data: {
          organizationId: org.id,
          leadId: lead.id,
          actorId: staff.id,
          actorName: staff.name,
          type: "appointment",
          title: "Appointment scheduled",
          description: ad.toISOString(),
          createdAt: addDays(lastContact, 1),
        },
      });
    }

    if (st === "converted") {
      const ad = addDays(lastContact, 1);
      ad.setHours(10 + Math.floor(r() * 6), 0);
      const cd = addDays(ad, 1);
      const val = 400 + Math.floor(r() * 20) * 300;
      await prisma.appointment.create({
        data: { leadId: lead.id, scheduledAt: ad, status: "Completed", createdById: staff.id },
      });
      await prisma.conversion.create({
        data: {
          leadId: lead.id,
          convertedById: staff.id,
          convertedAt: cd,
          conversionType: cat.name,
          value: val,
        },
      });
      await prisma.activity.create({
        data: {
          organizationId: org.id,
          leadId: lead.id,
          actorId: staff.id,
          actorName: staff.name,
          type: "appointment",
          title: "Appointment completed",
          createdAt: ad,
        },
      });
      await prisma.activity.create({
        data: {
          organizationId: org.id,
          leadId: lead.id,
          actorId: staff.id,
          actorName: staff.name,
          type: "converted",
          title: "Lead converted",
          description: `$${val.toLocaleString("en-US")} · ${cat.name}`,
          createdAt: cd,
        },
      });
      lastContact = cd;
      await prisma.lead.update({
        where: { id: lead.id },
        data: { convertedAt: cd, lastContactAt: cd, nextFollowUpAt: null },
      });
    } else if (st === "notconv") {
      await prisma.activity.create({
        data: {
          organizationId: org.id,
          leadId: lead.id,
          actorId: staff.id,
          actorName: staff.name,
          type: "status",
          title: "Marked Not Converted",
          description: "Did not proceed after consultation",
          createdAt: addDays(lastContact, 1),
        },
      });
      await prisma.lead.update({ where: { id: lead.id }, data: { lastContactAt: lastContact, nextFollowUpAt: null } });
    } else if (st === "closed") {
      const reason = pick(r, ["No Response", "Not Interested", "Wrong Number", "Price"]);
      await prisma.activity.create({
        data: {
          organizationId: org.id,
          leadId: lead.id,
          actorId: sarah.id,
          actorName: sarah.name,
          type: "closed",
          title: "Lead closed",
          description: `Reason: ${reason}`,
          createdAt: addDays(lastContact, 1),
        },
      });
      await prisma.lead.update({
        where: { id: lead.id },
        data: { lastContactAt: lastContact, nextFollowUpAt: null, closedAt: addDays(lastContact, 1), closeReason: reason },
      });
    } else {
      await prisma.lead.update({
        where: { id: lead.id },
        data: { lastContactAt: lastContact, nextFollowUpAt: nextFollowUp },
      });
    }

    if (!terminal && staff.id) {
      const isOverdue = nextFollowUp && nextFollowUp < NOW;
      if (isOverdue) {
        await prisma.notification.create({
          data: {
            userId: staff.id,
            leadId: lead.id,
            type: "followup_overdue",
            title: "Follow-up overdue",
            body: `${name} missed a scheduled follow-up.`,
            createdAt: addDays(NOW, -0.1),
          },
        });
      }
    }
  }

  console.log("Seed complete: Northwind Group");
  console.log("Login: alex@northwind.co / demopassword");
  console.log("Staff: sarah@northwind.co, james@northwind.co, emily@northwind.co, daniel@northwind.co");
  console.log("Ingest key (BrightSmile): cad_demo_brightsmile_northwind");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
