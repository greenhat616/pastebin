-- Until this release the mail editor had no verification control. Preserve all
-- delivery switches and limits, including a disabled or unconfigured sender.
UPDATE "site_settings"
SET "value" = jsonb_set("value", '{verification}', '"optional"'::jsonb),
    "version" = "version" + 1,
    "updated_at" = (clock_timestamp() AT TIME ZONE 'UTC'),
    "updated_by" = 'migration'
WHERE "key" = 'mail' AND "schema_version" = 1
  AND "value"->>'verification' = 'off'
  AND "value"->>'requiredSince' IS NULL
  AND "value"->>'graceUntil' IS NULL;
