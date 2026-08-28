-- AlterTable
ALTER TABLE "organizations" ADD COLUMN "lead_seq" INTEGER NOT NULL DEFAULT 2400;

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN "dedupe_key" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "notifications_user_id_dedupe_key_key" ON "notifications"("user_id", "dedupe_key");

-- AlterTable
ALTER TABLE "saved_filters" ADD COLUMN "user_id" TEXT;
ALTER TABLE "saved_filters" ADD COLUMN "query" TEXT NOT NULL DEFAULT '{}';

-- CreateIndex
CREATE INDEX "saved_filters_organization_id_user_id_idx" ON "saved_filters"("organization_id", "user_id");

-- CreateTable
CREATE TABLE "staff_invites" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organization_id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role_id" TEXT NOT NULL,
    "invited_by" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" DATETIME NOT NULL,
    "accepted_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "staff_invites_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "staff_invites_invited_by_fkey" FOREIGN KEY ("invited_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "staff_invites_token_hash_key" ON "staff_invites"("token_hash");

-- CreateIndex
CREATE INDEX "staff_invites_organization_id_email_idx" ON "staff_invites"("organization_id", "email");
