-- =============================================================================
-- File: supabase/migrations/20261210_staff_admins_and_ffadmin_fix.sql
-- Kya Kam Hai (Job): SQUAD WAR: Staff Admin (Sub-Admin) Accounts & Main Admin Login Attempt Fix CREATE EXTENSION IF NOT EXISTS pgcrypto;
-- Features Controlled: Staff admin & ffadmin RBAC privilege controls
-- Tables: Creates public.staff_admins
-- Logic: RPCs/Functions: public.verify_ffadmin_db_login, public.upsert_staff_admin_account, public.verify_staff_admin_login
-- Security/Perf: Indexes: idx_staff_admins_username_lower, idx_staff_admins_fixed_email_lower
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- =============================================================================
-- SQUAD WAR: Staff Admin (Sub-Admin) Accounts & Main Admin Login Attempt Fix
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Staff Admin table (created strictly by Father Admin / super_admin)
CREATE TABLE IF NOT EXISTS public.staff_admins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username TEXT NOT NULL,
  fixed_email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  display_name TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by TEXT NOT NULL DEFAULT 'Aryan Singh',
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_admins_username_lower
  ON public.staff_admins (lower(username));

CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_admins_fixed_email_lower
  ON public.staff_admins (lower(fixed_email));

ALTER TABLE public.staff_admins ENABLE ROW LEVEL SECURITY;

