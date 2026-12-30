-- Expand only. Existing JSONB snapshots, timestamps and indexes remain intact.
BEGIN;
SET LOCAL lock_timeout = '3s';

ALTER TABLE pastes
  ALTER COLUMN content DROP NOT NULL,
  ADD COLUMN inline_backend TEXT,
  ADD COLUMN inline_codec TEXT,
  ADD COLUMN inline_dict_id TEXT,
  ADD COLUMN inline_raw_bytes INTEGER,
  ADD COLUMN inline_sha256 BYTEA,
  ADD COLUMN inline_payload BYTEA;
ALTER TABLE pastes ALTER COLUMN inline_payload SET STORAGE EXTERNAL;
ALTER TABLE pastes ADD CONSTRAINT paste_storage_check CHECK (
  (num_nonnulls(inline_backend, inline_codec, inline_dict_id, inline_raw_bytes,
     inline_sha256, inline_payload) = 0 AND (content IS NOT NULL OR type = 2))
  OR (content IS NULL AND type = 1 AND inline_backend IS NOT NULL
      AND inline_backend = 'pg-inline' AND inline_codec IS NOT NULL
      AND inline_codec IN ('identity', 'gzip') AND inline_dict_id IS NULL
      AND inline_raw_bytes IS NOT NULL AND inline_raw_bytes BETWEEN 0 AND 196605
      AND inline_sha256 IS NOT NULL AND octet_length(inline_sha256) = 32
      AND inline_payload IS NOT NULL AND octet_length(inline_payload) <= inline_raw_bytes)
) NOT VALID;
ALTER TABLE paste_revisions ALTER COLUMN content DROP NOT NULL;

-- JSON writers still use the old triggers. Compact writers publish the
-- projection alongside the manifest, without re-reading any payload.
DROP TRIGGER paste_filenames ON pastes;
CREATE TRIGGER paste_filenames BEFORE INSERT OR UPDATE OF content, filenames ON pastes
FOR EACH ROW WHEN (NEW.content IS NOT NULL) EXECUTE FUNCTION project_paste_filenames();
DROP TRIGGER revision_count ON paste_revisions;
CREATE TRIGGER revision_count BEFORE INSERT OR UPDATE OF content, file_count ON paste_revisions
FOR EACH ROW WHEN (NEW.content IS NOT NULL) EXECUTE FUNCTION project_revision_count();

CREATE TABLE content_blobs (
  paste_id TEXT NOT NULL REFERENCES pastes(id) ON DELETE CASCADE ON UPDATE CASCADE,
  sha256 BYTEA NOT NULL CHECK (octet_length(sha256) = 32),
  backend TEXT NOT NULL CHECK (backend = 'pg-inline'),
  codec TEXT NOT NULL CHECK (codec IN ('identity', 'gzip')),
  dict_id TEXT CHECK (dict_id IS NULL),
  raw_bytes INTEGER NOT NULL CHECK (raw_bytes BETWEEN 0 AND 196605),
  payload BYTEA NOT NULL CHECK (octet_length(payload) <= raw_bytes),
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (paste_id, sha256)
);
ALTER TABLE content_blobs ALTER COLUMN payload SET STORAGE EXTERNAL;

CREATE TABLE paste_revision_files (
  paste_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  ordinal SMALLINT NOT NULL CHECK (ordinal >= 0),
  file_id TEXT,
  filename TEXT NOT NULL,
  syntax TEXT NOT NULL,
  type SMALLINT NOT NULL,
  sha256 BYTEA NOT NULL,
  PRIMARY KEY (paste_id, version, ordinal),
  FOREIGN KEY (paste_id, version) REFERENCES paste_revisions(paste_id, version)
    ON DELETE CASCADE ON UPDATE CASCADE,
  -- Both branches are deleted in the same statement on hard expiry.
  FOREIGN KEY (paste_id, sha256) REFERENCES content_blobs(paste_id, sha256)
    ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX revision_files_blob_idx ON paste_revision_files(paste_id, sha256);
COMMIT;
