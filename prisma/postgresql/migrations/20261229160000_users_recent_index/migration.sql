CREATE INDEX CONCURRENTLY "users_recent_idx" ON "users" ("created_at" DESC, "id" DESC);
