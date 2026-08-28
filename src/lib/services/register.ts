import { prisma } from "../db";
import { errors } from "../errors";
import { hashPassword, type SessionUser } from "../auth";
import { provisionOrganization } from "../bootstrap";
import { passwordIssues } from "../password-policy";
import { ROLE_KEYS } from "../permissions";
import { isProduction } from "../config";
import { mailConfigured } from "../mail";
import { issueOtp, consumeOtp } from "./otp";
import { writeAudit } from "./activity";

export async function registerOwner(input: {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
  organizationName: string;
  acceptTerms: boolean;
  timezone?: string;
}) {
  if (isProduction() && !mailConfigured()) {
    throw errors.server("Email delivery is not configured");
  }
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const orgName = input.organizationName.trim();
  if (!name) throw errors.validation("Name is required");
  if (!orgName) throw errors.validation("Business name is required");
  if (!input.acceptTerms) throw errors.validation("You must accept the terms to continue");
  if (input.password !== input.confirmPassword) throw errors.validation("Passwords do not match");
  const issues = passwordIssues(input.password);
  if (issues.length) throw errors.validation(issues[0], { issues });

  const pending = await prisma.user.findFirst({
    where: { email, status: "pending_verification" },
    include: { organization: true },
  });
  if (pending) {
    const issued = await issueOtp(email, "register", pending.id);
    return {
      ok: true,
      email,
      organizationName: pending.organization.name,
      mailSent: issued.mailSent,
      previewCode: issued.previewCode,
      resumed: true,
    };
  }

  const org = await provisionOrganization({ name: orgName, timezone: input.timezone });
  const ownerRole = await prisma.role.findUnique({
    where: { organizationId_key: { organizationId: org.id, key: ROLE_KEYS.owner } },
  });
  if (!ownerRole) throw errors.server("Owner role is missing");

  const user = await prisma.user.create({
    data: {
      organizationId: org.id,
      name,
      email,
      passwordHash: await hashPassword(input.password),
      roleId: ownerRole.id,
      status: "pending_verification",
    },
  });
  await writeAudit({
    organizationId: org.id,
    actor: { id: user.id, name, email, roleKey: "owner" } as SessionUser,
    action: "auth.register",
    entityType: "user",
    entityId: user.id,
    target: name,
    changeSummary: "Owner registration pending verification",
  });
  const issued = await issueOtp(email, "register", user.id);
  return {
    ok: true,
    email,
    organizationName: org.name,
    mailSent: issued.mailSent,
    previewCode: issued.previewCode,
    resumed: false,
  };
}

export async function verifyRegistrationOtp(email: string, code: string) {
  const normalized = email.trim().toLowerCase();
  const row = await consumeOtp(normalized, "register", code);
  const user = await prisma.user.findFirst({
    where: {
      email: normalized,
      status: "pending_verification",
      ...(row.userId ? { id: row.userId } : {}),
    },
    orderBy: { createdAt: "desc" },
  });
  if (!user) throw errors.validation("No pending registration for that email");
  await prisma.user.update({
    where: { id: user.id },
    data: { status: "active", emailVerifiedAt: new Date() },
  });
  await writeAudit({
    organizationId: user.organizationId,
    actor: { id: user.id, name: user.name, email: user.email, roleKey: "owner" } as SessionUser,
    action: "auth.email_verified",
    entityType: "user",
    entityId: user.id,
    target: user.name,
  });
  return user;
}

export async function resendRegistrationOtp(email: string) {
  const normalized = email.trim().toLowerCase();
  const user = await prisma.user.findFirst({
    where: { email: normalized, status: "pending_verification" },
    orderBy: { createdAt: "desc" },
  });
  if (!user) {
    return { ok: true };
  }
  const issued = await issueOtp(normalized, "register", user.id);
  return { ok: true, mailSent: issued.mailSent, previewCode: issued.previewCode };
}
