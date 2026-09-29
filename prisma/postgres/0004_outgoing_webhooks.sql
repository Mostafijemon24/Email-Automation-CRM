-- Additive. Does not drop data. Safe to run on live PostgreSQL.
CREATE TABLE IF NOT EXISTS "outgoing_webhooks" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "outgoing_webhooks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "outgoing_webhooks_organization_id_is_active_idx"
  ON "outgoing_webhooks"("organization_id", "is_active");

CREATE TABLE IF NOT EXISTS "outgoing_webhook_logs" (
    "id" TEXT NOT NULL,
    "webhook_id" TEXT NOT NULL,
    "lead_id" TEXT,
    "response_status" INTEGER,
    "error" TEXT,
    "payload" TEXT NOT NULL DEFAULT '{}',
    "duration_ms" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "outgoing_webhook_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "outgoing_webhook_logs_webhook_id_created_at_idx"
  ON "outgoing_webhook_logs"("webhook_id", "created_at");
CREATE INDEX IF NOT EXISTS "outgoing_webhook_logs_lead_id_idx"
  ON "outgoing_webhook_logs"("lead_id");

DO $$ BEGIN
  ALTER TABLE "outgoing_webhooks" ADD CONSTRAINT "outgoing_webhooks_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "outgoing_webhook_logs" ADD CONSTRAINT "outgoing_webhook_logs_webhook_id_fkey"
    FOREIGN KEY ("webhook_id") REFERENCES "outgoing_webhooks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "outgoing_webhook_logs" ADD CONSTRAINT "outgoing_webhook_logs_lead_id_fkey"
    FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
