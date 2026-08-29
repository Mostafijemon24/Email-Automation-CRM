import { prisma } from "../db";
import { errors } from "../errors";
import type { SessionUser } from "../auth";
import { requirePermission } from "../auth";
import { normalizeEmail, normalizePhone } from "../normalize";
import { parseCsv, sanitizeCsvCell, suggestMapping, type ImportField } from "../csv";
import { findDuplicates, createLead } from "./leads";
import { writeAudit } from "./activity";
import { notify } from "./activity";

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_ROWS = 2000;

export type ColumnMap = Record<string, ImportField>;

function mappedValue(headers: string[], row: string[], mapping: ColumnMap, field: ImportField) {
  const idx = headers.findIndex((h) => mapping[h] === field);
  if (idx < 0) return "";
  return sanitizeCsvCell((row[idx] || "").trim());
}

function mappedName(headers: string[], row: string[], mapping: ColumnMap) {
  const name = mappedValue(headers, row, mapping, "name");
  if (name) return name;
  return `${mappedValue(headers, row, mapping, "first")} ${mappedValue(headers, row, mapping, "last")}`.trim();
}

export type ImportDefaults = {
  sourceId?: string;
  categoryId?: string;
  assignedUserId?: string;
};

export async function analyzeImport(user: SessionUser, filename: string, text: string) {
  requirePermission(user, "leads.create");
  if (Buffer.byteLength(text, "utf8") > MAX_BYTES) throw errors.validation("File is too large (max 2 MB)");
  const { headers, rows } = parseCsv(text);
  if (!headers.length) throw errors.validation("Could not read any columns from this file");
  if (rows.length > MAX_ROWS) throw errors.validation(`Too many rows (max ${MAX_ROWS})`);
  return {
    filename: filename.replace(/[^\w.\- ]+/g, "_").slice(0, 180),
    headers,
    rowCount: rows.length,
    sample: rows.slice(0, 8),
    suggested: suggestMapping(headers),
  };
}

export async function previewImport(user: SessionUser, text: string, mapping: ColumnMap) {
  requirePermission(user, "leads.create");
  const { headers, rows } = parseCsv(text);
  if (!Object.values(mapping).includes("name") && !Object.values(mapping).includes("first")) {
    throw errors.validation("Map a column to Name before continuing");
  }
  const errorsOut: { row: number; message: string }[] = [];
  const warnings: { row: number; message: string }[] = [];
  let duplicates = 0;
  let valid = 0;
  const previewRows: {
    num: number;
    name: string;
    contact: string;
    cat: string;
    status: "valid" | "duplicate" | "invalid";
    note: string;
  }[] = [];
  for (let i = 0; i < rows.length; i++) {
    const name = mappedName(headers, rows[i], mapping);
    const email = mappedValue(headers, rows[i], mapping, "email");
    const phone = mappedValue(headers, rows[i], mapping, "phone");
    const catRaw = mappedValue(headers, rows[i], mapping, "category");
    let status: "valid" | "duplicate" | "invalid" = "valid";
    let note = "";
    if (!name) {
      errorsOut.push({ row: i + 2, message: "Name is required" });
      status = "invalid";
      note = "Name is required";
    } else if (email && !normalizeEmail(email)) {
      errorsOut.push({ row: i + 2, message: "Invalid email" });
      status = "invalid";
      note = "Invalid email";
    } else {
      if (phone && !normalizePhone(phone) && phone.replace(/\D/g, "").length < 7) {
        warnings.push({ row: i + 2, message: "Phone may be incomplete" });
      }
      const dups = await findDuplicates(user.organizationId, { email: email || undefined, phone: phone || undefined });
      if (dups.length) {
        duplicates += 1;
        warnings.push({ row: i + 2, message: "Possible duplicate of an existing lead" });
        status = "duplicate";
        note = dups[0].name;
      }
      if (status === "valid") valid += 1;
    }
    if (previewRows.length < 12) {
      previewRows.push({
        num: i + 1,
        name: name || "—",
        contact: email || phone || "—",
        cat: catRaw || "(default)",
        status,
        note,
      });
    }
  }
  return {
    rowCount: rows.length,
    valid,
    errorCount: errorsOut.length,
    duplicateCount: duplicates,
    errors: errorsOut.slice(0, 50),
    warnings: warnings.slice(0, 50),
    rows: previewRows,
  };
}

