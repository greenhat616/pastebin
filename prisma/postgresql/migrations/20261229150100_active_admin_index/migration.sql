CREATE INDEX CONCURRENTLY "users_active_admin_idx" ON "users" ("id")
  WHERE role = 100 AND NOT is_suspend AND deleted_at IS NULL;
