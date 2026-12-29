BEGIN;
SET LOCAL lock_timeout = '3s';

CREATE TABLE "admin_audit_logs" (
  "id" BIGSERIAL PRIMARY KEY,
  "request_id" TEXT NOT NULL,
  "actor_kind" TEXT NOT NULL,
  "actor_id" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "target_type" TEXT NOT NULL,
  "target_id" TEXT NOT NULL,
  "reason" VARCHAR(300) NOT NULL,
  "before_state" JSONB,
  "after_state" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "audit_command_key" ON "admin_audit_logs"
  ("actor_kind", "actor_id", "request_id", "action", "target_type", "target_id");
CREATE INDEX "audit_recent_idx" ON "admin_audit_logs" ("created_at" DESC, "id" DESC);
CREATE INDEX "audit_object_idx" ON "admin_audit_logs"
  ("target_type", "target_id", "created_at" DESC, "id" DESC);
CREATE INDEX "audit_request_idx" ON "admin_audit_logs" ("request_id", "id");

ALTER TABLE "pastes" ADD COLUMN "admin_removed_at" TIMESTAMP(3);
ALTER TABLE "comments" ADD COLUMN "hidden_at" TIMESTAMP(3);
ALTER TABLE "announcements" ADD COLUMN "starts_at" TIMESTAMP(3),
  ADD COLUMN "ends_at" TIMESTAMP(3);

COMMIT;
