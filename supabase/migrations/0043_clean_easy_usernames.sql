-- =============================================================================
-- File: supabase/migrations/0043_clean_easy_usernames.sql
-- Purpose: Squad War Migration 0043: 1. Replace raw _uuidhex suffix generation in handle_new_user() with...
-- Operates on Squad War database schema objects.
-- Defines functions/RPCs: public.clean_username_base, public.allocate_clean_username, public.ha...
-- Enforces strict privilege boundaries, idempotency & data integrity.
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- Applied chronologically via migration tooling; keeps production data safe.
-- =============================================================================

-- =============================================================================
-- Squad War Migration 0043:
-- 1. Replace raw _uuidhex suffix generation in handle_new_user() with clean,
--    easy-to-read usernames derived from real full_name / name / email.
-- 2. Backfill existing legacy hex-suffixed & digit-heavy auto usernames safely.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.clean_username_base(p_raw TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_text TEXT;
  v_ascii TEXT;
  v_cand TEXT;
  v_letters TEXT;
  v_digits TEXT;
BEGIN
  v_text := lower(trim(COALESCE(p_raw, '')));
  IF v_text = '' THEN
    RETURN 'player';
  END IF;

  IF position('@' IN v_text) > 1 THEN
    v_text := split_part(v_text, '@', 1);
  END IF;

  IF v_text ~ '_[0-9a-f]{5,8}$' AND v_text ~ '_[0-9a-f]*[0-9][0-9a-f]*$' THEN
    v_text := regexp_replace(v_text, '_[0-9a-f]{5,8}$', '');
  END IF;

  v_ascii := trim(BOTH '_' FROM regexp_replace(regexp_replace(v_text, '[^a-z0-9]+', '_', 'g'), '_+', '_', 'g'));
  IF v_ascii = '' THEN
    RETURN 'player';
  END IF;

  v_cand := trim(BOTH '_' FROM regexp_replace(regexp_replace(v_ascii, '[0-9]{4,}', '', 'g'), '_+', '_', 'g'));
  v_cand := trim(BOTH '_' FROM regexp_replace(regexp_replace(v_cand, '(^|_)[0-9]{3,}(_|$)', '_', 'g'), '_+', '_', 'g'));

  v_letters := regexp_replace(v_cand, '[^a-z]', '', 'g');
  IF char_length(v_letters) < 3 THEN
    v_letters := regexp_replace(v_ascii, '[^a-z]', '', 'g');
    v_digits := regexp_replace(v_ascii, '[^0-9]', '', 'g');
    IF char_length(v_letters) >= 2 THEN
      v_cand := left(v_letters, 12) || left(v_digits, 2);
      IF char_length(v_cand) < 3 THEN
        v_cand := v_letters;
      END IF;
    END IF;
  END IF;

  IF char_length(regexp_replace(v_cand, '[^a-z]', '', 'g')) < 2 THEN
    RETURN 'player';
  END IF;

  v_cand := trim(TRAILING '_' FROM left(v_cand, 20));
  IF char_length(v_cand) < 3 THEN
    RETURN 'player';
  END IF;

  RETURN v_cand;
END;
$$;

CREATE OR REPLACE FUNCTION public.allocate_clean_username(
  p_raw TEXT,
  p_exclude_id UUID DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_base TEXT;
  v_candidate TEXT;
  v_i INTEGER;
BEGIN
  v_base := public.clean_username_base(p_raw);

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE lower(username) = v_base
      AND (p_exclude_id IS NULL OR id <> p_exclude_id)
  ) THEN
    RETURN v_base;
  END IF;

  FOR v_i IN 1..999 LOOP
    v_candidate := left(v_base, 24) || '_' || v_i::text;
    IF NOT EXISTS (
      SELECT 1
      FROM public.profiles
      WHERE lower(username) = v_candidate
        AND (p_exclude_id IS NULL OR id <> p_exclude_id)
    ) THEN
      RETURN v_candidate;
    END IF;
  END LOOP;

  RETURN left(v_base, 20) || '_' || floor(1000 + random() * 9000)::int::text;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_requested TEXT;
  v_full_name TEXT;
  v_meta_name TEXT;
  v_email_local TEXT;
  v_source TEXT;
  v_username TEXT;
  v_lang TEXT;
BEGIN
  v_requested := lower(trim(COALESCE(NEW.raw_user_meta_data ->> 'username', '')));
  v_full_name := trim(COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''));
  v_meta_name := trim(COALESCE(NEW.raw_user_meta_data ->> 'name', ''));
  v_email_local := split_part(COALESCE(NEW.email, ''), '@', 1);
  IF lower(COALESCE(NEW.email, '')) LIKE '%@users.squadwar.local' THEN
    v_email_local := '';
  END IF;

  IF v_requested ~ '^[a-z0-9_]{3,28}$'
     AND NOT (v_requested ~ '_[0-9a-f]{5,8}$' AND v_requested ~ '_[0-9a-f]*[0-9][0-9a-f]*$') THEN
    v_source := v_requested;
  ELSIF char_length(regexp_replace(lower(v_full_name), '[^a-z]', '', 'g')) >= 2 THEN
    v_source := v_full_name;
  ELSIF char_length(regexp_replace(lower(v_meta_name), '[^a-z]', '', 'g')) >= 2 THEN
    v_source := v_meta_name;
  ELSIF char_length(regexp_replace(lower(v_email_local), '[^a-z]', '', 'g')) >= 2 THEN
    v_source := v_email_local;
  ELSE
    v_source := 'player';
  END IF;

  IF v_requested ~ '^[a-z0-9_]{3,28}$'
     AND NOT (v_requested ~ '_[0-9a-f]{5,8}$' AND v_requested ~ '_[0-9a-f]*[0-9][0-9a-f]*$')
     AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE lower(username) = v_requested AND id <> NEW.id) THEN
    v_username := v_requested;
  ELSE
    v_username := public.allocate_clean_username(v_source, NEW.id);
  END IF;

  v_lang := CASE
    WHEN NEW.raw_user_meta_data ->> 'preferred_language' IN ('en', 'hi')
      THEN NEW.raw_user_meta_data ->> 'preferred_language'
    ELSE 'en'
  END;

  INSERT INTO public.profiles (id, username, full_name, preferred_language)
  VALUES (NEW.id, v_username, COALESCE(NULLIF(v_full_name, ''), v_meta_name, ''), v_lang)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.clean_username_base(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.clean_username_base(TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.allocate_clean_username(TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.allocate_clean_username(TEXT, UUID) TO service_role;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  r RECORD;
  v_email_local TEXT;
  v_source TEXT;
  v_new_username TEXT;
BEGIN
  PERFORM set_config('app.bypass_profile_lock', 'on', true);

  FOR r IN
    SELECT
      p.id,
      p.username,
      p.full_name,
      p.game_nickname,
      u.email,
      u.raw_user_meta_data ->> 'full_name' AS meta_full_name,
      u.raw_user_meta_data ->> 'name' AS meta_name
    FROM public.profiles p
    LEFT JOIN auth.users u ON u.id = p.id
    WHERE (p.username ~ '_[0-9a-f]{5,8}$' AND p.username ~ '_[0-9a-f]*[0-9][0-9a-f]*$')
       OR p.username ~ '^[a-z]{1,2}[0-9]{4,}'
       OR p.username ~ '^[0-9]+$'
    ORDER BY p.created_at ASC NULLS LAST
  LOOP
    v_email_local := CASE
      WHEN lower(COALESCE(r.email, '')) LIKE '%@users.squadwar.local' THEN ''
      ELSE split_part(COALESCE(r.email, ''), '@', 1)
    END;

    IF char_length(regexp_replace(lower(COALESCE(r.full_name, '')), '[^a-z]', '', 'g')) >= 2 THEN
      v_source := r.full_name;
    ELSIF char_length(regexp_replace(lower(COALESCE(r.meta_full_name, r.meta_name, '')), '[^a-z]', '', 'g')) >= 2 THEN
      v_source := COALESCE(NULLIF(trim(r.meta_full_name), ''), r.meta_name);
    ELSIF char_length(regexp_replace(lower(COALESCE(r.game_nickname, '')), '[^a-z]', '', 'g')) >= 2 THEN
      v_source := r.game_nickname;
    ELSIF char_length(regexp_replace(lower(v_email_local), '[^a-z]', '', 'g')) >= 2 THEN
      v_source := v_email_local;
    ELSE
      v_source := r.username;
    END IF;

    v_new_username := public.allocate_clean_username(v_source, r.id);
    IF v_new_username IS DISTINCT FROM r.username THEN
      UPDATE public.profiles
      SET username = v_new_username
      WHERE id = r.id;
    END IF;
  END LOOP;
END;
$$;
