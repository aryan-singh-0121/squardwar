-- =============================================================================
-- File: supabase/migrations/0029_room_release_timing_and_joined_access.sql
-- Kya Kam Hai (Job): 0029_room_release_timing_and_joined_access.sql Fixes joined-player room access across quick entries (registrations + team_members),
-- Features Controlled: Free Fire UID lock & profile identity columns, Dual-token ledger, 10k admin pool & atomic balance updates, Private room credential storage & scheduled release, Atomic seat booking, switch-seat & cancellation refunds
-- Tables: Core schema helpers/seed
-- Logic: RPCs/Functions: public.submit_quick_tournament_entry, public.get_match_room_credentials, public.release_due_match_rooms, public.admin_cancel_tournament_and_refund
-- Security/Perf: Transaction-safe least-privilege execution
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- 0029_room_release_timing_and_joined_access.sql
-- Fixes joined-player room access across quick entries (registrations + team_members),
-- respects custom admin room release timing (immediate OR X minutes before start),
-- and provides idempotent tournament cancellation + full token refunds.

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
  p_seat_number integer DEFAULT NULL::integer
)
RETURNS registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id UUID;
  v_tournament public.tournaments%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_wallet public.token_wallets%ROWTYPE;
  v_existing_reg public.registrations%ROWTYPE;
  v_registration public.registrations%ROWTYPE;
  v_reserved_slots INTEGER;
  v_clean_ign TEXT;
  v_clean_uid TEXT;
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

  IF char_length(v_clean_ign) < 2 OR char_length(v_clean_ign) > 40 THEN
    RAISE EXCEPTION 'INVALID_IGN: Enter your valid Free Fire Name (2-40 chars)';
  END IF;

  IF v_clean_uid !~ '^[0-9]{10}$' THEN
    RAISE EXCEPTION 'INVALID_UID: Enter a valid 10-digit Free Fire UID';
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

  UPDATE public.profiles
  SET freefire_uid = v_clean_uid,
      game_nickname = v_clean_ign,
      updated_at = now()
  WHERE id = v_user_id;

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

  -- Link joined team automatically to active match rows of this tournament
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


CREATE OR REPLACE FUNCTION public.get_match_room_credentials(p_match_id uuid)
RETURNS TABLE(match_id uuid, room_id text, room_password text, release_at timestamp with time zone)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'internal', 'pg_temp'
AS $function$
DECLARE
  v_user_id UUID;
  v_match public.matches%ROWTYPE;
  v_secret internal.match_room_secrets%ROWTYPE;
  v_is_admin BOOLEAN;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required to view room credentials';
  END IF;

  IF NOT public.is_account_active(v_user_id) THEN
    RAISE EXCEPTION 'ACCOUNT_RESTRICTED: Account is suspended or banned';
  END IF;

  SELECT * INTO v_match FROM public.matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'MATCH_NOT_FOUND: Match not found';
  END IF;

  v_is_admin := public.has_role('super_admin', v_user_id) OR public.has_role('tournament_manager', v_user_id);

  IF NOT v_is_admin THEN
    IF v_match.status IN ('cancelled', 'completed') THEN
      RAISE EXCEPTION 'MATCH_CLOSED: Room credentials are no longer accessible for this match';
    END IF;

    -- Authorized via match_teams OR approved quick registration for this tournament
    IF NOT EXISTS (
      SELECT 1
      FROM public.registrations r
      JOIN public.team_members tm ON tm.team_id = r.team_id AND tm.user_id = v_user_id
      WHERE r.tournament_id = v_match.tournament_id
        AND r.status = 'approved'
        AND (
          EXISTS (SELECT 1 FROM public.match_teams mt WHERE mt.match_id = p_match_id AND mt.team_id = r.team_id)
          OR NOT EXISTS (SELECT 1 FROM public.match_teams mt2 WHERE mt2.match_id = p_match_id)
        )
    ) THEN
      RAISE EXCEPTION 'FORBIDDEN: You are not an approved participant in this match';
    END IF;
  END IF;

  SELECT * INTO v_secret
  FROM internal.match_room_secrets mrs
  WHERE mrs.match_id = p_match_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_CONFIGURED: Room details have not been configured yet';
  END IF;

  IF NOT v_is_admin AND v_match.status NOT IN ('room_released', 'live') THEN
    IF now() < LEAST(v_match.room_release_at, v_secret.release_at) THEN
      RAISE EXCEPTION 'ROOM_NOT_RELEASED: Room credentials will unlock at %', LEAST(v_match.room_release_at, v_secret.release_at);
    END IF;
  END IF;

  RETURN QUERY SELECT v_secret.match_id, v_secret.room_id, v_secret.room_password, v_secret.release_at;
END;
$function$;


CREATE OR REPLACE FUNCTION public.release_due_match_rooms()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'internal', 'pg_temp'
AS $function$
DECLARE
  v_match RECORD;
  v_participant RECORD;
  v_released_count INTEGER := 0;
  v_notified_ids UUID[] := ARRAY[]::UUID[];
