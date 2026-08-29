-- CreateTable
CREATE TABLE "oauth_connections" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organization_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "source_id" TEXT,
    "account_id" TEXT NOT NULL DEFAULT '',
    "account_name" TEXT NOT NULL DEFAULT '',
    "page_id" TEXT NOT NULL DEFAULT '',
    "page_name" TEXT NOT NULL DEFAULT '',
    "access_token_enc" TEXT NOT NULL,
    "refresh_token_enc" TEXT NOT NULL DEFAULT '',
    "token_expires_at" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'connected',
    "extra" TEXT NOT NULL DEFAULT '{}',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "oauth_connections_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "oauth_connections_organization_id_provider_source_id_key"
  ON "oauth_connections"("organization_id", "provider", "source_id");
CREATE INDEX "oauth_connections_page_id_idx" ON "oauth_connections"("page_id");
CREATE INDEX "oauth_connections_organization_id_provider_idx" ON "oauth_connections"("organization_id", "provider");
