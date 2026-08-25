import { prisma } from "@/lib/db";
import { json } from "@/lib/http";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return json({ ok: true, service: "cadence", time: new Date().toISOString() });
  } catch {
    return json({ ok: false, service: "cadence" }, 503);
  }
}
