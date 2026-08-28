import { prisma } from "./db";

export async function findUsersByEmail(
  email: string,
  opts?: { statuses?: string[]; organizationHint?: string | null },
) {
  const normalized = email.trim().toLowerCase();
  const statuses = opts?.statuses || ["active"];
  const rows = await prisma.user.findMany({
    where: { email: normalized, status: { in: statuses } },
    include: { organization: { select: { id: true, name: true } } },
  });
  const hint = opts?.organizationHint?.trim();
  if (!hint) return rows;
  const h = hint.toLowerCase();
  return rows.filter(
    (u) => u.organizationId === hint || u.organization.name.toLowerCase() === h,
  );
}
