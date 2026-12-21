-- =============================================================================
-- File: supabase/migrations/0041_one_time_ff_uid_lock_and_level.sql
-- Kya Kam Hai (Job): Squad War Migration 0041: 1. Persist verified Free Fire level (ff_level) on public.profiles
-- Features Controlled: Free Fire UID lock & profile identity columns, Dual-token ledger, 10k admin pool & atomic balance updates, Private room credential storage & scheduled release, Atomic seat booking, switch-seat & cancellation refunds (+1 more)
-- Tables: Alters public.profiles
-- Logic: RPCs/Functions: public.prevent_locked_profile_mutation, public.get_tournament_room_seats, public.submit_quick_tournament_entry
-- Security/Perf: Transaction-safe least-privilege execution
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- =============================================================================
-- Squad War Migration 0041:
-- 1. Persist verified Free Fire level (ff_level) on public.profiles
-- 2. Enforce one-time permanent binding per account for freefire_uid,
--    game_nickname, and ff_level (even before withdrawal/password OTP lock)
-- 3. Update submit_quick_tournament_entry to bind UID/IGN/level on first match
--    join and enforce the permanent account UID/IGN on all subsequent joins
-- 4. Update get_tournament_room_seats to prefer permanent profile IGN/UID
--    and return player_level to all viewers
-- =============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS ff_level INTEGER;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_ff_level_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_ff_level_check
      CHECK (ff_level IS NULL OR (ff_level >= 1 AND ff_level <= 200));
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
  IF NEW.identity_verified IS DISTINCT FROM OLD.identity_verified
     OR NEW.identity_locked IS DISTINCT FROM OLD.identity_locked
     OR NEW.identity_verified_via IS DISTINCT FROM OLD.identity_verified_via
     OR NEW.identity_verified_at IS DISTINCT FROM OLD.identity_verified_at THEN
    RAISE EXCEPTION 'FORBIDDEN: Verification status can only be changed by server OTP verification.';
  END IF;

  -- Once a Free Fire UID is bound to an account (via profile or 1st match join),
  -- it is permanently fixed for that account (cannot be changed or swapped).
  IF COALESCE(trim(OLD.freefire_uid), '') <> '' THEN
    IF NEW.freefire_uid IS DISTINCT FROM OLD.freefire_uid
       OR (COALESCE(trim(OLD.game_nickname), '') <> '' AND NEW.game_nickname IS DISTINCT FROM OLD.game_nickname)
       OR (OLD.ff_level IS NOT NULL AND NEW.ff_level IS DISTINCT FROM OLD.ff_level) THEN
      RAISE EXCEPTION 'UID_ALREADY_LOCKED: Free Fire UID is permanently fixed after first verification and cannot be changed.';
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

DROP FUNCTION IF EXISTS public.get_tournament_room_seats(UUID);

