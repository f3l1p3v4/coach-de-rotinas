CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS private.google_oauth_tokens (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  refresh_token text NOT NULL,
  access_token text,
  access_token_expires_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE private.google_oauth_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.google_oauth_tokens FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.upsert_google_oauth_token(
  p_user_id uuid,
  p_refresh_token text,
  p_access_token text DEFAULT NULL,
  p_expires_at timestamptz DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = private, public, pg_temp
AS $$
BEGIN
  INSERT INTO private.google_oauth_tokens (
    user_id,
    refresh_token,
    access_token,
    access_token_expires_at,
    updated_at
  )
  VALUES (
    p_user_id,
    p_refresh_token,
    p_access_token,
    p_expires_at,
    now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    refresh_token = COALESCE(NULLIF(EXCLUDED.refresh_token, ''), private.google_oauth_tokens.refresh_token),
    access_token = EXCLUDED.access_token,
    access_token_expires_at = EXCLUDED.access_token_expires_at,
    updated_at = now();
END $$;

CREATE OR REPLACE FUNCTION public.get_google_oauth_token(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = private, public, pg_temp
AS $$
DECLARE
  token_row private.google_oauth_tokens;
BEGIN
  SELECT * INTO token_row
  FROM private.google_oauth_tokens
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'refresh_token', token_row.refresh_token,
    'access_token', token_row.access_token,
    'access_token_expires_at', token_row.access_token_expires_at
  );
END $$;

CREATE OR REPLACE FUNCTION public.delete_google_oauth_token(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = private, public, pg_temp
AS $$
BEGIN
  DELETE FROM private.google_oauth_tokens WHERE user_id = p_user_id;
END $$;

REVOKE ALL ON FUNCTION public.upsert_google_oauth_token(uuid, text, text, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_google_oauth_token(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_google_oauth_token(uuid) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.upsert_google_oauth_token(uuid, text, text, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_google_oauth_token(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.delete_google_oauth_token(uuid) TO service_role;