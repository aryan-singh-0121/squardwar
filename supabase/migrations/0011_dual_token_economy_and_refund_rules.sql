-- =============================================================================
-- File: supabase/migrations/0011_dual_token_economy_and_refund_rules.sql
-- Kya Kam Hai (Job): Squad War Migration 0011: 1. Idempotent Win Reward Crediting (A Tokens for Winner + 5% AR Tokens for Referrer)
-- Features Controlled: Withdrawal rules, multiples of 50 & paid transition checks, Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds, Invite-link referral deposit reward tracking
-- Tables: Core schema helpers/seed
-- Logic: RPCs/Functions: public.approve_win_reward_tokens, public.cancel_own_registration, public.refund_match_tokens, public.request_token_withdrawal
-- Security/Perf: Transaction-safe least-privilege execution
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- Squad War Migration 0011:
-- 1. Idempotent Win Reward Crediting (A Tokens for Winner + 5% AR Tokens for Referrer)
-- 2. Atomic Player Self-Cancellation with Cutoff & Automatic Token Refund (cancel_own_registration)
-- 3. Tighten refund_match_tokens to Wallet Token Entries Only (A-TOKEN-ENTRY / AR-TOKEN-ENTRY)

-- ============================================================================
-- 1. IDEMPOTENT WIN REWARD CREDITING (PREVENTS DOUBLE MATCH PAYOUTS)
-- ============================================================================
DROP FUNCTION IF EXISTS public.approve_win_reward_tokens(UUID, UUID, UUID, INTEGER, TEXT);

