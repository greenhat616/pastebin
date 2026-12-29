ALTER TABLE "pastes" ADD COLUMN IF NOT EXISTS "language_stats" JSONB;

-- Include temporarily removed rows so restoring a Gist preserves its breakdown.
UPDATE "pastes" AS p
SET "language_stats" = CASE
  WHEN p.type = 2 AND CASE WHEN jsonb_typeof(p.content) = 'array'
    THEN jsonb_array_length(p.content) > 1 ELSE false END
  THEN (
    SELECT jsonb_object_agg(lang, n)
    FROM (
      SELECT coalesce(nullif(btrim(file->>'syntax'), ''), nullif(btrim(p.syntax), ''), 'text') AS lang,
             count(*) AS n
      FROM jsonb_array_elements(p.content) AS file
      GROUP BY 1
    ) counts
  )
  ELSE jsonb_build_object(coalesce(nullif(btrim(p.syntax), ''), 'text'), 1)
END
WHERE p.language_stats IS NULL
  AND (p.deleted_at IS NULL OR p.admin_removed_at IS NOT NULL)
  AND (p.expired_at IS NULL OR p.expired_at > (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'));
