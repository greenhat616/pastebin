CREATE TABLE "captcha_challenges" (
  "id" UUID PRIMARY KEY,
  "action" TEXT NOT NULL,
  "binding_digest" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "generation" TEXT NOT NULL,
  "policy_version" INTEGER NOT NULL CHECK ("policy_version" > 0),
  "token_digest" TEXT,
  "state" TEXT NOT NULL DEFAULT 'issued' CHECK ("state" IN ('issued', 'verifying', 'consumed')),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "consumed_at" TIMESTAMP(3),
  CHECK (("state" = 'issued') = ("token_digest" IS NULL)),
  CHECK (("state" = 'consumed') = ("consumed_at" IS NOT NULL))
);
CREATE UNIQUE INDEX "captcha_challenges_token_idx"
  ON "captcha_challenges" ("provider", "token_digest") WHERE "token_digest" IS NOT NULL;
CREATE INDEX "captcha_challenges_expiry_idx" ON "captcha_challenges" ("expires_at");
