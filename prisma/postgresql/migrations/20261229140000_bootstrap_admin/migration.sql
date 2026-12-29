BEGIN;

-- A BEFORE trigger covers Better Auth (password/OAuth) and the direct Passkey
-- insert. RETURNING sees the assigned role. Never trust a supplied role.
CREATE OR REPLACE FUNCTION bootstrap_user_role() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  installed boolean;
  check_users text := format(
    'SELECT EXISTS (SELECT FROM %I.users WHERE deleted_at IS NULL)', TG_TABLE_SCHEMA
  );
BEGIN
  NEW.role := 1;
  IF NEW.deleted_at IS NOT NULL OR NEW.is_suspend THEN
    RETURN NEW;
  END IF;

  EXECUTE check_users INTO installed;
  IF NOT installed THEN
    -- Use a fresh snapshot *after* waiting for the first insert to commit
    -- or roll back. A transaction-wide snapshot cannot safely do that.
    IF current_setting('transaction_isolation') NOT IN ('read committed', 'read uncommitted') THEN
      RAISE EXCEPTION 'Initial registration requires READ COMMITTED';
    END IF;
    PERFORM pg_advisory_xact_lock(TG_RELID::bigint);
    EXECUTE check_users INTO installed;
    IF NOT installed THEN
      NEW.role := 100;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS bootstrap_user_role ON users;
CREATE TRIGGER bootstrap_user_role
  BEFORE INSERT ON users
  FOR EACH ROW EXECUTE FUNCTION bootstrap_user_role();

-- Upgrade existing installations once. Suspended accounts do not qualify
-- for admin, but still count as installed for subsequent registrations.
UPDATE users SET role = 100, updated_at = CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
WHERE id = (
  SELECT id FROM users
  WHERE deleted_at IS NULL AND NOT is_suspend
  ORDER BY created_at ASC, id ASC
  LIMIT 1
)
AND NOT EXISTS (
  SELECT FROM users WHERE role = 100 AND deleted_at IS NULL AND NOT is_suspend
);

COMMIT;
