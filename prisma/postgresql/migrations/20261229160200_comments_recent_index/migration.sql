CREATE INDEX CONCURRENTLY "comments_recent_idx" ON "comments" ("created_at" DESC, "id" DESC);