export async function confirmImport(
  user: SessionUser,
  filename: string,
  text: string,
  mapping: ColumnMap,
  duplicateMode: "skip" | "create" = "skip",
  defaults?: ImportDefaults,
) {
  requirePermission(user, "leads.create");
  const { headers, rows } = parseCsv(text);
  if (rows.length > MAX_ROWS) throw errors.validation(`Too many rows (max ${MAX_ROWS})`);

  const [categories, sources, staff] = await Promise.all([
    prisma.leadCategory.findMany({ where: { organizationId: user.organizationId, archivedAt: null } }),
    prisma.leadSource.findMany({ where: { organizationId: user.organizationId, archivedAt: null } }),
    prisma.user.findMany({ where: { organizationId: user.organizationId, status: "active" } }),
  ]);
  const csvSource = sources.find((s) => s.name === "CSV Import") || sources[0];

  const job = await prisma.importJob.create({
    data: {
      organizationId: user.organizationId,
      userId: user.id,
      filename: filename.replace(/[^\w.\- ]+/g, "_").slice(0, 180),
      status: "processing",
      mapping: JSON.stringify(mapping),
      rowCount: rows.length,
    },
  });

  const report: { row: number; message: string }[] = [];
  let created = 0;
  let skipped = 0;
  let duplicates = 0;
  let failed = 0;

  for (let i = 0; i < rows.length; i++) {
    const name = mappedName(headers, rows[i], mapping);
    const email = mappedValue(headers, rows[i], mapping, "email") || undefined;
    const phone = mappedValue(headers, rows[i], mapping, "phone") || undefined;
    const categoryName = mappedValue(headers, rows[i], mapping, "category");
    const sourceName = mappedValue(headers, rows[i], mapping, "source");
    const message = mappedValue(headers, rows[i], mapping, "message") || undefined;
    const staffName = mappedValue(headers, rows[i], mapping, "assignedStaff");
    try {
      if (!name) {
        skipped += 1;
        report.push({ row: i + 2, message: "Skipped: missing name" });
        continue;
      }
      const dups = await findDuplicates(user.organizationId, { email, phone });
      if (dups.length && duplicateMode === "skip") {
        duplicates += 1;
        skipped += 1;
        report.push({ row: i + 2, message: `Skipped duplicate of ${dups[0].publicId}` });
        continue;
      }
      const category = categoryName
        ? categories.find((c) => c.name.toLowerCase() === categoryName.toLowerCase())
        : categories.find((c) => c.id === defaults?.categoryId);
      const source = sourceName
        ? sources.find((s) => s.name.toLowerCase() === sourceName.toLowerCase())
        : sources.find((s) => s.id === defaults?.sourceId) || csvSource;
      const assignee = staffName
        ? staff.find((s) => s.name.toLowerCase() === staffName.toLowerCase() || s.email.toLowerCase() === staffName.toLowerCase())
        : defaults?.assignedUserId
          ? staff.find((s) => s.id === defaults.assignedUserId)
          : undefined;
      await createLead(
        user,
        {
          name,
          email,
          phone,
          message,
          categoryId: category?.id,
          sourceId: source?.id,
          assignedUserId: assignee?.id,
          forceCreate: duplicateMode === "create",
        },
        user.name,
      );
      created += 1;
    } catch (e) {
      failed += 1;
      report.push({ row: i + 2, message: e instanceof Error ? e.message : "Failed" });
    }
  }

  const done = await prisma.importJob.update({
    where: { id: job.id },
    data: {
      status: "completed",
      createdCount: created,
      skippedCount: skipped,
      duplicateCount: duplicates,
      failedCount: failed,
      errorReport: JSON.stringify(report.slice(0, 200)),
      completedAt: new Date(),
    },
  });

  await writeAudit({
    organizationId: user.organizationId,
    actor: user,
    action: "leads.imported",
    entityType: "import_job",
    entityId: job.id,
    target: filename,
    changeSummary: `${created} created, ${skipped} skipped, ${duplicates} duplicates, ${failed} failed`,
  });
  await notify({
    userId: user.id,
    type: "import",
    title: "Import finished",
    body: `${created} leads created from ${filename}`,
    dedupeKey: `import:${job.id}`,
  });

  return done;
}

export async function listImports(user: SessionUser) {
  requirePermission(user, "leads.create");
  return prisma.importJob.findMany({
    where: { organizationId: user.organizationId },
    orderBy: { createdAt: "desc" },
    take: 25,
    select: {
      id: true,
      filename: true,
      status: true,
      rowCount: true,
      createdCount: true,
      skippedCount: true,
      duplicateCount: true,
      failedCount: true,
      errorReport: true,
      createdAt: true,
      completedAt: true,
    },
  });
}
