CREATE INDEX CONCURRENTLY "announcements_live_idx" ON "announcements" ("pinned" DESC, "starts_at" DESC, "id" DESC)
  WHERE deleted_at IS NULL AND starts_at IS NOT NULL;
