CREATE SCHEMA IF NOT EXISTS private;
GRANT USAGE ON SCHEMA private TO service_role;

CREATE TABLE IF NOT EXISTS private.password_login_attempts (
  attempt_key text PRIMARY KEY,
  window_started_at timestamptz NOT NULL,
  attempt_count smallint NOT NULL CHECK (attempt_count BETWEEN 1 AND 5)
);
CREATE INDEX IF NOT EXISTS password_login_attempts_window_idx
  ON private.password_login_attempts (window_started_at);
ALTER TABLE private.password_login_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.password_login_attempts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON private.password_login_attempts TO service_role;

CREATE OR REPLACE FUNCTION public.reserve_password_login_attempt(p_attempt_key text)
RETURNS timestamptz
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  attempted_at timestamptz := clock_timestamp();
  reserved_window timestamptz;
BEGIN
  INSERT INTO private.password_login_attempts AS history
    (attempt_key, window_started_at, attempt_count)
  VALUES (p_attempt_key, attempted_at, 1)
  ON CONFLICT (attempt_key) DO UPDATE
    SET attempt_count = CASE WHEN history.window_started_at <= attempted_at - interval '10 minutes'
      THEN 1 ELSE history.attempt_count + 1 END,
        window_started_at = CASE WHEN history.window_started_at <= attempted_at - interval '10 minutes'
      THEN attempted_at ELSE history.window_started_at END
    WHERE history.window_started_at <= attempted_at - interval '10 minutes'
       OR history.attempt_count < 5
  RETURNING window_started_at INTO reserved_window;

  -- Remove expired entries opportunistically without locking active windows.
  IF random() < 0.02 THEN
    DELETE FROM private.password_login_attempts h
    WHERE h.attempt_key IN (
      SELECT x.attempt_key FROM private.password_login_attempts x
      WHERE x.window_started_at < attempted_at - interval '1 day'
      ORDER BY x.window_started_at LIMIT 100 FOR UPDATE SKIP LOCKED
    );
  END IF;
  RETURN reserved_window;
END;
$$;

CREATE OR REPLACE FUNCTION public.clear_password_login_attempts(p_attempt_key text, p_window timestamptz)
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
  DELETE FROM private.password_login_attempts
  WHERE attempt_key = p_attempt_key AND window_started_at = p_window;
$$;

REVOKE ALL ON FUNCTION public.reserve_password_login_attempt(text),
  public.clear_password_login_attempts(text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_password_login_attempt(text),
  public.clear_password_login_attempts(text, timestamptz) TO service_role;
