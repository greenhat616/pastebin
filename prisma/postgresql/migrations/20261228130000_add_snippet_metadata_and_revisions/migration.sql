-- Add snippet metadata excerpt, current_version, and paste_revisions table for Gist dual-mode versioning.

-- 1. Expand `pastes` table with nullable `excerpt`, `current_version`, and default empty `title`.
ALTER TABLE "pastes" ALTER COLUMN "title" SET DEFAULT '';
ALTER TABLE "pastes" ADD COLUMN IF NOT EXISTS "excerpt" TEXT;
ALTER TABLE "pastes" ADD COLUMN IF NOT EXISTS "current_version" INTEGER NOT NULL DEFAULT 1;

-- 2. Create `paste_revisions` table for immutable Gist version snapshots.
CREATE TABLE IF NOT EXISTS "paste_revisions" (
  "id" TEXT NOT NULL,
  "paste_id" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "short_hash" TEXT NOT NULL,
  "message" TEXT NOT NULL DEFAULT '',
  "title" TEXT NOT NULL DEFAULT '',
  "description" TEXT,
  "syntax" TEXT NOT NULL DEFAULT 'text',
  "content" JSONB NOT NULL,
  "author_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "paste_revisions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "paste_revisions_paste_id_fkey" FOREIGN KEY ("paste_id") REFERENCES "pastes"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "paste_revisions_paste_id_version_key" ON "paste_revisions"("paste_id", "version");
CREATE INDEX IF NOT EXISTS "paste_revisions_paste_ver_idx" ON "paste_revisions"("paste_id", "version" DESC);
