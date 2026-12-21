-- =============================================================================
-- File: supabase/migrations/0026_profile_otp_verification_lock.sql
-- Kya Kam Hai (Job): Squad War Migration 0026: 1. Track server-verified OTP identity lock on public.profiles
-- Features Controlled: Free Fire UID lock & profile identity columns, Invite-link referral deposit reward tracking
-- Tables: Alters public.profiles
-- Logic: RPCs/Functions: public.prevent_locked_profile_mutation, public.issue_server_withdrawal_otp, public.verify_server_withdrawal_otp
-- Security/Perf: Transaction-safe least-privilege execution
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- =============================================================================
-- Squad War Migration 0026:
-- 1. Track server-verified OTP identity lock on public.profiles
--    (identity_verified, identity_locked, identity_verified_via, identity_verified_at)
-- 2. Database-level immutability trigger preventing locked players from modifying
--    verified profile fields (username, full_name, freefire_uid, game_nickname)
--    or forging verification status flags from client API calls.
-- 3. Service-role-only server OTP helpers on public.user_access_codes without
--    leaking OTP codes into user notifications.
-- =============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS identity_verified BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS identity_locked BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS identity_verified_via TEXT
    CHECK (
      identity_verified_via IS NULL OR
      identity_verified_via IN ('email_otp', 'phone_otp', 'withdrawal_otp', 'password_reset_otp')
    ),
  ADD COLUMN IF NOT EXISTS identity_verified_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.prevent_locked_profile_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF current_setting('role', true) = 'service_role'
     OR current_setting('request.jwt.claim.role', true) = 'service_role'
     OR COALESCE(current_setting('app.bypass_profile_lock', true), '') = 'on' THEN
    RETURN NEW;
  END IF;

  -- Never allow regular authenticated/anon clients to self-mark or unmark OTP verification
  IF NEW.identity_verified IS DISTINCT FROM OLD.identity_verified
     OR NEW.identity_locked IS DISTINCT FROM OLD.identity_locked
     OR NEW.identity_verified_via IS DISTINCT FROM OLD.identity_verified_via
     OR NEW.identity_verified_at IS DISTINCT FROM OLD.identity_verified_at THEN
    RAISE EXCEPTION 'FORBIDDEN: Verification status can only be changed by server OTP verification.';
  END IF;

  IF OLD.identity_locked THEN
    IF NEW.username IS DISTINCT FROM OLD.username
       OR (COALESCE(trim(OLD.full_name), '') <> '' AND NEW.full_name IS DISTINCT FROM OLD.full_name)
       OR (COALESCE(trim(OLD.freefire_uid), '') <> '' AND NEW.freefire_uid IS DISTINCT FROM OLD.freefire_uid)
       OR (COALESCE(trim(OLD.game_nickname), '') <> '' AND NEW.game_nickname IS DISTINCT FROM OLD.game_nickname)
       OR NEW.referral_code IS DISTINCT FROM OLD.referral_code
       OR NEW.referred_by IS DISTINCT FROM OLD.referred_by
       OR NEW.account_status IS DISTINCT FROM OLD.account_status THEN
      RAISE EXCEPTION 'PROFILE_LOCKED: Your profile is OTP-verified and permanently fixed. No further data changes are allowed.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_prevent_locked_mutation ON public.profiles;
CREATE TRIGGER trg_profiles_prevent_locked_mutation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_locked_profile_mutation();

CREATE OR REPLACE FUNCTION public.issue_server_withdrawal_otp(
  p_user_id UUID,
  p_purpose TEXT DEFAULT 'withdrawal_otp'
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $$
DECLARE
  v_raw_int INTEGER;
  v_code TEXT;
  v_expires TIMESTAMPTZ;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_USER';
  END IF;

  v_raw_int := 100000 + (abs(('x' || encode(gen_random_bytes(4), 'hex'))::bit(32)::int) % 900000);
  v_code := v_raw_int::TEXT;
  v_expires := now() + interval '10 minutes';

  DELETE FROM public.user_access_codes
  WHERE user_id = p_user_id AND purpose = p_purpose AND consumed_at IS NULL;

  INSERT INTO public.user_access_codes (user_id, purpose, code_hash, expires_at)
  VALUES (p_user_id, p_purpose, crypt(v_code, gen_salt('bf')), v_expires);

  RETURN v_code;
END;
$$;

REVOKE ALL ON FUNCTION public.issue_server_withdrawal_otp(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_server_withdrawal_otp(UUID, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.verify_server_withdrawal_otp(
  p_user_id UUID,
  p_code TEXT,
  p_purpose TEXT DEFAULT 'withdrawal_otp'
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $$
DECLARE
  v_row_id UUID;
BEGIN
  IF p_user_id IS NULL OR COALESCE(trim(p_code), '') !~ '^[0-9]{6}$' THEN
    RETURN false;
  END IF;

  SELECT id INTO v_row_id
  FROM public.user_access_codes
  WHERE user_id = p_user_id
    AND purpose = p_purpose
    AND consumed_at IS NULL
    AND expires_at > now()
    AND code_hash = crypt(trim(p_code), code_hash)
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF v_row_id IS NULL THEN
    RETURN false;
  END IF;

  UPDATE public.user_access_codes
  SET consumed_at = now()
  WHERE id = v_row_id;

  PERFORM set_config('app.bypass_profile_lock', 'on', true);

  UPDATE public.profiles
  SET identity_verified = true,
      identity_locked = true,
      identity_verified_via = COALESCE(
        identity_verified_via,
        CASE
          WHEN p_purpose IN ('email_otp', 'phone_otp', 'withdrawal_otp', 'password_reset_otp') THEN p_purpose
          ELSE 'withdrawal_otp'
        END
      ),
      identity_verified_at = COALESCE(identity_verified_at, now())
  WHERE id = p_user_id;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_server_withdrawal_otp(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_server_withdrawal_otp(UUID, TEXT, TEXT) TO service_role;
