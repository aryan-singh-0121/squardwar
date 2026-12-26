-- =============================================================================
-- File: supabase/migrations/20261225_weekly_ff_uid_change.sql
-- Kya Kam Hai (Job): Squad War Migration 20261225: Allow verified Free Fire UID change once every 7 days via Profile Edit
-- Features Controlled: 7-day cooldown tracking on public.profiles, atomic service_role RPC change_verified_freefire_uid, strict trigger guard
-- Tables: Alters public.profiles
-- Logic: RPCs/Functions: public.prevent_locked_profile_mutation, public.change_verified_freefire_uid
-- Security/Perf: Keeps direct client UID/IGN/level mutations blocked; only verified server workflow can rotate UID once per 7 days
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS ff_uid_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS ff_uid_change_count INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_ff_uid_change_count_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_ff_uid_change_count_check
      CHECK (ff_uid_change_count >= 0);
  END IF;
END
$$;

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
  -- or tamper with Free Fire UID cooldown / change counters directly.
  IF NEW.identity_verified IS DISTINCT FROM OLD.identity_verified
     OR NEW.identity_locked IS DISTINCT FROM OLD.identity_locked
     OR NEW.identity_verified_via IS DISTINCT FROM OLD.identity_verified_via
     OR NEW.identity_verified_at IS DISTINCT FROM OLD.identity_verified_at
     OR NEW.ff_uid_updated_at IS DISTINCT FROM OLD.ff_uid_updated_at
     OR NEW.ff_uid_change_count IS DISTINCT FROM OLD.ff_uid_change_count THEN
    RAISE EXCEPTION 'FORBIDDEN: Verification status and UID change cooldown can only be updated by verified server workflows.';
  END IF;

  -- Once a Free Fire UID is bound to an account, direct client table updates cannot swap UID/IGN/level.
  -- Weekly verified UID changes must go through server-verified /api/v1/profile -> change_verified_freefire_uid RPC.
  IF COALESCE(trim(OLD.freefire_uid), '') <> '' THEN
    IF NEW.freefire_uid IS DISTINCT FROM OLD.freefire_uid
       OR (COALESCE(trim(OLD.game_nickname), '') <> '' AND NEW.game_nickname IS DISTINCT FROM OLD.game_nickname)
       OR (OLD.ff_level IS NOT NULL AND NEW.ff_level IS DISTINCT FROM OLD.ff_level) THEN
      RAISE EXCEPTION 'UID_ALREADY_LOCKED: Free Fire UID can only be changed via verified Profile Edit once every 7 days.';
    END IF;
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

CREATE OR REPLACE FUNCTION public.change_verified_freefire_uid(
  p_user_id UUID,
  p_new_uid TEXT,
  p_new_nickname TEXT,
  p_new_level INTEGER DEFAULT NULL,
  p_cooldown_days INTEGER DEFAULT 7
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_clean_uid TEXT := regexp_replace(COALESCE(p_new_uid, ''), '[^0-9]', '', 'g');
  v_clean_nick TEXT := left(trim(COALESCE(p_new_nickname, '')), 40);
  v_clean_level INTEGER := CASE
    WHEN p_new_level IS NULL THEN NULL
    ELSE LEAST(200, GREATEST(1, p_new_level))
  END;
  v_cooldown INTERVAL := make_interval(days => GREATEST(1, COALESCE(p_cooldown_days, 7)));
  v_next_allowed TIMESTAMPTZ;
  v_updated public.profiles%ROWTYPE;
BEGIN
  IF COALESCE(current_setting('role', true), '') <> 'service_role'
     AND COALESCE(current_setting('request.jwt.claim.role', true), '') <> 'service_role' THEN
    RAISE EXCEPTION 'FORBIDDEN: Only verified server endpoints can update Free Fire UID.';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_USER: User ID required.';
  END IF;

  IF v_clean_uid !~ '^[0-9]{8,15}$' THEN
    RAISE EXCEPTION 'INVALID_UID: Enter a valid 8-15 digit Free Fire UID.';
  END IF;

  IF char_length(v_clean_nick) < 2 THEN
    RAISE EXCEPTION 'INVALID_IGN: Verified Free Fire nickname is required.';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND: Profile does not exist.';
  END IF;

  IF v_profile.account_status <> 'active' THEN
    RAISE EXCEPTION 'ACCOUNT_RESTRICTED: Account is not active.';
  END IF;

  IF COALESCE(trim(v_profile.freefire_uid), '') = v_clean_uid THEN
    RETURN v_profile;
  END IF;

  -- Enforce 7-day cooldown when changing an existing bound UID
  IF COALESCE(trim(v_profile.freefire_uid), '') <> '' AND v_profile.ff_uid_updated_at IS NOT NULL THEN
    v_next_allowed := v_profile.ff_uid_updated_at + v_cooldown;
    IF now() < v_next_allowed THEN
      RAISE EXCEPTION 'UID_CHANGE_COOLDOWN: Free Fire UID can only be changed once every 7 days. Next change available at %.',
        to_char(v_next_allowed AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.freefire_uid = v_clean_uid
      AND p.id <> p_user_id
  ) THEN
    RAISE EXCEPTION 'UID_ALREADY_IN_USE: This Free Fire UID is already linked to another Squad War account.';
  END IF;

  PERFORM set_config('app.bypass_profile_lock', 'on', true);

  UPDATE public.profiles
  SET freefire_uid = v_clean_uid,
      game_nickname = v_clean_nick,
      ff_level = v_clean_level,
      ff_uid_updated_at = CASE
        WHEN COALESCE(trim(v_profile.freefire_uid), '') <> '' THEN now()
        ELSE ff_uid_updated_at
      END,
      ff_uid_change_count = CASE
        WHEN COALESCE(trim(v_profile.freefire_uid), '') <> '' THEN COALESCE(ff_uid_change_count, 0) + 1
        ELSE COALESCE(ff_uid_change_count, 0)
      END,
      updated_at = now()
  WHERE id = p_user_id
  RETURNING * INTO v_updated;

  PERFORM set_config('app.bypass_profile_lock', 'off', true);

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.change_verified_freefire_uid(UUID, TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.change_verified_freefire_uid(UUID, TEXT, TEXT, INTEGER, INTEGER) TO service_role;