-- 2. Fix IP lockout reset bug in verify_ffadmin_db_login when blocked_until expires
CREATE OR REPLACE FUNCTION public.verify_ffadmin_db_login(
  p_username TEXT,
  p_password TEXT,
  p_passcode TEXT,
  p_ip_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_vault public.ffadmin_vault%ROWTYPE;
  v_attempt public.ffadmin_login_attempts%ROWTYPE;
  v_user_key TEXT;
  v_ip TEXT;
  v_failures INTEGER;
  v_blocked_until TIMESTAMPTZ;
  v_creds_ok BOOLEAN := false;
BEGIN
  v_ip := COALESCE(NULLIF(trim(p_ip_key), ''), 'local');
  v_user_key := lower(trim(COALESCE(p_username, ''))) || '::' || v_ip;

  SELECT * INTO v_attempt FROM public.ffadmin_login_attempts WHERE attempt_key = v_ip;
  IF FOUND AND v_attempt.blocked_until IS NOT NULL AND v_attempt.blocked_until > now() THEN
    RETURN jsonb_build_object(
      'ok', false,
      'blocked', true,
      'remaining_attempts', 0,
      'retry_after_seconds', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_attempt.blocked_until - now())))::INTEGER)
    );
  END IF;

  SELECT * INTO v_attempt FROM public.ffadmin_login_attempts WHERE attempt_key = v_user_key;
  IF FOUND AND v_attempt.blocked_until IS NOT NULL AND v_attempt.blocked_until > now() THEN
    RETURN jsonb_build_object(
      'ok', false,
      'blocked', true,
      'remaining_attempts', 0,
      'retry_after_seconds', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_attempt.blocked_until - now())))::INTEGER)
    );
  END IF;

  SELECT * INTO v_vault
  FROM public.ffadmin_vault
  WHERE lower(username) = lower(trim(p_username)) AND is_active = true
  LIMIT 1;

  IF FOUND THEN
    v_creds_ok :=
      (v_vault.password_hash = extensions.crypt(p_password, v_vault.password_hash))
      AND (v_vault.passcode_hash = extensions.crypt(trim(p_passcode), v_vault.passcode_hash));
  END IF;

  IF v_creds_ok THEN
    DELETE FROM public.ffadmin_login_attempts WHERE attempt_key IN (v_ip, v_user_key);
    RETURN jsonb_build_object('ok', true, 'blocked', false, 'username', v_vault.username, 'remaining_attempts', 5);
  END IF;

  v_failures := CASE
    WHEN FOUND AND v_attempt.blocked_until IS NOT NULL AND v_attempt.blocked_until <= now() THEN 1
    ELSE COALESCE(v_attempt.failures, 0) + 1
  END;
  v_blocked_until := CASE WHEN v_failures >= 5 THEN now() + interval '1 hour' ELSE NULL END;

  INSERT INTO public.ffadmin_login_attempts (attempt_key, failures, blocked_until, updated_at)
  VALUES (v_user_key, 1, NULL, now())
  ON CONFLICT (attempt_key) DO UPDATE
  SET failures = CASE
        WHEN public.ffadmin_login_attempts.blocked_until IS NOT NULL AND public.ffadmin_login_attempts.blocked_until <= now() THEN 1
        ELSE public.ffadmin_login_attempts.failures + 1
      END,
      blocked_until = CASE
        WHEN (
          CASE
            WHEN public.ffadmin_login_attempts.blocked_until IS NOT NULL AND public.ffadmin_login_attempts.blocked_until <= now() THEN 1
            ELSE public.ffadmin_login_attempts.failures + 1
          END
        ) >= 5 THEN now() + interval '1 hour'
        ELSE NULL
      END,
      updated_at = now()
  RETURNING * INTO v_attempt;

  INSERT INTO public.ffadmin_login_attempts (attempt_key, failures, blocked_until, updated_at)
  VALUES (v_ip, 1, NULL, now())
  ON CONFLICT (attempt_key) DO UPDATE
  SET failures = CASE
        WHEN public.ffadmin_login_attempts.blocked_until IS NOT NULL AND public.ffadmin_login_attempts.blocked_until <= now() THEN 1
        ELSE public.ffadmin_login_attempts.failures + 1
      END,
      blocked_until = CASE
        WHEN (
          CASE
            WHEN public.ffadmin_login_attempts.blocked_until IS NOT NULL AND public.ffadmin_login_attempts.blocked_until <= now() THEN 1
            ELSE public.ffadmin_login_attempts.failures + 1
          END
        ) >= 5 THEN now() + interval '1 hour'
        ELSE NULL
      END,
      updated_at = now();

  RETURN jsonb_build_object(
    'ok', false,
    'blocked', (v_attempt.failures >= 5),
    'remaining_attempts', GREATEST(0, 5 - v_attempt.failures),
    'retry_after_seconds', CASE WHEN v_attempt.failures >= 5 THEN 3600 ELSE 0 END
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.verify_ffadmin_db_login(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_ffadmin_db_login(TEXT, TEXT, TEXT, TEXT) TO service_role;

-- 3. Staff Admin RPCs
CREATE OR REPLACE FUNCTION public.upsert_staff_admin_account(
  p_id UUID DEFAULT NULL,
  p_username TEXT DEFAULT NULL,
  p_fixed_email TEXT DEFAULT NULL,
  p_password TEXT DEFAULT NULL,
  p_display_name TEXT DEFAULT NULL,
  p_is_active BOOLEAN DEFAULT true,
  p_created_by TEXT DEFAULT 'Aryan Singh'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_row public.staff_admins%ROWTYPE;
  v_clean_username TEXT;
  v_clean_email TEXT;
BEGIN
  v_clean_username := trim(COALESCE(p_username, ''));
  v_clean_email := lower(trim(COALESCE(p_fixed_email, '')));

  IF p_id IS NULL THEN
    IF length(v_clean_username) < 3 THEN
      RAISE EXCEPTION 'Username must be at least 3 characters';
    END IF;
    IF v_clean_email !~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$' THEN
      RAISE EXCEPTION 'Valid fixed Gmail/email is required';
    END IF;
    IF length(COALESCE(p_password, '')) < 8 THEN
      RAISE EXCEPTION 'Password must be at least 8 characters';
    END IF;

    INSERT INTO public.staff_admins (
      username, fixed_email, password_hash, display_name, is_active, created_by
    ) VALUES (
      v_clean_username,
      v_clean_email,
      extensions.crypt(p_password, extensions.gen_salt('bf', 10)),
      NULLIF(trim(COALESCE(p_display_name, '')), ''),
      COALESCE(p_is_active, true),
      COALESCE(NULLIF(trim(p_created_by), ''), 'Aryan Singh')
    )
    RETURNING * INTO v_row;
  ELSE
    UPDATE public.staff_admins
    SET
      username = CASE WHEN length(v_clean_username) >= 3 THEN v_clean_username ELSE username END,
      fixed_email = CASE WHEN length(v_clean_email) >= 5 THEN v_clean_email ELSE fixed_email END,
      password_hash = CASE
        WHEN length(COALESCE(p_password, '')) >= 8 THEN extensions.crypt(p_password, extensions.gen_salt('bf', 10))
        ELSE password_hash
      END,
      display_name = CASE
        WHEN p_display_name IS NOT NULL THEN NULLIF(trim(p_display_name), '')
        ELSE display_name
      END,
      is_active = COALESCE(p_is_active, is_active),
      updated_at = now()
    WHERE id = p_id
    RETURNING * INTO v_row;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Staff admin account not found';
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'username', v_row.username,
    'fixed_email', v_row.fixed_email,
    'display_name', v_row.display_name,
    'is_active', v_row.is_active,
    'created_by', v_row.created_by,
    'last_login_at', v_row.last_login_at,
    'created_at', v_row.created_at,
    'updated_at', v_row.updated_at
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.upsert_staff_admin_account(UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_staff_admin_account(UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.verify_staff_admin_login(
  p_username TEXT,
  p_fixed_email TEXT,
  p_password TEXT,
  p_ip_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_staff public.staff_admins%ROWTYPE;
  v_attempt public.ffadmin_login_attempts%ROWTYPE;
  v_user_key TEXT;
  v_ip_key TEXT;
  v_creds_ok BOOLEAN := false;
BEGIN
  v_ip_key := 'staff_ip::' || COALESCE(NULLIF(trim(p_ip_key), ''), 'local');
  v_user_key := 'staff::' || lower(trim(COALESCE(p_username, ''))) || '::' || v_ip_key;

  SELECT * INTO v_attempt FROM public.ffadmin_login_attempts WHERE attempt_key = v_ip_key;
  IF FOUND AND v_attempt.blocked_until IS NOT NULL AND v_attempt.blocked_until > now() THEN
    RETURN jsonb_build_object(
      'ok', false,
      'blocked', true,
      'remaining_attempts', 0,
      'retry_after_seconds', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_attempt.blocked_until - now())))::INTEGER)
    );
  END IF;

  SELECT * INTO v_attempt FROM public.ffadmin_login_attempts WHERE attempt_key = v_user_key;
  IF FOUND AND v_attempt.blocked_until IS NOT NULL AND v_attempt.blocked_until > now() THEN
    RETURN jsonb_build_object(
      'ok', false,
      'blocked', true,
      'remaining_attempts', 0,
      'retry_after_seconds', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_attempt.blocked_until - now())))::INTEGER)
    );
  END IF;

  SELECT * INTO v_staff
  FROM public.staff_admins
  WHERE lower(username) = lower(trim(COALESCE(p_username, '')))
    AND lower(fixed_email) = lower(trim(COALESCE(p_fixed_email, '')))
    AND is_active = true
  LIMIT 1;

  IF FOUND THEN
    v_creds_ok := (v_staff.password_hash = extensions.crypt(COALESCE(p_password, ''), v_staff.password_hash));
  END IF;

  IF v_creds_ok THEN
    DELETE FROM public.ffadmin_login_attempts WHERE attempt_key IN (v_ip_key, v_user_key);
    UPDATE public.staff_admins SET last_login_at = now() WHERE id = v_staff.id;
    RETURN jsonb_build_object(
      'ok', true,
      'blocked', false,
      'id', v_staff.id,
      'username', v_staff.username,
      'fixed_email', v_staff.fixed_email,
      'display_name', v_staff.display_name,
      'remaining_attempts', 5
    );
  END IF;

  INSERT INTO public.ffadmin_login_attempts (attempt_key, failures, blocked_until, updated_at)
  VALUES (v_user_key, 1, NULL, now())
  ON CONFLICT (attempt_key) DO UPDATE
  SET failures = CASE
        WHEN public.ffadmin_login_attempts.blocked_until IS NOT NULL AND public.ffadmin_login_attempts.blocked_until <= now() THEN 1
        ELSE public.ffadmin_login_attempts.failures + 1
      END,
      blocked_until = CASE
        WHEN (
          CASE
            WHEN public.ffadmin_login_attempts.blocked_until IS NOT NULL AND public.ffadmin_login_attempts.blocked_until <= now() THEN 1
            ELSE public.ffadmin_login_attempts.failures + 1
          END
        ) >= 5 THEN now() + interval '1 hour'
        ELSE NULL
      END,
      updated_at = now()
  RETURNING * INTO v_attempt;

  INSERT INTO public.ffadmin_login_attempts (attempt_key, failures, blocked_until, updated_at)
  VALUES (v_ip_key, 1, NULL, now())
  ON CONFLICT (attempt_key) DO UPDATE
  SET failures = CASE
        WHEN public.ffadmin_login_attempts.blocked_until IS NOT NULL AND public.ffadmin_login_attempts.blocked_until <= now() THEN 1
        ELSE public.ffadmin_login_attempts.failures + 1
      END,
      blocked_until = CASE
        WHEN (
          CASE
            WHEN public.ffadmin_login_attempts.blocked_until IS NOT NULL AND public.ffadmin_login_attempts.blocked_until <= now() THEN 1
            ELSE public.ffadmin_login_attempts.failures + 1
          END
        ) >= 5 THEN now() + interval '1 hour'
        ELSE NULL
      END,
      updated_at = now();

  RETURN jsonb_build_object(
    'ok', false,
    'blocked', (v_attempt.failures >= 5),
    'remaining_attempts', GREATEST(0, 5 - v_attempt.failures),
    'retry_after_seconds', CASE WHEN v_attempt.failures >= 5 THEN 3600 ELSE 0 END
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.verify_staff_admin_login(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_staff_admin_login(TEXT, TEXT, TEXT, TEXT) TO service_role;
