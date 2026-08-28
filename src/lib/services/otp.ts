import { prisma } from "../db";
import { errors } from "../errors";
import { generateOtpCode, hashOtp, otpMatches, OTP_MAX_ATTEMPTS, OTP_RESEND_MS, OTP_TTL_MS } from "../otp";
import { sendVerificationEmail, mailConfigured, mockMailEnabled } from "../mail";
import { isProduction } from "../config";

export async function issueOtp(email: string, purpose: string, userId?: string | null) {
  const normalized = email.trim().toLowerCase();
  const latest = await prisma.emailOtp.findFirst({
    where: { email: normalized, purpose, consumedAt: null },
    orderBy: { lastSentAt: "desc" },
  });
  if (latest && Date.now() - latest.lastSentAt.getTime() < OTP_RESEND_MS) {
    throw errors.rateLimited("Please wait before requesting another code");
  }
  if (latest) {
    await prisma.emailOtp.update({
      where: { id: latest.id },
      data: { consumedAt: new Date() },
    });
  }
  const code = generateOtpCode();
  const row = await prisma.emailOtp.create({
    data: {
      email: normalized,
      purpose,
      codeHash: hashOtp(normalized, code),
      expiresAt: new Date(Date.now() + OTP_TTL_MS),
      lastSentAt: new Date(),
      userId: userId || null,
    },
  });
  const mail = await sendVerificationEmail(normalized, code);
  if (isProduction() && !mail.sent) {
    throw errors.server("Could not send verification email");
  }
  return {
    otpId: row.id,
    mailSent: mail.sent,
    previewCode: mockMailEnabled() ? code : undefined,
  };
}

export async function consumeOtp(email: string, purpose: string, code: string) {
  const normalized = email.trim().toLowerCase();
  const digits = code.replace(/\D/g, "");
  if (digits.length !== 6) throw errors.validation("Enter the 6-digit code");
  const row = await prisma.emailOtp.findFirst({
    where: { email: normalized, purpose, consumedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (!row || row.expiresAt < new Date()) {
    throw errors.validation("Code is invalid or expired");
  }
  if (row.attempts >= OTP_MAX_ATTEMPTS) {
    await prisma.emailOtp.update({ where: { id: row.id }, data: { consumedAt: new Date() } });
    throw errors.rateLimited("Too many incorrect codes. Request a new one.");
  }
  if (!otpMatches(normalized, digits, row.codeHash)) {
    await prisma.emailOtp.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
    throw errors.validation("Incorrect code");
  }
  await prisma.emailOtp.update({ where: { id: row.id }, data: { consumedAt: new Date() } });
  return row;
}

export function requireMailInProduction() {
  if (isProduction() && !mailConfigured()) {
    throw errors.server("Email delivery is not configured");
  }
}
