CREATE INDEX CONCURRENTLY "audit_pending_refresh_idx" ON "admin_audit_logs" ("created_at", "id")
  WHERE "action" = 'cache.pending';