BEGIN
  FOR v_match IN
    SELECT m.id, m.match_number, m.map, m.tournament_id, m.scheduled_at, m.room_release_at,
           s.room_id, s.room_password,
           t.title_en, t.title_hi
    FROM public.matches m
    JOIN public.tournaments t ON t.id = m.tournament_id
    JOIN internal.match_room_secrets s ON s.match_id = m.id
    WHERE m.status = 'scheduled'
      AND now() >= LEAST(m.room_release_at, s.release_at)
      AND now() <= m.scheduled_at + interval '4 hours'
    FOR UPDATE OF m
  LOOP
    UPDATE public.matches
    SET status = 'room_released',
        room_release_at = LEAST(room_release_at, now())
    WHERE id = v_match.id;

    v_released_count := v_released_count + 1;

    FOR v_participant IN
      SELECT DISTINCT tm.user_id
      FROM public.registrations r
      JOIN public.team_members tm ON tm.team_id = r.team_id
      WHERE r.tournament_id = v_match.tournament_id
        AND r.status = 'approved'
        AND (
          EXISTS (SELECT 1 FROM public.match_teams mt WHERE mt.match_id = v_match.id AND mt.team_id = r.team_id)
          OR NOT EXISTS (SELECT 1 FROM public.match_teams mt2 WHERE mt2.match_id = v_match.id)
        )
    LOOP
      v_notified_ids := array_append(v_notified_ids, v_participant.user_id);

      INSERT INTO public.notifications (
        user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
      )
      VALUES (
        v_participant.user_id,
        'room_released',
        format('Room ID & Password Released — Match #%s', v_match.match_number),
        format('रूम आईडी और पासवर्ड जारी — मैच #%s', v_match.match_number),
        format('%s (%s) — Room ID: %s • Password: %s. Join the custom room before start time!', v_match.title_en, v_match.map, v_match.room_id, v_match.room_password),
        format('%s (%s) — रूम ID: %s • पासवर्ड: %s। मैच शुरू होने से पहले रूम ज्वाइन करें!', v_match.title_hi, v_match.map, v_match.room_id, v_match.room_password),
        v_match.id,
        format('auto_room_rel_%s_%s', v_match.id, v_participant.user_id)
      )
      ON CONFLICT (dedupe_key) DO NOTHING;
    END LOOP;
  END LOOP;

  RETURN jsonb_build_object(
    'released_count', v_released_count,
    'notified_user_ids', to_jsonb(v_notified_ids)
  );
END;
$function$;


