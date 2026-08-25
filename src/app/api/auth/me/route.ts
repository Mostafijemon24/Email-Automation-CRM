import { loadSession } from "@/lib/auth";
import { json } from "@/lib/http";

export async function GET() {
  const user = await loadSession();
  if (!user) return json({ user: null }, 401);
  return json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      roleKey: user.roleKey,
      roleName: user.roleName,
      color: user.color,
      permissions: user.permissions,
      orgName: user.orgName,
      timezone: user.timezone,
    },
  });
}
