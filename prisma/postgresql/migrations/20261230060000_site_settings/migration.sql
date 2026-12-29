CREATE TABLE "site_settings" (
  "key" TEXT PRIMARY KEY CHECK ("key" IN ('mail', 'captcha', 'display')),
  "value" JSONB NOT NULL CHECK (jsonb_typeof("value") = 'object'),
  "schema_version" INTEGER NOT NULL DEFAULT 1 CHECK ("schema_version" > 0),
  "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version" > 0),
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_by" TEXT NOT NULL
);

-- Only preserve password recovery on an existing installation with a
-- configured sender. Fresh databases and direct SQL installs start disabled.
WITH legacy AS (
  SELECT COALESCE(current_setting('pesto.resend_configured', true) = 'on', false)
    AND EXISTS (SELECT 1 FROM "users") AS enabled
)
INSERT INTO "site_settings" ("key", "value", "updated_by")
SELECT 'mail', jsonb_build_object(
  'enabled', enabled, 'passwordReset', enabled, 'verification', 'off',
  'requiredSince', NULL, 'graceUntil', NULL,
  'limits', jsonb_build_object('resetPerAddressHour', 3, 'verifyPerDay', 5)
), 'migration' FROM legacy
UNION ALL SELECT 'captcha', '{
  "actions": {
    "login_password": false, "signup_password": false, "signup_passkey": false,
    "reset_request": false, "reset_complete": false, "verify_resend": false,
    "snippet_guest": false, "snippet_member": false, "gist_create": false,
    "gist_revision": false, "comment_create": false, "comment_reply": false,
    "comment_edit": false
  },
  "exemptVerified": [], "exemptAdmin": []
}'::jsonb, 'migration'
UNION ALL SELECT 'display', '{"blogUrl":null,"hitokotoEnabled":true}'::jsonb, 'migration';

CREATE TABLE "action_rate_buckets" (
  "scope" TEXT NOT NULL,
  "subject_digest" TEXT NOT NULL,
  "window_start" TIMESTAMP(3) NOT NULL,
  "count" INTEGER NOT NULL DEFAULT 1 CHECK ("count" > 0),
  "expires_at" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("scope", "subject_digest", "window_start")
);
CREATE INDEX "action_rate_buckets_expiry_idx" ON "action_rate_buckets" ("expires_at");
