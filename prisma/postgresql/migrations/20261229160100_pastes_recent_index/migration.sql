CREATE INDEX CONCURRENTLY "pastes_recent_idx" ON "pastes" ("created_at" DESC, "id" DESC);
