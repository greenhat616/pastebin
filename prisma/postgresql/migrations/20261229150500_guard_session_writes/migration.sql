BEGIN;
SET LOCAL lock_timeout = '3s';

-- Login checks run before the adapter's INSERT. Serialize that last step with
-- suspension so an in-flight login cannot leave a session behind after revoke.
CREATE FUNCTION guard_session_owner() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  active boolean;
BEGIN
  -- Renewals already hold a session lock. Do not invert the user -> session
  -- lock order. A concurrent suspension deletes that row after renewal.
  EXECUTE format(
    'SELECT true FROM %I.users WHERE id = $1 AND NOT is_suspend AND deleted_at IS NULL %s',
    TG_TABLE_SCHEMA, CASE WHEN TG_OP = 'INSERT' THEN 'FOR SHARE' ELSE '' END
  ) INTO active USING NEW.user_id;
  IF active IS NOT TRUE THEN
    RAISE EXCEPTION 'Inactive session owner' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER guard_session_owner
  BEFORE INSERT OR UPDATE OF user_id, expires_at ON sessions
  FOR EACH ROW EXECUTE FUNCTION guard_session_owner();

COMMIT;
