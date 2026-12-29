CREATE INDEX CONCURRENTLY "pastes_removed_idx" ON "pastes" ("admin_removed_at" DESC, "id" DESC)
  WHERE admin_removed_at IS NOT NULL;
