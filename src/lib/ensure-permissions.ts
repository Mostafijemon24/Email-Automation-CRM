import { prisma } from "./db";
import { PERMISSIONS, ROLE_PERMISSION_MAP, type PermissionKey } from "./permissions";

export async function ensurePermissions() {
  for (const p of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { key: p.key },
      update: { description: p.description, groupName: p.groupName },
      create: p,
    });
  }
  const all = await prisma.permission.findMany();
  const byKey = Object.fromEntries(all.map((p) => [p.key, p.id]));
  const roles = await prisma.role.findMany();
  for (const role of roles) {
    const wanted = ROLE_PERMISSION_MAP[role.key] as PermissionKey[] | undefined;
    if (!wanted) continue;
    for (const key of wanted) {
      const permissionId = byKey[key];
      if (!permissionId) continue;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId } },
        update: {},
        create: { roleId: role.id, permissionId },
      });
    }
  }
}
