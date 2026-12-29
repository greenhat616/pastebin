CREATE INDEX CONCURRENTLY "comments_hidden_idx" ON "comments" ("hidden_at" DESC, "id" DESC)
  WHERE hidden_at IS NOT NULL;
