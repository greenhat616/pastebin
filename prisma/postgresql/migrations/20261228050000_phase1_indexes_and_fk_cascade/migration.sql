-- Phase 1: Normalize indexes, autoincrement defaults, and Comment FK cascade rules

-- Ensure historical authenticators(user_id) index exists
CREATE INDEX IF NOT EXISTS "user_id" ON "authenticators"("user_id");

-- Add Paste query & cleanup indexes
CREATE INDEX IF NOT EXISTS "pastes_user_id_created_at_idx" ON "pastes"("user_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "pastes_expired_at_idx" ON "pastes"("expired_at");

-- Add autoincrement defaults for comments.id and notifications.id
CREATE SEQUENCE IF NOT EXISTS "comments_id_seq";
ALTER TABLE "comments" ALTER COLUMN "id" SET DEFAULT nextval('"comments_id_seq"');
ALTER SEQUENCE "comments_id_seq" OWNED BY "comments"."id";
SELECT setval('"comments_id_seq"', COALESCE((SELECT MAX("id") FROM "comments"), 0) + 1, false);

CREATE SEQUENCE IF NOT EXISTS "notifications_id_seq";
ALTER TABLE "notifications" ALTER COLUMN "id" SET DEFAULT nextval('"notifications_id_seq"');
ALTER SEQUENCE "notifications_id_seq" OWNED BY "notifications"."id";
SELECT setval('"notifications_id_seq"', COALESCE((SELECT MAX("id") FROM "notifications"), 0) + 1, false);

-- Align notifications.user_ids with User.id (cuid TEXT)
ALTER TABLE "notifications" ALTER COLUMN "user_ids" TYPE TEXT[] USING "user_ids"::text[];

-- Upgrade Comment foreign keys from RESTRICT to CASCADE and add lookup indexes
ALTER TABLE "comments" DROP CONSTRAINT IF EXISTS "comments_paste_id_fkey";
ALTER TABLE "comments" ADD CONSTRAINT "comments_paste_id_fkey"
  FOREIGN KEY ("paste_id") REFERENCES "pastes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "comments" DROP CONSTRAINT IF EXISTS "comments_user_id_fkey";
ALTER TABLE "comments" ADD CONSTRAINT "comments_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "comments_paste_id_idx" ON "comments"("paste_id");
CREATE INDEX IF NOT EXISTS "comments_user_id_idx" ON "comments"("user_id");
