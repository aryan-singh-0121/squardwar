-- =============================================================================
-- File: supabase/migrations/20261225_player_actions_no_aal2.sql
-- Kya Kam Hai (Job): Squad War Migration 20261225: Remove AAL2 TOTP block from player actions (withdrawals & match joins) so authenticator code is only required for password reset/change and admin console operations
-- Features Controlled: Player withdrawals & quick tournament entry without AAL2 interruption while preserving Admin AAL2 and account security checks
-- Tables: None (updates RPC functions only)
-- Logic: RPCs/Functions: public.request_token_withdrawal, public.submit_quick_tournament_entry
-- Security/Perf: Preserves auth.uid(), is_account_active(), pause/freeze checks, atomic wallet balance locking, and least-privilege grants
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.request_token_withdrawal(
  p_amount integer,
  p_upi_id text,
  p_phone_number text DEFAULT ''::text,
  p_account_holder_name text DEFAULT ''::text,
  p_idempotency_key text DEFAULT NULL::text
)
RETURNS withdrawal_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id UUID;
  v_wallet public.token_wallets%ROWTYPE;
  v_existing public.withdrawal_requests%ROWTYPE;
  v_req public.withdrawal_requests%ROWTYPE;
  v_clean_idem TEXT;
  v_clean_phone TEXT;
  v_bal_before INTEGER := 0;
  v_res_before INTEGER := 0;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED';
  END IF;

  IF NOT public.is_account_active(v_user_id) THEN
    RAISE EXCEPTION 'ACCOUNT_RESTRICTED';
  END IF;

  v_clean_idem := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');
  IF v_clean_idem IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.withdrawal_requests
    WHERE idempotency_key = v_clean_idem AND user_id = v_user_id;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  IF p_amount < 50 OR (p_amount % 50) <> 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT: Withdrawal amount must be at least 50 and a multiple of 50 (e.g. 50, 100, 150, 200)';
  END IF;

  v_clean_phone := trim(COALESCE(p_phone_number, ''));
  IF v_clean_phone <> '' AND char_length(regexp_replace(v_clean_phone, '\D', '', 'g')) < 10 THEN
    RAISE EXCEPTION 'INVALID_PHONE: Enter a valid 10-digit phone number or leave phone blank (optional)';
  END IF;

  IF char_length(trim(COALESCE(p_account_holder_name, ''))) < 2 THEN
    RAISE EXCEPTION 'INVALID_HOLDER: Account holder name is required for withdrawal';
  END IF;

  SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = v_user_id FOR UPDATE;
  IF NOT FOUND OR v_wallet.balance < p_amount THEN
    RAISE EXCEPTION 'INSUFFICIENT_AVAILABLE_TOKENS: Available A Tokens: %', COALESCE(v_wallet.balance, 0);
  END IF;

  v_bal_before := v_wallet.balance;
  v_res_before := v_wallet.reserved_balance;

  UPDATE public.token_wallets
  SET balance = balance - p_amount,
      reserved_balance = reserved_balance + p_amount,
      updated_at = now()
  WHERE user_id = v_user_id AND balance >= p_amount
  RETURNING * INTO v_wallet;

  INSERT INTO public.withdrawal_requests (
    user_id, amount, upi_id, phone_number, account_holder_name, status, idempotency_key
  )
  VALUES (
    v_user_id, p_amount, trim(p_upi_id), v_clean_phone, trim(p_account_holder_name), 'pending', v_clean_idem
  )
  RETURNING * INTO v_req;

  INSERT INTO public.token_transactions (
    user_id, tx_type, token_currency, direction, amount, balance_after,
    upi_id, note, withdrawal_request_id, idempotency_key, status
  )
  VALUES (
    v_user_id, 'withdrawal_reserve', 'A', 'debit', p_amount, v_wallet.balance,
    trim(p_upi_id),
    format('Reserved %s A Tokens for withdrawal to %s (%s)', p_amount, trim(p_account_holder_name), trim(p_upi_id)),
    v_req.id, 'wd_res_' || v_req.id::text, 'pending'
  );

  INSERT INTO public.wallet_audit_logs (
    user_id, actor_id, actor_label, action, token_currency, amount,
    balance_before, balance_after, reserved_before, reserved_after,
    reference_id, reason
  )
  VALUES (
    v_user_id, v_user_id, 'player', 'withdrawal_reserved', 'A', p_amount,
    v_bal_before, v_wallet.balance, v_res_before, v_wallet.reserved_balance,
    v_req.id::text, 'Player submitted A-Token withdrawal request'
  );

  RETURN v_req;
END;
$function$;

REVOKE ALL ON FUNCTION public.request_token_withdrawal(integer, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_token_withdrawal(integer, text, text, text, text) TO authenticated, service_role;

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

  IF EXISTS (
    SELECT 1 FROM public.user_admin_controls uac
    WHERE uac.user_id = v_user_id AND (uac.is_paused = true OR uac.is_frozen = true)
  ) THEN
    RAISE EXCEPTION 'ACCOUNT_RESTRICTED: Your account actions are currently paused or frozen';
  END IF;

  v_clean_ign := trim(COALESCE(p_ff_ign, ''));
  v_clean_uid := trim(COALESCE(p_ff_uid, ''));
  v_clean_idem := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');

  IF v_clean_level IS NOT NULL AND (v_clean_level < 1 OR v_clean_level > 200) THEN
    v_clean_level := NULL;
  END IF;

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

  IF v_tournament.registration_end IS NOT NULL AND now() > v_tournament.registration_end THEN
    RAISE EXCEPTION 'REGISTRATION_DEADLINE_PASSED: Tournament registration deadline has passed';
  END IF;

  IF v_tournament.start_at IS NOT NULL AND now() >= v_tournament.start_at THEN
    RAISE EXCEPTION 'TOURNAMENT_ALREADY_STARTED: Tournament has already started';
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
      v_available_a := GREATEST(0, COALESCE(v_wallet.balance, 0));
      IF v_available_a < v_tournament.entry_fee THEN
        RAISE EXCEPTION 'INSUFFICIENT_A_TOKENS: Need % available A Tokens (Available: %)', v_tournament.entry_fee, v_available_a;
      END IF;
      v_bal_before := v_wallet.balance;
      UPDATE public.token_wallets
      SET balance = balance - v_tournament.entry_fee,
          total_spent = total_spent + v_tournament.entry_fee,
          updated_at = now()
      WHERE user_id = v_user_id
        AND balance >= v_tournament.entry_fee
      RETURNING * INTO v_wallet;
      v_pay_ref := 'A-TOKEN-ENTRY';
    END IF;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'CONCURRENT_BALANCE_ERROR: Could not debit tokens atomically';
    END IF;

    v_paid_by_tokens := true;
    v_pay_status := 'verified';
  END IF;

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
