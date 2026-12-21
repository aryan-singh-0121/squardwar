-- =============================================================================
-- File: supabase/migrations/0038_security_audit_hardening.sql
-- Kya Kam Hai (Job): Migration 0038: Security Audit Hardening 1) Restrict global match room auto-release RPC exclusively to service_role
-- Features Controlled: Schema objects, access policies & DB constraints
-- Tables: Creates internal.consumed_captcha_nonces
-- Logic: RPCs/Functions: public.consume_captcha_nonce_once
-- Security/Perf: Indexes: idx_consumed_captcha_nonces_expires_at
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- Migration 0038: Security Audit Hardening
-- 1) Restrict global match room auto-release RPC exclusively to service_role
-- 2) Add Postgres-backed atomic single-use CAPTCHA nonce consumption across serverless instances

REVOKE ALL ON FUNCTION public.release_due_match_rooms() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_due_match_rooms() TO service_role;

CREATE TABLE IF NOT EXISTS internal.consumed_captcha_nonces (
  nonce_hash text PRIMARY KEY,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_consumed_captcha_nonces_expires_at
  ON internal.consumed_captcha_nonces (expires_at);

CREATE OR REPLACE FUNCTION public.consume_captcha_nonce_once(
  p_nonce_hash text,
  p_expires_at timestamptz
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'internal', 'pg_temp'
AS $$
DECLARE
  v_inserted integer := 0;
BEGIN
  IF p_nonce_hash IS NULL OR length(trim(p_nonce_hash)) < 32 OR p_expires_at <= now() THEN
    RETURN false;
  END IF;

  DELETE FROM internal.consumed_captcha_nonces
  WHERE expires_at <= now()
    AND nonce_hash IN (
      SELECT nonce_hash
      FROM internal.consumed_captcha_nonces
      WHERE expires_at <= now()
      LIMIT 100
    );

  INSERT INTO internal.consumed_captcha_nonces (nonce_hash, expires_at)
  VALUES (trim(p_nonce_hash), p_expires_at)
  ON CONFLICT (nonce_hash) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_captcha_nonce_once(text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_captcha_nonce_once(text, timestamptz) TO service_role;
