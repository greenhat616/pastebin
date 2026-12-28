-- Phase 3 (Expand-Verify-Contract): Better Auth 1.7.32 + @better-auth/passkey 1.7.32
-- Non-destructive incremental expansion: preserves legacy `authenticators` table
-- and `users.password` column as read-only backups during verification window.

-- 1. Expand `users`: preserve old timestamp in `email_verified_at`, add boolean `email_verified`,
--    and relax `password` NOT NULL so Better Auth writes credentials into `accounts`.
ALTER TABLE "users" RENAME COLUMN "email_verified" TO "email_verified_at";
ALTER TABLE "users" ADD COLUMN "email_verified" BOOLEAN NOT NULL DEFAULT false;
UPDATE "users" SET "email_verified" = ("email_verified_at" IS NOT NULL);
ALTER TABLE "users" ALTER COLUMN "password" DROP NOT NULL;

-- 2. Expand `sessions` (historically empty under JWT strategy) to Better Auth columns.
ALTER TABLE "sessions" RENAME COLUMN "session_token" TO "token";
ALTER TABLE "sessions" RENAME COLUMN "expires" TO "expires_at";
ALTER TABLE "sessions" ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "sessions" ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "sessions" ADD COLUMN "ip_address" TEXT;
ALTER TABLE "sessions" ADD COLUMN "user_agent" TEXT;
CREATE INDEX IF NOT EXISTS "sessions_user_id_idx" ON "sessions"("user_id");

-- 3. Expand `accounts` for Better Auth while retaining legacy columns nullable.
ALTER TABLE "accounts" ALTER COLUMN "type" DROP NOT NULL;
ALTER TABLE "accounts" ALTER COLUMN "provider" DROP NOT NULL;
ALTER TABLE "accounts" ALTER COLUMN "provider_account_id" DROP NOT NULL;
ALTER TABLE "accounts" ADD COLUMN "account_id" TEXT;
ALTER TABLE "accounts" ADD COLUMN "provider_id" TEXT;
ALTER TABLE "accounts" ADD COLUMN "access_token_expires_at" TIMESTAMP(3);
ALTER TABLE "accounts" ADD COLUMN "refresh_token_expires_at" TIMESTAMP(3);
ALTER TABLE "accounts" ADD COLUMN "password" TEXT;
ALTER TABLE "accounts" ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "accounts" ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Backfill existing OAuth rows into Better Auth columns.
UPDATE "accounts"
SET
  "account_id" = COALESCE("account_id", "provider_account_id"),
  "provider_id" = COALESCE("provider_id", "provider"),
  "access_token_expires_at" = COALESCE(
    "access_token_expires_at",
    CASE
      WHEN "expires_at" IS NOT NULL THEN to_timestamp("expires_at")
      ELSE NULL
    END
  )
WHERE "account_id" IS NULL OR "provider_id" IS NULL;

-- Backfill ALL existing Argon2id password hashes from `users.password` into `accounts`
-- (provider_id = 'credential'). Intentionally does NOT filter `WHERE password NOT LIKE 'user_%'`
-- because every legacy row stores an Argon2id hash.
INSERT INTO "accounts" (
  "id",
  "user_id",
  "account_id",
  "provider_id",
  "password",
  "created_at",
  "updated_at"
)
SELECT
  'cred_' || u."id",
  u."id",
  u."id",
  'credential',
  u."password",
  u."created_at",
  u."updated_at"
FROM "users" u
WHERE u."password" IS NOT NULL
  AND length(u."password") > 0
  AND NOT EXISTS (
    SELECT 1
    FROM "accounts" a
    WHERE a."user_id" = u."id"
      AND a."provider_id" = 'credential'
  );

ALTER TABLE "accounts" ALTER COLUMN "account_id" SET NOT NULL;
ALTER TABLE "accounts" ALTER COLUMN "provider_id" SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "accounts_provider_id_account_id_key" ON "accounts"("provider_id", "account_id");
CREATE INDEX IF NOT EXISTS "accounts_user_id_idx" ON "accounts"("user_id");

-- 4. Create Better Auth `verifications` table (legacy `verification_tokens` kept untouched).
CREATE TABLE IF NOT EXISTS "verifications" (
  "id" TEXT NOT NULL,
  "identifier" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "verifications_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "verifications_identifier_idx" ON "verifications"("identifier");

-- 5. Create Better Auth `passkeys` table (legacy `authenticators` kept read-only).
CREATE TABLE IF NOT EXISTS "passkeys" (
  "id" TEXT NOT NULL,
  "name" TEXT,
  "public_key" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "credential_id" TEXT NOT NULL,
  "counter" INTEGER NOT NULL DEFAULT 0,
  "device_type" TEXT NOT NULL,
  "backed_up" BOOLEAN NOT NULL,
  "transports" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "aaguid" TEXT,
  CONSTRAINT "passkeys_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "passkeys_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "passkeys_credential_id_key" ON "passkeys"("credential_id");
CREATE INDEX IF NOT EXISTS "passkeys_user_id_idx" ON "passkeys"("user_id");
CREATE INDEX IF NOT EXISTS "passkeys_credential_id_idx" ON "passkeys"("credential_id");

-- Backfill existing Passkey credentials with newline-stripped Base64 public keys:
-- PostgreSQL encode(..., 'base64') wraps lines every 76 chars with '\n', which
-- breaks @better-auth/utils/base64 decoding unless stripped.
INSERT INTO "passkeys" (
  "id",
  "name",
  "public_key",
  "user_id",
  "credential_id",
  "counter",
  "device_type",
  "backed_up",
  "transports",
  "created_at"
)
SELECT
  'pk_' || a."id"::text,
  a."name",
  replace(encode(a."credential_public_key", 'base64'), E'\n', ''),
  a."user_id",
  a."credential_id",
  a."counter",
  a."credential_device_type",
  a."credential_backed_up",
  a."transports",
  a."created_at"
FROM "authenticators" a
WHERE EXISTS (
  SELECT 1 FROM "users" u WHERE u."id" = a."user_id"
)
ON CONFLICT ("credential_id") DO NOTHING;
