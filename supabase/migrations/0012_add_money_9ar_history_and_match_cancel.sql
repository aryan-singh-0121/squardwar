-- =============================================================================
-- File: supabase/migrations/0012_add_money_9ar_history_and_match_cancel.sql
-- Kya Kam Hai (Job): Squad War Migration 0012: 1. Strict 12-digit numeric UPI UTR validation in request_wallet_topup
-- Features Controlled: Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds, Invite-link referral deposit reward tracking
-- Tables: Core schema helpers/seed
-- Logic: RPCs/Functions: public.request_wallet_topup, public.grant_new_user_wallet_bonus, public.claim_welcome_and_referral, public.admin_cancel_match
-- Security/Perf: Transaction-safe least-privilege execution
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- Squad War Migration 0012:
-- 1. Strict 12-digit numeric UPI UTR validation in request_wallet_topup
-- 2. Account Open (+9 AR Tokens) & Referral Signup (+9 AR Tokens to Referrer)
-- 3. Admin Match Cancellation RPC with automatic atomic token refunds (admin_cancel_match)

-- ============================================================================
-- 1. STRICT 12-DIGIT NUMERIC UTR IN request_wallet_topup
-- ============================================================================
CREATE OR REPLACE FUNCTION public.request_wallet_topup(
  p_amount_inr INTEGER,
  p_utr_number TEXT,
  p_payment_proof_path TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.wallet_topup_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_clean_utr TEXT;
  v_clean_idem TEXT;
  v_order_code TEXT;
  v_existing public.wallet_topup_requests%ROWTYPE;
  v_req public.wallet_topup_requests%ROWTYPE;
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
    FROM public.wallet_topup_requests
    WHERE idempotency_key = v_clean_idem AND user_id = v_user_id;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  IF p_amount_inr < 10 OR p_amount_inr > 100000 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT: Enter a valid rupee amount between ₹10 and ₹1,00,000';
  END IF;

  v_clean_utr := regexp_replace(trim(COALESCE(p_utr_number, '')), '\D', '', 'g');
  IF v_clean_utr !~ '^[0-9]{12}$' THEN
    RAISE EXCEPTION 'UTR_REQUIRED: Enter an exact 12-digit UPI UTR / Reference number';
  END IF;

  IF EXISTS (SELECT 1 FROM public.wallet_topup_requests WHERE utr_number = v_clean_utr)
     OR EXISTS (
       SELECT 1 FROM public.registrations
       WHERE upper(trim(payment_reference)) = v_clean_utr AND status <> 'rejected'
     ) THEN
    RAISE EXCEPTION 'DUPLICATE_UTR: This UTR reference (%) has already been used', v_clean_utr;
  END IF;

  v_order_code := 'SW-ORD-' || upper(substring(replace(gen_random_uuid()::text, '-', '') FROM 1 FOR 10));

  INSERT INTO public.wallet_topup_requests (
    user_id, amount_inr, upi_id, utr_number, payment_proof_path, status, order_code, idempotency_key
  )
  VALUES (
    v_user_id, p_amount_inr, 'amarmgr229-2@okhdfcbank', v_clean_utr,
    NULLIF(trim(COALESCE(p_payment_proof_path, '')), ''), 'pending', v_order_code, v_clean_idem
  )
  RETURNING * INTO v_req;

  INSERT INTO public.notifications (
    user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
  )
  VALUES (
    v_user_id,
    'announcement',
    format('Add Cash Under Review: ₹%s', p_amount_inr),
    format('ऐड कैश समीक्षाधीन: ₹%s', p_amount_inr),
    format('Your ₹%s A-Token add-cash request (Order %s • UTR: %s) is under review. Confirmed via Admin / Email Reader.', p_amount_inr, v_order_code, v_clean_utr),
    format('आपका ₹%s A-टोकन ऐड कैश अनुरोध (UTR: %s) समीक्षाधीन है।', p_amount_inr, v_clean_utr),
    v_req.id,
    format('topup_req_%s', v_req.id)
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN v_req;
END;
$$;

-- ============================================================================
-- 2. ACCOUNT OPEN (+9 AR TOKENS) & REFERRAL SIGNUP (+9 AR TOKENS TO REFERRER)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.grant_new_user_wallet_bonus()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ref_code TEXT;
  v_ref_wallet public.token_wallets%ROWTYPE;
  v_welcome_idem TEXT;
  v_ref_idem TEXT;
BEGIN
  IF NEW.referral_code IS NULL THEN
    NEW.referral_code := public.generate_referral_code_str();
  END IF;

  v_welcome_idem := format('welcome_9ar_%s', NEW.id);

  INSERT INTO public.token_wallets (user_id, balance, ar_balance, ar_total_earned, welcome_bonus_claimed)
  VALUES (NEW.id, 0, 9, 9, true)
  ON CONFLICT (user_id) DO NOTHING;

  IF NOT EXISTS (SELECT 1 FROM public.token_transactions WHERE idempotency_key = v_welcome_idem) THEN
    INSERT INTO public.token_transactions (
      user_id, tx_type, token_currency, direction, amount, balance_after, idempotency_key, status, note
    )
    VALUES (
      NEW.id, 'welcome_bonus_credited', 'AR', 'credit', 9, 9, v_welcome_idem, 'completed',
      'Welcome Gift: 9 Free AR Tokens credited on account open! Join matches & win withdrawable A Tokens.'
    );

    INSERT INTO public.wallet_audit_logs (
      user_id, actor_id, actor_label, action, token_currency, amount,
      balance_before, balance_after, reserved_before, reserved_after,
      reference_id, reason
    )
    VALUES (
      NEW.id, NEW.id, 'system', 'welcome_9ar_credited', 'AR', 9,
      0, 9, 0, 0, v_welcome_idem, 'New player account welcome gift (9 AR Tokens)'
    );
  END IF;

  INSERT INTO public.notifications (
    user_id, type, title_en, title_hi, message_en, message_hi, dedupe_key
  )
  VALUES (
    NEW.id,
    'announcement',
    'Welcome Gift: +9 AR Tokens Credited!',
    'स्वागत उपहार: +9 AR टोकन प्राप्त हुए!',
    'You received 9 Free AR Tokens! Join tournaments with AR Tokens and convert wins into withdrawable A Tokens.',
    'आपको 9 मुफ्त AR टोकन मिले हैं! टूर्नामेंट खेलें और जीतकर निकासी योग्य A टोकन कमाएं।',
    v_welcome_idem
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  -- Link referrer if referred_by was populated & credit +9 AR Tokens to referrer once
  IF NEW.referred_by IS NOT NULL AND NEW.referred_by <> NEW.id THEN
    SELECT referral_code INTO v_ref_code FROM public.profiles WHERE id = NEW.referred_by;
    IF v_ref_code IS NOT NULL THEN
      INSERT INTO public.referrals (referrer_id, referred_user_id, referral_code, total_ar_earned)
      VALUES (NEW.referred_by, NEW.id, v_ref_code, 9)
      ON CONFLICT (referred_user_id) DO NOTHING;

      v_ref_idem := format('ref_signup_9ar_%s', NEW.id);
      IF NOT EXISTS (SELECT 1 FROM public.token_transactions WHERE idempotency_key = v_ref_idem) THEN
        INSERT INTO public.token_wallets (user_id, ar_balance, ar_total_earned)
        VALUES (NEW.referred_by, 9, 9)
        ON CONFLICT (user_id) DO UPDATE
        SET ar_balance = public.token_wallets.ar_balance + 9,
            ar_total_earned = public.token_wallets.ar_total_earned + 9,
            updated_at = now()
        RETURNING * INTO v_ref_wallet;

        INSERT INTO public.token_transactions (
          user_id, tx_type, token_currency, direction, amount, balance_after, idempotency_key, status, note
        )
        VALUES (
          NEW.referred_by, 'referral_ar_credited', 'AR', 'credit', 9, v_ref_wallet.ar_balance, v_ref_idem, 'completed',
          'Referral Signup Bonus: +9 AR Tokens credited for inviting a new player!'
        );

        INSERT INTO public.notifications (
          user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
        )
        VALUES (
          NEW.referred_by,
          'announcement',
          '+9 AR Referral Signup Bonus!',
          '+9 AR रेफरल साइनअप बोनस!',
          'A friend joined using your referral code! You received +9 AR Tokens.',
          'आपके रेफरल कोड से एक नया खिलाड़ी जुड़ा! आपको +9 AR टोकन मिले।',
          NEW.id,
          v_ref_idem
        )
        ON CONFLICT (dedupe_key) DO NOTHING;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_welcome_and_referral(p_referral_code TEXT DEFAULT NULL)
RETURNS public.token_wallets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_wallet public.token_wallets%ROWTYPE;
  v_ref_wallet public.token_wallets%ROWTYPE;
  v_referrer_id UUID;
  v_clean_code TEXT;
  v_welcome_idem TEXT;
  v_ref_idem TEXT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED';
  END IF;

  v_welcome_idem := format('welcome_9ar_%s', v_user_id);

  -- Ensure wallet exists with 9 Free AR Tokens if not claimed yet
  INSERT INTO public.token_wallets (user_id, balance, ar_balance, ar_total_earned, welcome_bonus_claimed)
  VALUES (v_user_id, 0, 9, 9, true)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = v_user_id FOR UPDATE;
  IF NOT v_wallet.welcome_bonus_claimed THEN
    UPDATE public.token_wallets
    SET ar_balance = ar_balance + 9,
        ar_total_earned = ar_total_earned + 9,
        welcome_bonus_claimed = true,
        updated_at = now()
    WHERE user_id = v_user_id
    RETURNING * INTO v_wallet;

    IF NOT EXISTS (SELECT 1 FROM public.token_transactions WHERE idempotency_key = v_welcome_idem) THEN
      INSERT INTO public.token_transactions (
        user_id, tx_type, token_currency, direction, amount, balance_after, idempotency_key, status, note
      )
      VALUES (
        v_user_id, 'welcome_bonus_credited', 'AR', 'credit', 9, v_wallet.ar_balance, v_welcome_idem, 'completed',
        'Welcome Gift: 9 Free AR Tokens credited on account open!'
      );
    END IF;
  END IF;

  -- Ensure profile has referral_code
  UPDATE public.profiles
  SET referral_code = public.generate_referral_code_str()
  WHERE id = v_user_id AND referral_code IS NULL;

  -- Attach referral link once if user was not already referred & credit +9 AR Tokens to referrer
  v_clean_code := upper(trim(COALESCE(p_referral_code, '')));
  IF char_length(v_clean_code) >= 4 THEN
    SELECT id INTO v_referrer_id
    FROM public.profiles
    WHERE referral_code = v_clean_code AND id <> v_user_id
    LIMIT 1;

    IF v_referrer_id IS NOT NULL THEN
      UPDATE public.profiles
      SET referred_by = COALESCE(referred_by, v_referrer_id)
      WHERE id = v_user_id AND referred_by IS NULL;

      INSERT INTO public.referrals (referrer_id, referred_user_id, referral_code, total_ar_earned)
      VALUES (v_referrer_id, v_user_id, v_clean_code, 0)
      ON CONFLICT (referred_user_id) DO NOTHING;

      v_ref_idem := format('ref_signup_9ar_%s', v_user_id);
      IF NOT EXISTS (SELECT 1 FROM public.token_transactions WHERE idempotency_key = v_ref_idem) THEN
        INSERT INTO public.token_wallets (user_id, ar_balance, ar_total_earned)
        VALUES (v_referrer_id, 9, 9)
        ON CONFLICT (user_id) DO UPDATE
        SET ar_balance = public.token_wallets.ar_balance + 9,
            ar_total_earned = public.token_wallets.ar_total_earned + 9,
            updated_at = now()
        RETURNING * INTO v_ref_wallet;

        UPDATE public.referrals
        SET total_ar_earned = total_ar_earned + 9
        WHERE referred_user_id = v_user_id;

        INSERT INTO public.token_transactions (
          user_id, tx_type, token_currency, direction, amount, balance_after, idempotency_key, status, note
        )
        VALUES (
          v_referrer_id, 'referral_ar_credited', 'AR', 'credit', 9, v_ref_wallet.ar_balance, v_ref_idem, 'completed',
          'Referral Signup Bonus: +9 AR Tokens credited for inviting a new player!'
        );

        INSERT INTO public.notifications (
          user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
        )
        VALUES (
          v_referrer_id,
          'announcement',
          '+9 AR Referral Signup Bonus!',
          '+9 AR रेफरल साइनअप बोनस!',
          'A friend joined using your referral code! You earned +9 AR Tokens.',
          'आपके रेफरल कोड से एक नया खिलाड़ी जुड़ा! आपको +9 AR टोकन मिले।',
          v_user_id,
          v_ref_idem
        )
        ON CONFLICT (dedupe_key) DO NOTHING;
      END IF;
    END IF;
  END IF;

  RETURN v_wallet;
END;
$$;

-- ============================================================================
-- 3. ADMIN MATCH CANCELLATION WITH ATOMIC TOKEN REFUNDS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_cancel_match(
  p_match_id UUID,
  p_reason TEXT,
  p_refund_registrations BOOLEAN DEFAULT true
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin_id UUID;
  v_match public.matches%ROWTYPE;
  v_tournament public.tournaments%ROWTYPE;
  v_clean_reason TEXT;
  v_reg RECORD;
  v_wallet public.token_wallets%ROWTYPE;
  v_currency TEXT;
  v_bal_before INTEGER;
  v_idem TEXT;
  v_refunded_count INTEGER := 0;
  v_notified_user_ids UUID[] := ARRAY[]::UUID[];
BEGIN
  v_admin_id := auth.uid();
  IF auth.role() <> 'service_role' THEN
    IF NOT (public.has_role('super_admin', v_admin_id) OR public.has_role('tournament_manager', v_admin_id)) THEN
      RAISE EXCEPTION 'FORBIDDEN: Only authorized admins can cancel matches';
    END IF;
    IF NOT public.has_verified_mfa_aal2() THEN
      RAISE EXCEPTION 'MFA_AAL2_REQUIRED: Google Authenticator verification required to cancel matches';
    END IF;
  END IF;

  v_clean_reason := trim(COALESCE(p_reason, ''));
  IF char_length(v_clean_reason) < 3 THEN
    RAISE EXCEPTION 'REASON_REQUIRED: Cancellation reason is required';
  END IF;

  SELECT * INTO v_match FROM public.matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'MATCH_NOT_FOUND';
  END IF;

  IF v_match.status = 'cancelled' THEN
    RAISE EXCEPTION 'ALREADY_CANCELLED: This match is already cancelled';
  END IF;

  IF v_match.status = 'completed' THEN
    RAISE EXCEPTION 'MATCH_COMPLETED: Completed matches cannot be cancelled';
  END IF;

  SELECT * INTO v_tournament FROM public.tournaments WHERE id = v_match.tournament_id;

  UPDATE public.matches
  SET status = 'cancelled'
  WHERE id = p_match_id
  RETURNING * INTO v_match;

  IF p_refund_registrations THEN
    FOR v_reg IN
      SELECT DISTINCT r.*, t.captain_id
      FROM public.registrations r
      JOIN public.teams t ON t.id = r.team_id
      LEFT JOIN public.match_teams mt ON mt.team_id = r.team_id AND mt.match_id = p_match_id
      WHERE r.tournament_id = v_match.tournament_id
        AND (
          mt.match_id IS NOT NULL
          OR NOT EXISTS (SELECT 1 FROM public.match_teams mt2 WHERE mt2.match_id = p_match_id)
        )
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
              rejection_reason = format('Match #%s cancelled: %s', v_match.match_number, v_clean_reason)
          WHERE id = v_reg.id;

          INSERT INTO public.token_transactions (
            user_id, tx_type, token_currency, direction, amount, balance_after,
            reference_code, match_id, tournament_id, registration_id, idempotency_key, status, note, created_by
          )
          VALUES (
            v_reg.captain_id,
            'match_refund',
            v_currency,
            'credit',
            v_reg.payment_amount,
            CASE WHEN v_currency = 'AR' THEN v_wallet.ar_balance ELSE v_wallet.balance END,
            v_reg.payment_reference,
            p_match_id,
            v_reg.tournament_id,
            v_reg.id,
            v_idem,
            'refunded',
            format('Match #%s cancelled refund (+%s %s Tokens): %s', v_match.match_number, v_reg.payment_amount, v_currency, v_clean_reason),
            v_admin_id
          );

          INSERT INTO public.wallet_audit_logs (
            user_id, actor_id, actor_label, action, token_currency, amount,
            balance_before, balance_after, reserved_before, reserved_after,
            reference_id, reason
          )
          VALUES (
            v_reg.captain_id, v_admin_id, COALESCE(v_admin_id::text, 'ffadmin'),
            'admin_cancel_match_refund', v_currency, v_reg.payment_amount,
            v_bal_before, CASE WHEN v_currency = 'AR' THEN v_wallet.ar_balance ELSE v_wallet.balance END,
            COALESCE(v_wallet.reserved_balance, 0), COALESCE(v_wallet.reserved_balance, 0),
            p_match_id::text, v_clean_reason
          );

          v_refunded_count := v_refunded_count + 1;
        END IF;
      ELSE
        UPDATE public.registrations
        SET status = 'cancelled',
            rejection_reason = format('Match #%s cancelled: %s', v_match.match_number, v_clean_reason)
        WHERE id = v_reg.id;
      END IF;

      INSERT INTO public.notifications (
        user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
      )
      VALUES (
        v_reg.captain_id,
        'tournament_cancelled',
        format('Match #%s Cancelled', v_match.match_number),
        format('मैच #%s रद्द कर दिया गया', v_match.match_number),
        format('%s — Match #%s was cancelled (%s). Any paid A/AR Tokens have been refunded to your Wallet.', COALESCE(v_tournament.title_en, 'Tournament'), v_match.match_number, v_clean_reason),
        format('%s — मैच #%s रद्द हो गया (%s)। आपके टोकन वॉलेट में वापस कर दिए गए हैं।', COALESCE(v_tournament.title_hi, 'टूर्नामेंट'), v_match.match_number, v_clean_reason),
        p_match_id,
        format('match_cancel_%s_%s', p_match_id, v_reg.captain_id)
      )
      ON CONFLICT (dedupe_key) DO NOTHING;
    END LOOP;
  END IF;

  INSERT INTO public.admin_activity_logs (admin_id, action, target_type, target_id, reason, new_data)
  VALUES (
    v_admin_id,
    'admin_cancel_match',
    'match',
    p_match_id::text,
    v_clean_reason,
    jsonb_build_object('refunded_count', v_refunded_count, 'refund_registrations', p_refund_registrations)
  );

  RETURN jsonb_build_object(
    'match_id', p_match_id,
    'status', 'cancelled',
    'refunded_count', v_refunded_count,
    'notified_user_ids', to_jsonb(v_notified_user_ids)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.request_wallet_topup(INTEGER, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_wallet_topup(INTEGER, TEXT, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.claim_welcome_and_referral(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_welcome_and_referral(TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.admin_cancel_match(UUID, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_cancel_match(UUID, TEXT, BOOLEAN) TO authenticated, service_role;
