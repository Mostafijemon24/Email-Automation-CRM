import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { prisma } from "./db";
import { errors } from "./errors";
import { displayRole, type PermissionKey } from "./permissions";

const COOKIE = process.env.AUTH_COOKIE_NAME || "cadence_session";
const MAX_AGE_HOURS = Number(process.env.SESSION_MAX_AGE_HOURS || 72);

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error("AUTH_SECRET must be set (16+ chars)");
  return new TextEncoder().encode(s);
}

export type SessionUser = {
  id: string;
  organizationId: string;
  name: string;
  email: string;
  roleId: string;
  roleKey: string;
  roleName: string;
  color: string;
  status: string;
  permissions: PermissionKey[];
  timezone: string;
  orgName: string;
  currency: string;
};

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

function sessionHours(remember?: boolean) {
  if (remember) return MAX_AGE_HOURS > 0 ? MAX_AGE_HOURS : 720;
  return 12;
}

export async function createSessionToken(userId: string, remember?: boolean) {
  const hours = sessionHours(remember);
  return new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${hours}h`)
    .sign(secret());
}

export async function readSessionUserId(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, secret());
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

function cookieSecure() {
  if (process.env.NODE_ENV === "production") return true;
  return (process.env.APP_URL || "").startsWith("https://");
}

export async function setSessionCookie(userId: string, opts?: { remember?: boolean }) {
  const hours = sessionHours(opts?.remember);
  const token = await createSessionToken(userId, opts?.remember);
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: cookieSecure(),
    path: "/",
    maxAge: hours * 60 * 60,
  });
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.set(COOKIE, "", { httpOnly: true, sameSite: "lax", secure: cookieSecure(), path: "/", maxAge: 0 });
}

function sessionTokenFromRequest(req: NextRequest | Request) {
  if ("cookies" in req && typeof req.cookies?.get === "function") {
    return req.cookies.get(COOKIE)?.value;
  }
  const raw = req.headers.get("cookie") || "";
  const part = raw.split(";").map((s) => s.trim()).find((s) => s.startsWith(`${COOKIE}=`));
  if (!part) return undefined;
  return decodeURIComponent(part.slice(COOKIE.length + 1));
}

export async function loadSession(req?: NextRequest | Request): Promise<SessionUser | null> {
  const token = req ? sessionTokenFromRequest(req) : (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const userId = await readSessionUserId(token);
  if (!userId) return null;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      role: { include: { permissions: { include: { permission: true } } } },
      organization: true,
    },
  });
  if (!user || user.status !== "active") return null;

  return {
    id: user.id,
    organizationId: user.organizationId,
    name: user.name,
    email: user.email,
    roleId: user.roleId,
    roleKey: user.role.key,
    roleName: displayRole(user.email, user.role.key, user.role.name),
    color: user.color,
    status: user.status,
    permissions: user.role.permissions.map((rp) => rp.permission.key as PermissionKey),
    timezone: user.organization.timezone,
    orgName: user.organization.name,
    currency: user.organization.currency,
  };
}

export async function requireSession(req?: NextRequest | Request): Promise<SessionUser> {
  const s = await loadSession(req);
  if (!s) throw errors.unauthorized();
  return s;
}

export function can(user: SessionUser, key: PermissionKey): boolean {
  if (user.roleKey === "owner") return true;
  return user.permissions.includes(key);
}

export function requirePermission(user: SessionUser, key: PermissionKey) {
  if (!can(user, key)) throw errors.forbidden();
}

export function canViewAllLeads(user: SessionUser) {
  return can(user, "leads.view_all");
}
