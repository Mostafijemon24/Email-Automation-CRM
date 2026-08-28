import { NextRequest } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { prisma } from "@/lib/db";
import { handleError, json, readJson } from "@/lib/http";
import { hashPassword } from "@/lib/auth";
import { errors } from "@/lib/errors";

const schema = z.object({
  token: z.string().min(16),
  password: z.string().min(8),
});

export async function POST(req: NextRequest) {
  try {
    const { token, password } = schema.parse(await readJson(req));
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const row = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });
    if (!row || row.usedAt || row.expiresAt < new Date()) {
      throw errors.validation("Reset link is invalid or expired");
    }
    const passwordHash = await hashPassword(password);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: row.userId },
        data: { passwordHash, status: "active" },
      }),
      prisma.passwordResetToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
    ]);
    return json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
