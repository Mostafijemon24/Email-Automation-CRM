/**
 * Production-safe initialization. Never wipes tables. Never creates demo users,
 * Northwind, ingest keys, or leads. First Owner is created via POST /api/setup.
 */
import { prisma } from "../src/lib/db";
import { ensureProductionBootstrap } from "../src/lib/bootstrap";

async function main() {
  const org = await ensureProductionBootstrap();
  const users = await prisma.user.count({ where: { organizationId: org.id } });
  console.log(
    JSON.stringify({
      ok: true,
      organizationId: org.id,
      organizationName: org.name,
      users,
      next: users === 0 ? "POST /api/setup with x-setup-secret" : "owner already present",
    }),
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
