import crypto from "node:crypto";

function otpPepper() {
  const s = process.env.AUTH_SECRET || "";
  if (s.length < 16) throw new Error("AUTH_SECRET must be set (16+ chars)");
  return s;
}

export function generateOtpCode() {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtp(email: string, code: string) {
  return crypto.createHmac("sha256", otpPepper()).update(`${email.trim().toLowerCase()}:${code}`).digest("hex");
}

export function otpMatches(email: string, code: string, storedHash: string) {
  const a = Buffer.from(hashOtp(email, code));
  const b = Buffer.from(storedHash);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_RESEND_MS = 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
