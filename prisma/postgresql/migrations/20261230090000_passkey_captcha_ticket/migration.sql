-- Null outside the short handoff from CAPTCHA to anonymous WebAuthn.
ALTER TABLE "captcha_challenges" ADD COLUMN "passkey_ticket_digest" TEXT;
ALTER TABLE "captcha_challenges" ADD CONSTRAINT "passkey_ticket_scope"
  CHECK ("passkey_ticket_digest" IS NULL OR ("action" = 'signup_passkey' AND "state" = 'consumed'));
