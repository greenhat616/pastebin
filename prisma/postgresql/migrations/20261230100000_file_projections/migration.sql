-- Install the projections before deploying readers. Old clients and direct
-- imports also maintain them. No timestamp or snapshot is rewritten by the app.
BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE "pastes" ADD COLUMN "filenames" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "paste_revisions" ADD COLUMN "file_count" INTEGER NOT NULL DEFAULT 0;

CREATE FUNCTION project_paste_filenames() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.filenames := ARRAY(
    SELECT coalesce(file->>'filename', '')
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(NEW.content) = 'array'
      THEN NEW.content ELSE '[]'::jsonb END) WITH ORDINALITY AS f(file, pos)
    ORDER BY pos
  );
  RETURN NEW;
END;
$$;
CREATE TRIGGER paste_filenames BEFORE INSERT OR UPDATE OF content, filenames ON pastes
FOR EACH ROW EXECUTE FUNCTION project_paste_filenames();

CREATE FUNCTION project_revision_count() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.file_count := CASE WHEN jsonb_typeof(NEW.content) = 'array'
    THEN jsonb_array_length(NEW.content) ELSE 0 END;
  RETURN NEW;
END;
$$;
CREATE TRIGGER revision_count BEFORE INSERT OR UPDATE OF content, file_count ON paste_revisions
FOR EACH ROW EXECUTE FUNCTION project_revision_count();
COMMIT;

-- Release the DDL locks before backfill. Triggers compute from the locked
-- row, including concurrent old-writer changes, without touching updated_at.
UPDATE pastes SET filenames = DEFAULT WHERE cardinality(filenames) = 0;
UPDATE paste_revisions SET file_count = DEFAULT WHERE file_count = 0;