CREATE OR REPLACE FUNCTION public.approve_win_reward_tokens(
  p_user_id UUID,
  p_tournament_id UUID,
  p_match_id UUID,
  p_tokens INTEGER,
  p_note TEXT DEFAULT 'Tournament win reward approved',
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.token_wallets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin_id UUID;
  v_wallet public.token_wallets%ROWTYPE;
  v_referrer_id UUID;
  v_ar_bonus INTEGER;
  v_ref_wallet public.token_wallets%ROWTYPE;
  v_bal_before INTEGER := 0;
  v_ref_bal_before INTEGER := 0;
  v_idem TEXT;
  v_ref_idem TEXT;
BEGIN
  v_admin_id := auth.uid();
  IF auth.role() <> 'service_role' THEN
    IF NOT (public.has_role('super_admin', v_admin_id) OR public.has_role('tournament_manager', v_admin_id)) THEN
      RAISE EXCEPTION 'FORBIDDEN: Only authorized admins can credit win reward tokens';
    END IF;
    IF NOT public.has_verified_mfa_aal2() THEN
      RAISE EXCEPTION 'MFA_AAL2_REQUIRED: Google Authenticator verification required for win rewards';
    END IF;
  END IF;

  IF p_tokens <= 0 OR p_tokens > 1000000 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT: Token reward must be between 1 and 1000000';
  END IF;

  v_idem := COALESCE(
    NULLIF(trim(COALESCE(p_idempotency_key, '')), ''),
    CASE
      WHEN p_match_id IS NOT NULL THEN format('win_%s_%s', p_user_id, p_match_id)
      ELSE 'win_' || gen_random_uuid()::text
    END
  );

  -- Idempotent replay protection: if already credited for this key/match, return wallet as-is
  IF EXISTS (SELECT 1 FROM public.token_transactions WHERE idempotency_key = v_idem) THEN
    SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = p_user_id;
    RETURN v_wallet;
  END IF;

  INSERT INTO public.token_wallets (user_id, balance, total_earned, welcome_bonus_claimed)
  VALUES (p_user_id, 0, 0, true)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = p_user_id FOR UPDATE;
  v_bal_before := COALESCE(v_wallet.balance, 0);

  UPDATE public.token_wallets
  SET balance = balance + p_tokens,
      total_earned = total_earned + p_tokens,
      updated_at = now()
  WHERE user_id = p_user_id
  RETURNING * INTO v_wallet;

  INSERT INTO public.token_transactions (
    user_id, tx_type, token_currency, direction, amount, balance_after,
    match_id, tournament_id, note, created_by, idempotency_key, status
  )
  VALUES (
    p_user_id, 'win_reward_credited', 'A', 'credit', p_tokens, v_wallet.balance,
    p_match_id, p_tournament_id, p_note, v_admin_id, v_idem, 'completed'
  );

  INSERT INTO public.wallet_audit_logs (
    user_id, actor_id, actor_label, action, token_currency, amount,
    balance_before, balance_after, reserved_before, reserved_after,
    reference_id, reason
  )
  VALUES (
    p_user_id, v_admin_id, COALESCE(v_admin_id::text, 'ffadmin'), 'win_reward_credited', 'A', p_tokens,
    v_bal_before, v_wallet.balance, v_wallet.reserved_balance, v_wallet.reserved_balance,
    v_idem, p_note
  );

  INSERT INTO public.notifications (
    user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
  )
  VALUES (
    p_user_id,
    'result_published',
    format('+%s A Tokens Won!', p_tokens),
    format('+%s A टोकन जीते!', p_tokens),
    format('Win reward of %s withdrawable A Tokens has been credited to your wallet.', p_tokens),
    format('आपके वॉलेट में %s A टोकन पुरस्कार जोड़ा गया है।', p_tokens),
    COALESCE(p_match_id, p_tournament_id),
    format('win_tokens_%s', v_idem)
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  -- Credit 5% AR Token Referral Reward to Referrer (Play-Only -> convert via match wins!)
  SELECT referrer_id INTO v_referrer_id FROM public.referrals WHERE referred_user_id = p_user_id LIMIT 1;
  IF v_referrer_id IS NOT NULL AND v_referrer_id <> p_user_id THEN
    v_ar_bonus := GREATEST(1, ROUND(p_tokens * 0.05)::INTEGER);
    v_ref_idem := 'ref_' || v_idem;

    IF NOT EXISTS (SELECT 1 FROM public.token_transactions WHERE idempotency_key = v_ref_idem) THEN
      INSERT INTO public.token_wallets (user_id, ar_balance, ar_total_earned)
      VALUES (v_referrer_id, 0, 0)
      ON CONFLICT (user_id) DO NOTHING;

      SELECT * INTO v_ref_wallet FROM public.token_wallets WHERE user_id = v_referrer_id FOR UPDATE;
      v_ref_bal_before := COALESCE(v_ref_wallet.ar_balance, 0);

      UPDATE public.token_wallets
      SET ar_balance = ar_balance + v_ar_bonus,
          ar_total_earned = ar_total_earned + v_ar_bonus,
          updated_at = now()
      WHERE user_id = v_referrer_id
      RETURNING * INTO v_ref_wallet;

      UPDATE public.referrals
      SET total_ar_earned = total_ar_earned + v_ar_bonus
      WHERE referred_user_id = p_user_id;

      INSERT INTO public.token_transactions (
        user_id, tx_type, token_currency, direction, amount, balance_after,
        match_id, tournament_id, note, created_by, idempotency_key, status
      )
      VALUES (
        v_referrer_id, 'referral_ar_credited', 'AR', 'credit', v_ar_bonus, v_ref_wallet.ar_balance,
        p_match_id, p_tournament_id,
        format('5%% Referral Reward (+%s AR Tokens) from referred player match win!', v_ar_bonus),
        v_admin_id, v_ref_idem, 'completed'
      );

      INSERT INTO public.wallet_audit_logs (
        user_id, actor_id, actor_label, action, token_currency, amount,
        balance_before, balance_after, reserved_before, reserved_after,
        reference_id, reason
      )
      VALUES (
        v_referrer_id, v_admin_id, COALESCE(v_admin_id::text, 'ffadmin'), 'referral_ar_credited', 'AR', v_ar_bonus,
        v_ref_bal_before, v_ref_wallet.ar_balance, v_ref_wallet.reserved_balance, v_ref_wallet.reserved_balance,
        v_ref_idem, '5% referral AR reward on referred player win'
      );

      INSERT INTO public.notifications (
        user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
      )
      VALUES (
        v_referrer_id,
        'announcement',
        format('+%s AR Referral Reward!', v_ar_bonus),
        format('+%s AR रेफरल पुरस्कार!', v_ar_bonus),
        format('Your referred player won %s A Tokens! You earned 5%% (+%s AR Tokens). Use AR Tokens to enter matches and convert wins into A Tokens!', p_tokens, v_ar_bonus),
        format('आपके रेफर किए गए खिलाड़ी ने %s A टोकन जीते! आपको 5%% (+%s AR टोकन) मिले।', p_tokens, v_ar_bonus),
        p_user_id,
        format('ref_ar_%s', v_ref_idem)
      )
      ON CONFLICT (dedupe_key) DO NOTHING;
    END IF;
  END IF;

  INSERT INTO public.admin_activity_logs (admin_id, action, target_type, target_id, reason, new_data)
  VALUES (
    v_admin_id,
    'credit_win_tokens',
    'token_wallet',
    p_user_id::text,
    p_note,
    jsonb_build_object('tokens', p_tokens, 'balance_after', v_wallet.balance, 'idempotency_key', v_idem)
  );

  RETURN v_wallet;
END;
$$;

-- ============================================================================
-- 2. ATOMIC PLAYER SELF-CANCELLATION WITH ROSTER-LOCK CUTOFF & TOKEN REFUND
-- ============================================================================
CREATE OR REPLACE FUNCTION public.cancel_own_registration(
  p_registration_id UUID
)
RETURNS public.registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_reg public.registrations%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_tournament public.tournaments%ROWTYPE;
  v_wallet public.token_wallets%ROWTYPE;
  v_currency TEXT;
  v_bal_before INTEGER := 0;
  v_idem TEXT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED';
  END IF;

  SELECT * INTO v_reg FROM public.registrations WHERE id = p_registration_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'REGISTRATION_NOT_FOUND';
  END IF;

  SELECT * INTO v_team FROM public.teams WHERE id = v_reg.team_id;
  IF NOT FOUND OR v_team.captain_id <> v_user_id THEN
    RAISE EXCEPTION 'FORBIDDEN: Only the team captain can cancel this registration';
  END IF;

  IF v_reg.status IN ('cancelled', 'rejected') THEN
    RAISE EXCEPTION 'ALREADY_CLOSED: Registration is already %', v_reg.status;
  END IF;

  SELECT * INTO v_tournament FROM public.tournaments WHERE id = v_reg.tournament_id FOR UPDATE;
  IF v_tournament.status <> 'registration_open' THEN
    RAISE EXCEPTION 'CANCELLATION_CLOSED: Tournament registration is no longer open';
  END IF;

  IF now() >= COALESCE(v_tournament.roster_lock_at, v_tournament.start_at) THEN
    RAISE EXCEPTION 'ROSTER_LOCKED: Self-cancellation cutoff has passed; contact support for disputes';
  END IF;

  IF v_reg.payment_amount IS NOT NULL
     AND v_reg.payment_amount > 0
     AND v_reg.payment_status = 'verified'
     AND v_reg.payment_reference IN ('A-TOKEN-ENTRY', 'AR-TOKEN-ENTRY') THEN
    v_currency := CASE WHEN v_reg.payment_reference = 'AR-TOKEN-ENTRY' THEN 'AR' ELSE 'A' END;
    v_idem := 'match_refund_' || v_reg.id::text;

    IF NOT EXISTS (SELECT 1 FROM public.token_transactions WHERE idempotency_key = v_idem) THEN
      SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = v_user_id FOR UPDATE;

      IF v_currency = 'AR' THEN
        v_bal_before := COALESCE(v_wallet.ar_balance, 0);
        UPDATE public.token_wallets
        SET ar_balance = ar_balance + v_reg.payment_amount,
            total_spent = GREATEST(0, total_spent - v_reg.payment_amount),
            updated_at = now()
        WHERE user_id = v_user_id
        RETURNING * INTO v_wallet;
      ELSE
        v_bal_before := COALESCE(v_wallet.balance, 0);
        UPDATE public.token_wallets
        SET balance = balance + v_reg.payment_amount,
            total_spent = GREATEST(0, total_spent - v_reg.payment_amount),
            updated_at = now()
        WHERE user_id = v_user_id
        RETURNING * INTO v_wallet;
      END IF;

      INSERT INTO public.token_transactions (
        user_id, tx_type, token_currency, direction, amount, balance_after,
        reference_code, tournament_id, registration_id, idempotency_key, status, note
      )
      VALUES (
        v_user_id,
        'match_refund',
        v_currency,
        'credit',
        v_reg.payment_amount,
        CASE WHEN v_currency = 'AR' THEN v_wallet.ar_balance ELSE v_wallet.balance END,
        v_reg.payment_reference,
        v_reg.tournament_id,
        v_reg.id,
        v_idem,
        'refunded',
        format('Self-cancellation refund (+%s %s Tokens) for %s', v_reg.payment_amount, v_currency, v_tournament.title_en)
      );

      INSERT INTO public.wallet_audit_logs (
        user_id, actor_id, actor_label, action, token_currency, amount,
        balance_before, balance_after, reserved_before, reserved_after,
        reference_id, reason
      )
      VALUES (
        v_user_id, v_user_id, 'player', 'player_self_cancel_refund', v_currency, v_reg.payment_amount,
        v_bal_before, CASE WHEN v_currency = 'AR' THEN v_wallet.ar_balance ELSE v_wallet.balance END,
        COALESCE(v_wallet.reserved_balance, 0), COALESCE(v_wallet.reserved_balance, 0),
        v_reg.id::text, 'Player cancelled registration before roster lock'
      );
    END IF;

    UPDATE public.registrations
    SET status = 'cancelled',
        payment_status = 'refunded',
        rejection_reason = 'Cancelled by player before roster lock — tokens refunded'
    WHERE id = p_registration_id
    RETURNING * INTO v_reg;
  ELSE
    UPDATE public.registrations
    SET status = 'cancelled',
        rejection_reason = 'Cancelled by player before roster lock'
    WHERE id = p_registration_id
    RETURNING * INTO v_reg;
  END IF;

  RETURN v_reg;
END;
$$;

-- ============================================================================
-- 3. TIGHTEN refund_match_tokens TO WALLET TOKEN ENTRIES ONLY
-- ============================================================================
CREATE OR REPLACE FUNCTION public.refund_match_tokens(
  p_registration_id UUID,
  p_reason TEXT DEFAULT 'Tournament / match cancelled — entry refund'
)
RETURNS public.registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin_id UUID;
  v_reg public.registrations%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_tournament public.tournaments%ROWTYPE;
  v_wallet public.token_wallets%ROWTYPE;
  v_currency TEXT;
  v_bal_before INTEGER := 0;
  v_idem TEXT;
BEGIN
  v_admin_id := auth.uid();
  IF auth.role() <> 'service_role' THEN
    IF NOT (public.has_role('super_admin', v_admin_id) OR public.has_role('tournament_manager', v_admin_id)) THEN
      RAISE EXCEPTION 'FORBIDDEN';
    END IF;
    IF NOT public.has_verified_mfa_aal2() THEN
      RAISE EXCEPTION 'MFA_AAL2_REQUIRED: Google Authenticator verification required for refunds';
    END IF;
  END IF;

  SELECT * INTO v_reg FROM public.registrations WHERE id = p_registration_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'REGISTRATION_NOT_FOUND';
  END IF;

  IF v_reg.payment_status = 'refunded' THEN
    RAISE EXCEPTION 'ALREADY_REFUNDED: Tokens for this registration were already refunded';
  END IF;

  IF v_reg.payment_amount IS NULL OR v_reg.payment_amount <= 0 OR v_reg.payment_status <> 'verified' THEN
    RAISE EXCEPTION 'NO_REFUNDABLE_PAYMENT: Only verified paid entries can be refunded';
  END IF;

  IF v_reg.payment_reference NOT IN ('A-TOKEN-ENTRY', 'AR-TOKEN-ENTRY') THEN
    RAISE EXCEPTION 'NON_TOKEN_PAYMENT: Only A-Token or AR-Token entries can be refunded to Wallet';
  END IF;

  SELECT * INTO v_team FROM public.teams WHERE id = v_reg.team_id;
  SELECT * INTO v_tournament FROM public.tournaments WHERE id = v_reg.tournament_id;

  v_currency := CASE WHEN v_reg.payment_reference = 'AR-TOKEN-ENTRY' THEN 'AR' ELSE 'A' END;
  v_idem := 'match_refund_' || v_reg.id::text;

  IF EXISTS (SELECT 1 FROM public.token_transactions WHERE idempotency_key = v_idem) THEN
    RAISE EXCEPTION 'ALREADY_REFUNDED: Duplicate refund blocked';
  END IF;

  SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = v_team.captain_id FOR UPDATE;

  IF v_currency = 'AR' THEN
    v_bal_before := COALESCE(v_wallet.ar_balance, 0);
    INSERT INTO public.token_wallets (user_id, ar_balance, ar_total_earned)
    VALUES (v_team.captain_id, v_reg.payment_amount, 0)
    ON CONFLICT (user_id) DO UPDATE
    SET ar_balance = public.token_wallets.ar_balance + v_reg.payment_amount,
        total_spent = GREATEST(0, public.token_wallets.total_spent - v_reg.payment_amount),
        updated_at = now()
    RETURNING * INTO v_wallet;
  ELSE
    v_bal_before := COALESCE(v_wallet.balance, 0);
    INSERT INTO public.token_wallets (user_id, balance, total_earned)
    VALUES (v_team.captain_id, v_reg.payment_amount, 0)
    ON CONFLICT (user_id) DO UPDATE
    SET balance = public.token_wallets.balance + v_reg.payment_amount,
        total_spent = GREATEST(0, public.token_wallets.total_spent - v_reg.payment_amount),
        updated_at = now()
    RETURNING * INTO v_wallet;
  END IF;

  UPDATE public.registrations
  SET status = CASE WHEN status = 'cancelled' THEN 'cancelled' ELSE 'rejected' END,
      payment_status = 'refunded',
      rejection_reason = COALESCE(NULLIF(trim(COALESCE(p_reason, '')), ''), 'Match refund credited to wallet')
  WHERE id = p_registration_id
  RETURNING * INTO v_reg;

  INSERT INTO public.token_transactions (
    user_id, tx_type, token_currency, direction, amount, balance_after,
    reference_code, tournament_id, registration_id, idempotency_key, status, note, created_by
  )
  VALUES (
    v_team.captain_id,
    'match_refund',
    v_currency,
    'credit',
    v_reg.payment_amount,
    CASE WHEN v_currency = 'AR' THEN v_wallet.ar_balance ELSE v_wallet.balance END,
    v_reg.payment_reference,
    v_reg.tournament_id,
    v_reg.id,
    v_idem,
    'refunded',
    format('Refund (+%s %s Tokens) for %s: %s', v_reg.payment_amount, v_currency, COALESCE(v_tournament.title_en, 'Match'), trim(p_reason)),
    v_admin_id
  );

  INSERT INTO public.wallet_audit_logs (
    user_id, actor_id, actor_label, action, token_currency, amount,
    balance_before, balance_after, reserved_before, reserved_after,
    reference_id, reason
  )
  VALUES (
    v_team.captain_id, v_admin_id, COALESCE(v_admin_id::text, 'ffadmin'),
    'match_refund_credited', v_currency, v_reg.payment_amount,
    v_bal_before, CASE WHEN v_currency = 'AR' THEN v_wallet.ar_balance ELSE v_wallet.balance END,
    v_wallet.reserved_balance, v_wallet.reserved_balance,
    v_reg.id::text, trim(p_reason)
  );

  INSERT INTO public.notifications (
    user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
  )
  VALUES (
    v_team.captain_id,
    'tournament_cancelled',
    format('Match Entry Refunded: +%s %s Tokens', v_reg.payment_amount, v_currency),
    format('मैच शुल्क वापस: +%s %s टोकन', v_reg.payment_amount, v_currency),
    format('Your entry fee (%s %s Tokens) for %s has been refunded to your Wallet.', v_reg.payment_amount, v_currency, COALESCE(v_tournament.title_en, 'match')),
    format('%s के लिए आपका प्रवेश शुल्क (%s %s टोकन) वॉलेट में वापस कर दिया गया है।', COALESCE(v_tournament.title_hi, 'मैच'), v_reg.payment_amount, v_currency),
    v_reg.id,
    format('refund_%s', v_reg.id)
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN v_reg;
END;
$$;

-- ============================================================================
-- 4. UPDATE WITHDRAWAL MINIMUM TO >= 50 AND MULTIPLES OF 50 (50, 100, 150...)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.request_token_withdrawal(
  p_amount INTEGER,
  p_upi_id TEXT,
  p_phone_number TEXT DEFAULT '',
  p_account_holder_name TEXT DEFAULT '',
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.withdrawal_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_wallet public.token_wallets%ROWTYPE;
  v_existing public.withdrawal_requests%ROWTYPE;
  v_req public.withdrawal_requests%ROWTYPE;
  v_clean_idem TEXT;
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

  IF NOT public.has_verified_mfa_aal2() THEN
    RAISE EXCEPTION 'MFA_AAL2_REQUIRED: Verify Google Authenticator code before requesting withdrawal';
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

  IF char_length(regexp_replace(COALESCE(p_phone_number, ''), '\D', '', 'g')) < 10 THEN
    RAISE EXCEPTION 'INVALID_PHONE: Valid 10-digit phone number is required for withdrawal';
  END IF;

  IF char_length(trim(COALESCE(p_account_holder_name, ''))) < 2 THEN
    RAISE EXCEPTION 'INVALID_HOLDER: Account holder name is required for withdrawal';
  END IF;

  -- Lock wallet row atomically (ONLY A Token balance is withdrawable; AR ar_balance is never withdrawable)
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
    v_user_id, p_amount, trim(p_upi_id), trim(p_phone_number), trim(p_account_holder_name), 'pending', v_clean_idem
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
$$;

REVOKE ALL ON FUNCTION public.approve_win_reward_tokens(UUID, UUID, UUID, INTEGER, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_win_reward_tokens(UUID, UUID, UUID, INTEGER, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.cancel_own_registration(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_own_registration(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.refund_match_tokens(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refund_match_tokens(UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.request_token_withdrawal(INTEGER, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_token_withdrawal(INTEGER, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;