CREATE OR REPLACE FUNCTION public.admin_cancel_tournament_and_refund(
  p_tournament_id uuid,
  p_reason text DEFAULT 'Cancelled by Admin'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_admin_id UUID;
  v_tournament public.tournaments%ROWTYPE;
  v_clean_reason TEXT;
  v_reg RECORD;
  v_wallet public.token_wallets%ROWTYPE;
  v_currency TEXT;
  v_bal_before INTEGER;
  v_idem TEXT;
  v_refunded_count INTEGER := 0;
  v_total_refunded INTEGER := 0;
  v_notified_user_ids UUID[] := ARRAY[]::UUID[];
BEGIN
  v_admin_id := auth.uid();
  IF auth.role() <> 'service_role' THEN
    IF NOT (public.has_role('super_admin', v_admin_id) OR public.has_role('tournament_manager', v_admin_id)) THEN
      RAISE EXCEPTION 'FORBIDDEN: Only authorized admins can cancel tournaments';
    END IF;
    IF NOT public.has_verified_mfa_aal2() THEN
      RAISE EXCEPTION 'MFA_AAL2_REQUIRED: Google Authenticator verification required to cancel tournaments';
    END IF;
  END IF;

  v_clean_reason := COALESCE(NULLIF(trim(COALESCE(p_reason, '')), ''), 'Cancelled by Admin');

  SELECT * INTO v_tournament FROM public.tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'TOURNAMENT_NOT_FOUND';
  END IF;

  IF v_tournament.status = 'completed' THEN
    RAISE EXCEPTION 'TOURNAMENT_COMPLETED: Completed tournaments cannot be cancelled or refunded';
  END IF;

  UPDATE public.tournaments
  SET status = 'cancelled',
      updated_at = now()
  WHERE id = p_tournament_id
  RETURNING * INTO v_tournament;

  UPDATE public.matches
  SET status = 'cancelled'
  WHERE tournament_id = p_tournament_id
    AND status <> 'completed';

  FOR v_reg IN
    SELECT DISTINCT r.*, t.captain_id
    FROM public.registrations r
    JOIN public.teams t ON t.id = r.team_id
    WHERE r.tournament_id = p_tournament_id
      AND r.status IN ('pending', 'approved')
    FOR UPDATE OF r
  LOOP
    v_notified_user_ids := array_append(v_notified_user_ids, v_reg.captain_id);

    IF v_reg.payment_amount IS NOT NULL
       AND v_reg.payment_amount > 0
       AND v_reg.payment_status = 'verified'
       AND v_reg.payment_reference IN ('A-TOKEN-ENTRY', 'AR-TOKEN-ENTRY') THEN
      v_currency := CASE WHEN v_reg.payment_reference = 'AR-TOKEN-ENTRY' THEN 'AR' ELSE 'A' END;
      v_idem := 'match_refund_' || v_reg.id::text;

      IF NOT EXISTS (SELECT 1 FROM public.token_transactions WHERE idempotency_key = v_idem) THEN
        SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = v_reg.captain_id FOR UPDATE;

        IF v_currency = 'AR' THEN
          v_bal_before := COALESCE(v_wallet.ar_balance, 0);
          INSERT INTO public.token_wallets (user_id, ar_balance)
          VALUES (v_reg.captain_id, v_reg.payment_amount)
          ON CONFLICT (user_id) DO UPDATE
          SET ar_balance = public.token_wallets.ar_balance + v_reg.payment_amount,
              total_spent = GREATEST(0, public.token_wallets.total_spent - v_reg.payment_amount),
              updated_at = now()
          RETURNING * INTO v_wallet;
        ELSE
          v_bal_before := COALESCE(v_wallet.balance, 0);
          INSERT INTO public.token_wallets (user_id, balance)
          VALUES (v_reg.captain_id, v_reg.payment_amount)
          ON CONFLICT (user_id) DO UPDATE
          SET balance = public.token_wallets.balance + v_reg.payment_amount,
              total_spent = GREATEST(0, public.token_wallets.total_spent - v_reg.payment_amount),
              updated_at = now()
          RETURNING * INTO v_wallet;
        END IF;

        UPDATE public.registrations
        SET status = 'cancelled',
            payment_status = 'refunded',
            rejection_reason = format('Tournament cancelled: %s', v_clean_reason)
        WHERE id = v_reg.id;

        INSERT INTO public.token_transactions (
          user_id, tx_type, token_currency, direction, amount, balance_after,
          reference_code, tournament_id, registration_id, idempotency_key, status, note, created_by
        )
        VALUES (
          v_reg.captain_id,
          'match_refund',
          v_currency,
          'credit',
          v_reg.payment_amount,
          CASE WHEN v_currency = 'AR' THEN v_wallet.ar_balance ELSE v_wallet.balance END,
          v_reg.payment_reference,
          p_tournament_id,
          v_reg.id,
          v_idem,
          'refunded',
          format('Cancelled Match Refund (+%s %s Tokens) — %s: %s', v_reg.payment_amount, v_currency, v_tournament.title_en, v_clean_reason),
          v_admin_id
        );

        INSERT INTO public.wallet_audit_logs (
          user_id, actor_id, actor_label, action, token_currency, amount,
          balance_before, balance_after, reserved_before, reserved_after,
          reference_id, reason
        )
        VALUES (
          v_reg.captain_id, v_admin_id, COALESCE(v_admin_id::text, 'ffadmin'),
          'admin_cancel_tournament_refund', v_currency, v_reg.payment_amount,
          v_bal_before, CASE WHEN v_currency = 'AR' THEN v_wallet.ar_balance ELSE v_wallet.balance END,
          COALESCE(v_wallet.reserved_balance, 0), COALESCE(v_wallet.reserved_balance, 0),
          p_tournament_id::text, v_clean_reason
        );

        v_refunded_count := v_refunded_count + 1;
        v_total_refunded := v_total_refunded + v_reg.payment_amount;
      END IF;
    ELSE
      UPDATE public.registrations
      SET status = 'cancelled',
          rejection_reason = format('Tournament cancelled: %s', v_clean_reason)
      WHERE id = v_reg.id;
    END IF;

    INSERT INTO public.notifications (
      user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
    )
    VALUES (
      v_reg.captain_id,
      'tournament_cancelled',
      format('Match Cancelled — %s', v_tournament.title_en),
      format('मैच रद्द — %s', v_tournament.title_hi),
      format('%s was cancelled (%s). Any paid A/AR entry tokens have been refunded to your Wallet.', v_tournament.title_en, v_clean_reason),
      format('%s रद्द कर दिया गया (%s)। आपके टोकन वॉलेट में वापस कर दिए गए हैं।', v_tournament.title_hi, v_clean_reason),
      p_tournament_id,
      format('tournament_cancel_%s_%s', p_tournament_id, v_reg.captain_id)
    )
    ON CONFLICT (dedupe_key) DO NOTHING;
  END LOOP;

  INSERT INTO public.admin_activity_logs (admin_id, action, target_type, target_id, reason, new_data)
  VALUES (
    v_admin_id,
    'admin_cancel_tournament_and_refund',
    'tournament',
    p_tournament_id::text,
    v_clean_reason,
    jsonb_build_object('refunded_count', v_refunded_count, 'total_refunded', v_total_refunded)
  );

  RETURN jsonb_build_object(
    'tournament_id', p_tournament_id,
    'status', 'cancelled',
    'refunded_count', v_refunded_count,
    'total_refunded', v_total_refunded,
    'notified_user_ids', to_jsonb(v_notified_user_ids)
  );
END;
$function$;
