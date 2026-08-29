import { prisma } from "../db";
import { requirePermission, type SessionUser } from "../auth";
import { encryptSecret, decryptSecret } from "../secret-box";
import { metaConfigured, googleConfigured } from "../oauth/config";

export function oauthPlatformStatus() {
  return { meta: metaConfigured(), google: googleConfigured() };
}

export async function listOauthConnections(user: SessionUser) {
  requirePermission(user, "settings.manage");
  const rows = await prisma.oauthConnection.findMany({
    where: { organizationId: user.organizationId },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((r) => ({
    id: r.id,
    provider: r.provider,
    sourceId: r.sourceId,
    accountName: r.accountName,
    pageName: r.pageName,
    status: r.status,
  }));
}

export async function upsertOauthConnection(input: {
  organizationId: string;
  provider: "meta" | "google";
  sourceId: string;
  accountId: string;
  accountName: string;
  pageId?: string;
  pageName?: string;
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt?: Date | null;
  extra?: Record<string, unknown>;
}) {
  const data = {
    accountId: input.accountId,
    accountName: input.accountName,
    pageId: input.pageId || "",
    pageName: input.pageName || "",
    accessTokenEnc: encryptSecret(input.accessToken),
    refreshTokenEnc: input.refreshToken ? encryptSecret(input.refreshToken) : "",
    tokenExpiresAt: input.tokenExpiresAt || null,
    status: "connected",
    extra: JSON.stringify(input.extra || {}),
  };
  const existing = await prisma.oauthConnection.findFirst({
    where: { organizationId: input.organizationId, provider: input.provider, sourceId: input.sourceId },
  });
  const row = existing
    ? await prisma.oauthConnection.update({ where: { id: existing.id }, data })
    : await prisma.oauthConnection.create({
        data: {
          organizationId: input.organizationId,
          provider: input.provider,
          sourceId: input.sourceId,
          ...data,
        },
      });
  await prisma.leadSource.updateMany({
    where: { id: input.sourceId, organizationId: input.organizationId },
    data: { active: true, archivedAt: null },
  });
  return row;
}

export function connectionAccessToken(row: { accessTokenEnc: string }) {
  return decryptSecret(row.accessTokenEnc);
}

export async function disconnectOauth(user: SessionUser, provider: string, sourceId: string) {
  requirePermission(user, "settings.manage");
  await prisma.oauthConnection.deleteMany({
    where: { organizationId: user.organizationId, provider, sourceId },
  });
  return { ok: true };
}

export async function connectionForPage(pageId: string) {
  return prisma.oauthConnection.findFirst({
    where: { pageId, provider: "meta", status: "connected" },
  });
}