CREATE OR REPLACE FUNCTION public.get_tournament_room_seats(p_tournament_id UUID)
RETURNS TABLE (
  seat_number INTEGER,
  registration_id UUID,
  team_name TEXT,
  team_tag TEXT,
  player_ign TEXT,
  player_uid TEXT,
  roster_players JSONB,
  status TEXT,
  captain_id UUID,
  username TEXT,
  player_level INTEGER
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    r.seat_number,
    r.id AS registration_id,
    t.team_name,
    t.team_tag,
    COALESCE(NULLIF(trim(p.game_nickname), ''), NULLIF(trim(r.submitted_ff_ign), ''), tm.game_nickname_snapshot, 'Player') AS player_ign,
    COALESCE(NULLIF(trim(p.freefire_uid), ''), NULLIF(trim(r.submitted_ff_uid), ''), tm.freefire_uid_snapshot, '') AS player_uid,
    COALESCE(r.roster_players, '[]'::jsonb) AS roster_players,
    r.status,
    t.captain_id,
    COALESCE(NULLIF(trim(p.username), ''), 'player') AS username,
    p.ff_level AS player_level
  FROM public.registrations r
  JOIN public.teams t ON t.id = r.team_id
  LEFT JOIN public.team_members tm ON tm.team_id = t.id AND tm.user_id = t.captain_id
  LEFT JOIN public.profiles p ON p.id = t.captain_id
  WHERE r.tournament_id = p_tournament_id
    AND r.status IN ('pending', 'approved')
  ORDER BY COALESCE(r.seat_number, 999999) ASC, r.submitted_at ASC;
$$;

REVOKE ALL ON FUNCTION public.get_tournament_room_seats(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_tournament_room_seats(UUID) TO anon, authenticated, service_role;

DROP FUNCTION IF EXISTS public.submit_quick_tournament_entry(uuid, text, text, text, text, text, text, text, jsonb, integer);

CREATE OR REPLACE FUNCTION public.submit_quick_tournament_entry(
  p_tournament_id uuid,
  p_ff_ign text,
  p_ff_uid text,
  p_payment_reference text DEFAULT NULL::text,
  p_payment_proof_path text DEFAULT NULL::text,
  p_team_name text DEFAULT NULL::text,
  p_token_currency text DEFAULT NULL::text,
  p_idempotency_key text DEFAULT NULL::text,
  p_roster_players jsonb DEFAULT '[]'::jsonb,
  p_seat_number integer DEFAULT NULL::integer,
  p_ff_level integer DEFAULT NULL::integer
)
RETURNS registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id UUID;
  v_profile RECORD;
  v_tournament public.tournaments%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_wallet public.token_wallets%ROWTYPE;
  v_existing_reg public.registrations%ROWTYPE;
  v_registration public.registrations%ROWTYPE;
  v_reserved_slots INTEGER;
  v_clean_ign TEXT;
  v_clean_uid TEXT;
  v_clean_level INTEGER := p_ff_level;
  v_clean_idem TEXT;
  v_team_label TEXT;
  v_paid_by_tokens BOOLEAN := false;
  v_pay_status TEXT := 'not_required';
  v_reg_status TEXT := 'approved';
  v_pay_ref TEXT;
  v_bal_before INTEGER := 0;
  v_available_a INTEGER := 0;
  v_tx_idem TEXT;
  v_roster JSONB := COALESCE(p_roster_players, '[]'::jsonb);
  v_seat INTEGER := p_seat_number;
  v_candidate INTEGER;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Login required';
  END IF;

  IF NOT public.is_account_active(v_user_id) THEN
    RAISE EXCEPTION 'ACCOUNT_RESTRICTED: Your account is suspended or banned';
  END IF;

  v_clean_ign := trim(COALESCE(p_ff_ign, ''));
  v_clean_uid := trim(COALESCE(p_ff_uid, ''));
  v_clean_idem := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');

  IF v_clean_level IS NOT NULL AND (v_clean_level < 1 OR v_clean_level > 200) THEN
    v_clean_level := NULL;
  END IF;

  -- Lock caller's profile row to enforce one-time permanent Free Fire UID binding per account
  SELECT freefire_uid, game_nickname, ff_level
  INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;

  IF COALESCE(trim(v_profile.freefire_uid), '') <> '' THEN
    v_clean_uid := trim(v_profile.freefire_uid);
    IF COALESCE(trim(v_profile.game_nickname), '') <> '' THEN
      v_clean_ign := trim(v_profile.game_nickname);
    END IF;
    IF jsonb_typeof(v_roster) = 'array' AND jsonb_array_length(v_roster) > 0 THEN
      v_roster := jsonb_set(
        v_roster,
        '{0}',
        jsonb_build_object('ign', v_clean_ign, 'uid', v_clean_uid),
        true
      );
    END IF;
  END IF;

  IF char_length(v_clean_ign) < 2 OR char_length(v_clean_ign) > 40 THEN
    RAISE EXCEPTION 'INVALID_IGN: Enter your valid Free Fire Name (2-40 chars)';
  END IF;

  IF v_clean_uid !~ '^[0-9]{6,15}$' THEN
    RAISE EXCEPTION 'INVALID_UID: Enter a valid Free Fire UID (6-15 digits)';
  END IF;

  IF COALESCE(trim(v_profile.freefire_uid), '') = '' THEN
    IF EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.freefire_uid = v_clean_uid AND p.id <> v_user_id
    ) THEN
      RAISE EXCEPTION 'UID_ALREADY_IN_USE: This Free Fire UID is already linked to another Squad War account.';
    END IF;
  END IF;

  IF v_clean_idem IS NOT NULL THEN
    SELECT r.* INTO v_existing_reg
    FROM public.token_transactions tx
    JOIN public.registrations r ON r.id = tx.registration_id
    WHERE tx.idempotency_key = ('join_' || v_clean_idem) AND tx.user_id = v_user_id
    LIMIT 1;
    IF FOUND THEN
      RETURN v_existing_reg;
    END IF;
  END IF;

  SELECT * INTO v_tournament FROM public.tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'TOURNAMENT_NOT_FOUND';
  END IF;

  IF v_tournament.status <> 'registration_open' THEN
    RAISE EXCEPTION 'REGISTRATION_CLOSED: Tournament registration is not open';
  END IF;

  IF v_tournament.is_team_vs_team AND char_length(trim(COALESCE(p_team_name, ''))) < 2 THEN
    RAISE EXCEPTION 'TEAM_NAME_REQUIRED: Enter your Team Name to book a full Team vs Team slot';
  END IF;

  SELECT r.* INTO v_existing_reg
  FROM public.registrations r
  JOIN public.team_members tm ON tm.team_id = r.team_id
  WHERE r.tournament_id = p_tournament_id
    AND tm.user_id = v_user_id
    AND r.status IN ('pending', 'approved')
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'ALREADY_JOINED: You already locked Seat #% in this match room. Tap an empty seat to switch.', COALESCE(v_existing_reg.seat_number, 1);
  END IF;

  SELECT COUNT(*) INTO v_reserved_slots
  FROM public.registrations r
  WHERE r.tournament_id = p_tournament_id AND r.status IN ('pending', 'approved');

  IF v_reserved_slots >= v_tournament.maximum_slots THEN
    RAISE EXCEPTION 'TOURNAMENT_FULL: All slots are filled';
  END IF;

  IF v_seat IS NOT NULL THEN
    IF v_seat < 1 OR v_seat > v_tournament.maximum_slots THEN
      RAISE EXCEPTION 'INVALID_SEAT: Choose a valid seat between 1 and %', v_tournament.maximum_slots;
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.registrations r
      WHERE r.tournament_id = p_tournament_id
        AND r.status IN ('pending', 'approved')
        AND r.seat_number = v_seat
    ) OR EXISTS (
      SELECT 1 FROM public.match_room_seat_overrides o
      WHERE o.tournament_id = p_tournament_id
        AND o.seat_number = v_seat
    ) THEN
      RAISE EXCEPTION 'SEAT_TAKEN: Seat #% is already occupied. Choose an open seat.', v_seat;
    END IF;
  ELSE
    SELECT s INTO v_candidate
    FROM generate_series(1, v_tournament.maximum_slots) AS s
    WHERE NOT EXISTS (
      SELECT 1 FROM public.registrations r
      WHERE r.tournament_id = p_tournament_id
        AND r.status IN ('pending', 'approved')
        AND r.seat_number = s
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.match_room_seat_overrides o
      WHERE o.tournament_id = p_tournament_id
        AND o.seat_number = s
    )
    ORDER BY s ASC
    LIMIT 1;

    IF v_candidate IS NULL THEN
      RAISE EXCEPTION 'TOURNAMENT_FULL: No empty seats remaining';
    END IF;
    v_seat := v_candidate;
  END IF;

  IF v_tournament.entry_fee > 0 THEN
    IF COALESCE(p_token_currency, '') NOT IN ('AR', 'A') THEN
      RAISE EXCEPTION 'TOKEN_ENTRY_REQUIRED: Paid tournaments deduct % Tokens directly from your Wallet.', v_tournament.entry_fee;
    END IF;

    IF NOT public.has_verified_mfa_aal2() THEN
      RAISE EXCEPTION 'MFA_AAL2_REQUIRED: Verify Google Authenticator code before spending Wallet Tokens';
    END IF;

    SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = v_user_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'INSUFFICIENT_WALLET_TOKENS: Need % % Tokens in Wallet', v_tournament.entry_fee, p_token_currency;
    END IF;

    IF p_token_currency = 'AR' THEN
      IF v_wallet.ar_balance < v_tournament.entry_fee THEN
        RAISE EXCEPTION 'INSUFFICIENT_AR_TOKENS: Need % AR Tokens (Available: %)', v_tournament.entry_fee, COALESCE(v_wallet.ar_balance, 0);
      END IF;
      v_bal_before := v_wallet.ar_balance;
      UPDATE public.token_wallets
      SET ar_balance = ar_balance - v_tournament.entry_fee,
          total_spent = total_spent + v_tournament.entry_fee,
          updated_at = now()
      WHERE user_id = v_user_id AND ar_balance >= v_tournament.entry_fee
      RETURNING * INTO v_wallet;
      v_pay_ref := 'AR-TOKEN-ENTRY';
    ELSE
      v_available_a := GREATEST(0, COALESCE(v_wallet.balance, 0) - COALESCE(v_wallet.reserved_balance, 0));
      IF v_available_a < v_tournament.entry_fee THEN
        RAISE EXCEPTION 'INSUFFICIENT_A_TOKENS: Need % available A Tokens (Available: %)', v_tournament.entry_fee, v_available_a;
      END IF;
      v_bal_before := v_wallet.balance;
      UPDATE public.token_wallets
      SET balance = balance - v_tournament.entry_fee,
          total_spent = total_spent + v_tournament.entry_fee,
          updated_at = now()
      WHERE user_id = v_user_id
        AND (balance - COALESCE(reserved_balance, 0)) >= v_tournament.entry_fee
      RETURNING * INTO v_wallet;
      v_pay_ref := 'A-TOKEN-ENTRY';
    END IF;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'CONCURRENT_BALANCE_ERROR: Could not debit tokens atomically';
    END IF;

    v_paid_by_tokens := true;
    v_pay_status := 'verified';
  END IF;

  -- Bind freefire_uid / game_nickname / ff_level only once (first join), never overwrite an existing UID
  IF COALESCE(trim(v_profile.freefire_uid), '') = '' THEN
    PERFORM set_config('app.bypass_profile_lock', 'on', true);
    UPDATE public.profiles
    SET freefire_uid = v_clean_uid,
        game_nickname = v_clean_ign,
        ff_level = COALESCE(v_clean_level, ff_level),
        updated_at = now()
    WHERE id = v_user_id;
    PERFORM set_config('app.bypass_profile_lock', 'off', true);
  ELSIF COALESCE(trim(v_profile.game_nickname), '') = '' OR (v_profile.ff_level IS NULL AND v_clean_level IS NOT NULL) THEN
    PERFORM set_config('app.bypass_profile_lock', 'on', true);
    UPDATE public.profiles
    SET game_nickname = COALESCE(NULLIF(trim(game_nickname), ''), v_clean_ign),
        ff_level = COALESCE(ff_level, v_clean_level),
        updated_at = now()
    WHERE id = v_user_id;
    PERFORM set_config('app.bypass_profile_lock', 'off', true);
  END IF;

  SELECT * INTO v_team
  FROM public.teams
  WHERE tournament_id = p_tournament_id AND captain_id = v_user_id
  LIMIT 1;

  IF NOT FOUND THEN
    v_team_label := COALESCE(NULLIF(trim(COALESCE(p_team_name, '')), ''), v_clean_ign);
    INSERT INTO public.teams (tournament_id, team_name, team_tag, captain_id)
    VALUES (p_tournament_id, left(v_team_label, 48), upper(left(regexp_replace(v_clean_ign, '[^A-Za-z0-9]', '', 'g'), 4)), v_user_id)
    RETURNING * INTO v_team;

    INSERT INTO public.team_members (
      tournament_id, team_id, user_id, role, freefire_uid_snapshot, game_nickname_snapshot
    )
    VALUES (p_tournament_id, v_team.id, v_user_id, 'captain', v_clean_uid, v_clean_ign)
    ON CONFLICT DO NOTHING;
  ELSE
    UPDATE public.team_members
    SET freefire_uid_snapshot = v_clean_uid,
        game_nickname_snapshot = v_clean_ign
    WHERE team_id = v_team.id AND user_id = v_user_id;
  END IF;

  INSERT INTO public.registrations (
    tournament_id, team_id, status, approved_at, payment_status, payment_amount,
    payment_reference, payment_proof_path, submitted_ff_ign, submitted_ff_uid, bot_check_status, roster_players, seat_number
  )
  VALUES (
    p_tournament_id, v_team.id, v_reg_status, now(), v_pay_status, v_tournament.entry_fee,
    NULLIF(v_pay_ref, ''), NULL,
    v_clean_ign, v_clean_uid, 'pending', v_roster, v_seat
  )
  ON CONFLICT (tournament_id, team_id) DO UPDATE
  SET status = v_reg_status,
      approved_at = now(),
      submitted_at = now(),
      rejection_reason = NULL,
      payment_status = v_pay_status,
      payment_amount = v_tournament.entry_fee,
      payment_reference = NULLIF(v_pay_ref, ''),
      submitted_ff_ign = v_clean_ign,
      submitted_ff_uid = v_clean_uid,
      bot_check_status = 'pending',
      roster_players = v_roster,
      seat_number = v_seat
  RETURNING * INTO v_registration;

  INSERT INTO public.match_teams (match_id, team_id)
  SELECT m.id, v_team.id
  FROM public.matches m
  WHERE m.tournament_id = p_tournament_id
    AND m.status IN ('scheduled', 'room_released', 'live')
  ON CONFLICT DO NOTHING;

  IF v_paid_by_tokens THEN
    v_tx_idem := COALESCE(CASE WHEN v_clean_idem IS NOT NULL THEN 'join_' || v_clean_idem END, 'join_reg_' || v_registration.id::text || '_' || extract(epoch FROM now())::bigint);

    INSERT INTO public.token_transactions (
      user_id, tx_type, token_currency, direction, amount, balance_after,
      reference_code, tournament_id, registration_id, idempotency_key, status, note
    )
    VALUES (
      v_user_id,
      CASE WHEN p_token_currency = 'AR' THEN 'ar_entry_fee_spent' ELSE 'match_entry' END,
      p_token_currency,
      'debit',
      v_tournament.entry_fee,
      CASE WHEN p_token_currency = 'AR' THEN v_wallet.ar_balance ELSE v_wallet.balance END,
      v_pay_ref,
      p_tournament_id,
      v_registration.id,
      v_tx_idem,
      'completed',
      CASE
        WHEN v_tournament.is_team_vs_team THEN format('Team vs Team Seat #%s: %s (%s %s Tokens • 1-Pay)', v_seat, v_tournament.title_en, v_tournament.entry_fee, p_token_currency)
        ELSE format('Match Seat #%s: %s (%s %s Tokens)', v_seat, v_tournament.title_en, v_tournament.entry_fee, p_token_currency)
      END
    );

    INSERT INTO public.wallet_audit_logs (
      user_id, actor_id, actor_label, action, token_currency, amount,
      balance_before, balance_after, reserved_before, reserved_after,
      reference_id, reason
    )
    VALUES (
      v_user_id, v_user_id, 'player', 'match_entry_debit', p_token_currency, v_tournament.entry_fee,
      v_bal_before, CASE WHEN p_token_currency = 'AR' THEN v_wallet.ar_balance ELSE v_wallet.balance END,
      COALESCE(v_wallet.reserved_balance, 0), COALESCE(v_wallet.reserved_balance, 0),
      v_registration.id::text,
      format('Confirmed Seat #%s in tournament %s', v_seat, v_tournament.title_en)
    );
  END IF;

  INSERT INTO public.notifications (
    user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
  )
  VALUES (
    v_user_id,
    'registration_received',
    format('Seat #%s Joined — %s', v_seat, v_tournament.title_en),
    format('सीट #%s कन्फर्म — %s', v_seat, v_tournament.title_hi),
    format('Confirmed Seat #%s in %s (FF IGN: %s • UID: %s). Room ID & Password will unlock here automatically when released.', v_seat, v_tournament.title_en, v_clean_ign, v_clean_uid),
    format('%s में आपकी सीट #%s (FF ID: %s) कन्फर्म हो गई है।', v_tournament.title_hi, v_seat, v_clean_ign),
    v_registration.id,
    format('quick_entry_%s_%s', v_registration.id, extract(epoch FROM now())::bigint)
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN v_registration;
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_quick_tournament_entry(uuid, text, text, text, text, text, text, text, jsonb, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_quick_tournament_entry(uuid, text, text, text, text, text, text, text, jsonb, integer, integer) TO authenticated, service_role;
