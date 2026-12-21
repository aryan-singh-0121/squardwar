-- =============================================================================
-- File: supabase/migrations/0013_team_vs_team_and_20m_auto_release.sql
-- Kya Kam Hai (Job): Squad War Migration 0013: 1. Team vs Team (Full-Slot 1-Pay Squad Booking) on tournaments, matches & registrations
-- Features Controlled: Free Fire UID lock & profile identity columns, Dual-token ledger, 10k admin pool & atomic balance updates, Private room credential storage & scheduled release, Atomic seat booking, switch-seat & cancellation refunds
-- Tables: Alters public.tournaments, public.matches, public.registrations
-- Logic: RPCs/Functions: public.submit_quick_tournament_entry, public.release_due_match_rooms
-- Security/Perf: Transaction-safe least-privilege execution
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- Squad War Migration 0013:
-- 1. Team vs Team (Full-Slot 1-Pay Squad Booking) on tournaments, matches & registrations
-- 2. Automatic 20-Minute Pre-Match Room Release + Notifications (release_due_match_rooms)

ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS is_team_vs_team BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.matches
  ADD COLUMN IF NOT EXISTS is_team_vs_team BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS roster_players JSONB NOT NULL DEFAULT '[]'::jsonb;

-- ============================================================================
-- 1. UPDATE submit_quick_tournament_entry TO SUPPORT FULL-TEAM 1-PAY BOOKING
-- ============================================================================
DROP FUNCTION IF EXISTS public.submit_quick_tournament_entry(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.submit_quick_tournament_entry(
  p_tournament_id UUID,
  p_ff_ign TEXT,
  p_ff_uid TEXT,
  p_payment_reference TEXT DEFAULT NULL,
  p_payment_proof_path TEXT DEFAULT NULL,
  p_team_name TEXT DEFAULT NULL,
  p_token_currency TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL,
  p_roster_players JSONB DEFAULT '[]'::jsonb
)
RETURNS public.registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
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
  v_clean_utr TEXT;
  v_clean_idem TEXT;
  v_team_label TEXT;
  v_paid_by_tokens BOOLEAN := false;
  v_pay_status TEXT := 'not_required';
  v_reg_status TEXT := 'pending';
  v_pay_ref TEXT;
  v_bal_before INTEGER := 0;
  v_tx_idem TEXT;
  v_roster JSONB := COALESCE(p_roster_players, '[]'::jsonb);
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
    RAISE EXCEPTION 'INVALID_IGN: Enter your valid Free Fire In-Game Name (2-40 chars)';
  END IF;

  IF v_clean_uid !~ '^[0-9]{6,15}$' THEN
    RAISE EXCEPTION 'INVALID_UID: Enter a valid 6-15 digit Free Fire UID / ID Code';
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
    RAISE EXCEPTION 'ALREADY_JOINED: You are already registered in this tournament';
  END IF;

  SELECT COUNT(*) INTO v_reserved_slots
  FROM public.registrations r
  WHERE r.tournament_id = p_tournament_id AND r.status IN ('pending', 'approved');

  IF v_reserved_slots >= v_tournament.maximum_slots THEN
    RAISE EXCEPTION 'TOURNAMENT_FULL: All slots are filled';
  END IF;

  IF v_tournament.entry_fee > 0 AND p_token_currency IN ('AR', 'A') THEN
    IF NOT public.has_verified_mfa_aal2() THEN
      RAISE EXCEPTION 'MFA_AAL2_REQUIRED: Verify Google Authenticator code before spending Wallet Tokens';
    END IF;

    SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = v_user_id FOR UPDATE;
    IF p_token_currency = 'AR' THEN
      IF NOT FOUND OR v_wallet.ar_balance < v_tournament.entry_fee THEN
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
      IF NOT FOUND OR v_wallet.balance < v_tournament.entry_fee THEN
        RAISE EXCEPTION 'INSUFFICIENT_A_TOKENS: Need % A Tokens (Available: %)', v_tournament.entry_fee, COALESCE(v_wallet.balance, 0);
      END IF;
      v_bal_before := v_wallet.balance;
      UPDATE public.token_wallets
      SET balance = balance - v_tournament.entry_fee,
          total_spent = total_spent + v_tournament.entry_fee,
          updated_at = now()
      WHERE user_id = v_user_id AND balance >= v_tournament.entry_fee
      RETURNING * INTO v_wallet;
      v_pay_ref := 'A-TOKEN-ENTRY';
    END IF;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'CONCURRENT_BALANCE_ERROR: Could not debit tokens atomically';
    END IF;

    v_paid_by_tokens := true;
    v_pay_status := 'verified';
  ELSIF v_tournament.entry_fee > 0 THEN
    v_clean_utr := regexp_replace(trim(COALESCE(p_payment_reference, '')), '\D', '', 'g');
    IF v_clean_utr !~ '^[0-9]{12}$' THEN
      RAISE EXCEPTION 'UTR_REQUIRED: Enter a valid 12-digit UPI UTR or join using A/AR Tokens';
    END IF;
    v_pay_status := 'pending_verification';
    v_pay_ref := v_clean_utr;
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
    v_team_label := COALESCE(NULLIF(trim(COALESCE(p_team_name, '')), ''), format('Squad %s', v_clean_ign));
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
    tournament_id, team_id, status, payment_status, payment_amount,
    payment_reference, payment_proof_path, submitted_ff_ign, submitted_ff_uid, bot_check_status, roster_players
  )
  VALUES (
    p_tournament_id, v_team.id, v_reg_status, v_pay_status, v_tournament.entry_fee,
    NULLIF(v_pay_ref, ''), NULLIF(trim(COALESCE(p_payment_proof_path, '')), ''),
    v_clean_ign, v_clean_uid, 'pending', v_roster
  )
  ON CONFLICT (tournament_id, team_id) DO UPDATE
  SET status = v_reg_status,
      submitted_at = now(),
      rejection_reason = NULL,
      payment_status = v_pay_status,
      payment_amount = v_tournament.entry_fee,
      payment_reference = NULLIF(v_pay_ref, ''),
      payment_proof_path = COALESCE(NULLIF(trim(COALESCE(p_payment_proof_path, '')), ''), public.registrations.payment_proof_path),
      submitted_ff_ign = v_clean_ign,
      submitted_ff_uid = v_clean_uid,
      bot_check_status = 'pending',
      roster_players = v_roster
  RETURNING * INTO v_registration;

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
        WHEN v_tournament.is_team_vs_team THEN format('Team vs Team Full Slot: %s (%s %s Tokens • 1-Pay Squad Ticket)', v_tournament.title_en, v_tournament.entry_fee, p_token_currency)
        ELSE format('Match Entry: %s (%s %s Tokens)', v_tournament.title_en, v_tournament.entry_fee, p_token_currency)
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
      CASE WHEN v_tournament.is_team_vs_team THEN format('Full team slot booked for %s', v_tournament.title_en) ELSE format('Joined tournament %s', v_tournament.title_en) END
    );
  END IF;

  INSERT INTO public.notifications (
    user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
  )
  VALUES (
    v_user_id,
    'registration_received',
    CASE
      WHEN v_tournament.is_team_vs_team THEN 'Team vs Team Slot Booked (1-Pay Squad)'
      WHEN v_paid_by_tokens THEN 'Token Entry Confirmed — UID Review Queued'
      ELSE 'Payment & UTR Under Review'
    END,
    'टीम स्लॉट बुक हो गया — समीक्षा के अधीन',
    format('Your entry for %s (Team: %s • FF ID: %s) is queued for confirmation.', v_tournament.title_en, v_team.team_name, v_clean_ign),
    format('%s (%s) के लिए आपका प्रवेश समीक्षाधीन है।', v_tournament.title_hi, v_clean_ign),
    v_registration.id,
    format('quick_entry_%s_%s', v_registration.id, extract(epoch FROM now())::bigint)
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN v_registration;
END;
$$;

-- ============================================================================
-- 2. AUTOMATIC 20-MINUTE PRE-MATCH ROOM RELEASE + PLAYER NOTIFICATIONS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.release_due_match_rooms()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_match RECORD;
  v_participant RECORD;
  v_released_count INTEGER := 0;
  v_notified_ids UUID[] := ARRAY[]::UUID[];
BEGIN
  FOR v_match IN
    SELECT m.id, m.match_number, m.map, m.tournament_id, m.scheduled_at, m.room_release_at,
           t.title_en, t.title_hi
    FROM public.matches m
    JOIN public.tournaments t ON t.id = m.tournament_id
    JOIN internal.match_room_secrets s ON s.match_id = m.id
    WHERE m.status = 'scheduled'
      AND now() >= LEAST(m.room_release_at, m.scheduled_at - interval '20 minutes')
      AND now() <= m.scheduled_at + interval '2 hours'
    FOR UPDATE OF m
  LOOP
    UPDATE public.matches
    SET status = 'room_released',
        room_release_at = LEAST(room_release_at, now())
    WHERE id = v_match.id;

    v_released_count := v_released_count + 1;

    FOR v_participant IN
      SELECT DISTINCT tm.user_id
      FROM public.match_teams mt
      JOIN public.team_members tm ON tm.team_id = mt.team_id
      JOIN public.registrations r ON r.team_id = mt.team_id AND r.tournament_id = v_match.tournament_id
      WHERE mt.match_id = v_match.id
        AND r.status = 'approved'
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
        format('%s (Match #%s • %s) starts within 20 minutes! Open Dashboard -> Matches or Match Tickets to join the custom room.', v_match.title_en, v_match.match_number, v_match.map),
        format('%s (मैच #%s • %s) 20 मिनट में शुरू होगा! रूम आईडी और पासवर्ड देखने के लिए डैशबोर्ड खोलें।', v_match.title_hi, v_match.match_number, v_match.map),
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
$$;

REVOKE ALL ON FUNCTION public.submit_quick_tournament_entry(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_quick_tournament_entry(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.release_due_match_rooms() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.release_due_match_rooms() TO authenticated, service_role;
