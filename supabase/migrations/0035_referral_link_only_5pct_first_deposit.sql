-- =============================================================================
-- File: supabase/migrations/0035_referral_link_only_5pct_first_deposit.sql
-- Kya Kam Hai (Job): Squad War Migration 0035: 1. Zero signup / welcome AR bonus (0 AR on direct or referred signup).
-- Features Controlled: Dual-token ledger, 10k admin pool & atomic balance updates, Invite-link referral deposit reward tracking
-- Tables: Core schema helpers/seed
-- Logic: RPCs/Functions: public.grant_new_user_wallet_bonus, public.claim_welcome_and_referral, public.process_wallet_topup_request
-- Security/Perf: Transaction-safe least-privilege execution
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- =============================================================================
-- Squad War Migration 0035:
-- 1. Zero signup / welcome AR bonus (0 AR on direct or referred signup).
-- 2. Restrict referral linkage to newly created accounts coming from a referral
--    link (created within 15 minutes, zero prior approved deposits).
-- 3. Update referrer 1st-deposit AR reward from 8% to 5% (max 100 AR).
-- =============================================================================

CREATE OR REPLACE FUNCTION public.grant_new_user_wallet_bonus()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ref_code TEXT;
BEGIN
  IF NEW.referral_code IS NULL THEN
    NEW.referral_code := public.generate_referral_code_str();
    UPDATE public.profiles
    SET referral_code = NEW.referral_code
    WHERE id = NEW.id AND referral_code IS NULL;
  END IF;

  INSERT INTO public.token_wallets (user_id, balance, ar_balance, ar_total_earned, welcome_bonus_claimed)
  VALUES (NEW.id, 0, 0, 0, false)
  ON CONFLICT (user_id) DO NOTHING;

  -- Link referrer if referred_by was set during signup (0 AR on signup; 5% max 100 AR triggers on 1st top-up)
  IF NEW.referred_by IS NOT NULL AND NEW.referred_by <> NEW.id THEN
    SELECT referral_code INTO v_ref_code FROM public.profiles WHERE id = NEW.referred_by;
    IF v_ref_code IS NOT NULL THEN
      INSERT INTO public.referrals (
        referrer_id, referred_user_id, referral_code, total_ar_earned, first_deposit_rewarded
      )
      VALUES (NEW.referred_by, NEW.id, v_ref_code, 0, false)
      ON CONFLICT (referred_user_id) DO NOTHING;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.grant_new_user_wallet_bonus() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.claim_welcome_and_referral(p_referral_code TEXT DEFAULT NULL)
RETURNS public.token_wallets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_wallet public.token_wallets%ROWTYPE;
  v_referrer_id UUID;
  v_clean_code TEXT;
  v_is_fresh_signup BOOLEAN := false;
  v_has_prior_topup BOOLEAN := false;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED';
  END IF;

  INSERT INTO public.token_wallets (user_id, balance, ar_balance, ar_total_earned, welcome_bonus_claimed)
  VALUES (v_user_id, 0, 0, 0, false)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = v_user_id FOR UPDATE;

  UPDATE public.profiles
  SET referral_code = public.generate_referral_code_str()
  WHERE id = v_user_id AND referral_code IS NULL;

  -- Referral link attribution ONLY applies at account creation (within 15m of user creation, no prior deposits)
  v_clean_code := upper(trim(COALESCE(p_referral_code, '')));
  IF char_length(v_clean_code) >= 4 THEN
    SELECT (u.created_at >= now() - interval '15 minutes')
    INTO v_is_fresh_signup
    FROM auth.users u
    WHERE u.id = v_user_id;

    SELECT EXISTS (
      SELECT 1
      FROM public.wallet_topup_requests w
      WHERE w.user_id = v_user_id AND w.status = 'approved'
    ) INTO v_has_prior_topup;

    IF COALESCE(v_is_fresh_signup, false) AND NOT v_has_prior_topup THEN
      SELECT id INTO v_referrer_id
      FROM public.profiles
      WHERE referral_code = v_clean_code AND id <> v_user_id
      LIMIT 1;

      IF v_referrer_id IS NOT NULL THEN
        UPDATE public.profiles
        SET referred_by = COALESCE(referred_by, v_referrer_id)
        WHERE id = v_user_id AND referred_by IS NULL;

        INSERT INTO public.referrals (
          referrer_id, referred_user_id, referral_code, total_ar_earned, first_deposit_rewarded
        )
        VALUES (v_referrer_id, v_user_id, v_clean_code, 0, false)
        ON CONFLICT (referred_user_id) DO NOTHING;
      END IF;
    END IF;
  END IF;

  RETURN v_wallet;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_welcome_and_referral(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_welcome_and_referral(TEXT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.process_wallet_topup_request(
  p_topup_id UUID,
  p_status TEXT,
  p_admin_note TEXT DEFAULT '',
  p_email_verified BOOLEAN DEFAULT false,
  p_verified_amount_inr INTEGER DEFAULT NULL
)
RETURNS public.wallet_topup_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin_id UUID;
  v_req public.wallet_topup_requests%ROWTYPE;
  v_wallet public.token_wallets%ROWTYPE;
  v_bal_before INTEGER := 0;
  v_res_before INTEGER := 0;
  v_idem TEXT;
  v_referrer_id UUID;
  v_ref_code TEXT;
  v_already_rewarded BOOLEAN := false;
  v_has_prior_topup BOOLEAN := false;
  v_reward_ar INTEGER := 0;
  v_issued_ar NUMERIC := 0;
  v_available_ar INTEGER := 0;
  v_ref_bal_before INTEGER := 0;
  v_ref_wallet public.token_wallets%ROWTYPE;
  v_ref_idem TEXT;
BEGIN
  v_admin_id := auth.uid();
  IF auth.role() <> 'service_role' THEN
    IF NOT (public.has_role('super_admin', v_admin_id) OR public.has_role('tournament_manager', v_admin_id)) THEN
      RAISE EXCEPTION 'FORBIDDEN';
    END IF;
    IF NOT public.has_verified_mfa_aal2() THEN
      RAISE EXCEPTION 'MFA_AAL2_REQUIRED: Complete Google Authenticator verification to approve deposits';
    END IF;
  END IF;

  IF p_status NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'INVALID_STATUS';
  END IF;

  SELECT * INTO v_req FROM public.wallet_topup_requests WHERE id = p_topup_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'TOPUP_NOT_FOUND';
  END IF;

  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'ALREADY_PROCESSED: Payment order % was already %', COALESCE(v_req.order_code, v_req.id::text), v_req.status;
  END IF;

  IF p_status = 'approved' AND p_verified_amount_inr IS NOT NULL AND p_verified_amount_inr <> v_req.amount_inr THEN
    RAISE EXCEPTION 'AMOUNT_MISMATCH: Order expects ₹% but verified amount was ₹%', v_req.amount_inr, p_verified_amount_inr;
  END IF;

  UPDATE public.wallet_topup_requests
  SET status = p_status,
      email_verified = p_email_verified OR email_verified,
      verified_amount_inr = CASE WHEN p_status = 'approved' THEN v_req.amount_inr ELSE verified_amount_inr END,
      admin_note = NULLIF(trim(COALESCE(p_admin_note, '')), ''),
      processed_by = v_admin_id,
      processed_at = now()
  WHERE id = p_topup_id
  RETURNING * INTO v_req;

  IF p_status = 'approved' THEN
    v_idem := 'deposit_credit_' || v_req.id::text;

    SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = v_req.user_id FOR UPDATE;
    v_bal_before := COALESCE(v_wallet.ar_balance, 0);
    v_res_before := COALESCE(v_wallet.reserved_balance, 0);

    INSERT INTO public.token_wallets (user_id, ar_balance, ar_total_earned, total_paid_inr)
    VALUES (v_req.user_id, v_req.amount_inr, v_req.amount_inr, v_req.amount_inr)
    ON CONFLICT (user_id) DO UPDATE
    SET ar_balance = COALESCE(public.token_wallets.ar_balance, 0) + v_req.amount_inr,
        ar_total_earned = COALESCE(public.token_wallets.ar_total_earned, 0) + v_req.amount_inr,
        total_paid_inr = COALESCE(public.token_wallets.total_paid_inr, 0) + v_req.amount_inr,
        updated_at = now()
    RETURNING * INTO v_wallet;

    INSERT INTO public.token_transactions (
      user_id, tx_type, token_currency, direction, amount, before_balance, balance_after,
      reference_code, upi_id, note, created_by, idempotency_key, status, payment_order_id,
      metadata
    )
    VALUES (
      v_req.user_id, 'deposit', 'AR', 'credit', v_req.amount_inr, v_bal_before, v_wallet.ar_balance,
      v_req.utr_number, v_req.upi_id,
      format('Added ₹%s via UPI (+%s AR Tokens — play matches to win A Tokens)', v_req.amount_inr, v_req.amount_inr),
      v_admin_id, v_idem, 'completed', v_req.id,
      jsonb_build_object('order_code', v_req.order_code, 'email_verified', v_req.email_verified, 'credited_currency', 'AR')
    );

    INSERT INTO public.wallet_audit_logs (
      user_id, actor_id, actor_label, action, token_currency, amount,
      balance_before, balance_after, reserved_before, reserved_after,
      reference_id, reason
    )
    VALUES (
      v_req.user_id, v_admin_id, COALESCE(v_admin_id::text, CASE WHEN v_req.email_verified THEN 'email_reader' ELSE 'ffadmin' END),
      'deposit_ar_credited', 'AR', v_req.amount_inr,
      v_bal_before, v_wallet.ar_balance, v_res_before, COALESCE(v_wallet.reserved_balance, 0),
      v_req.utr_number, COALESCE(NULLIF(trim(COALESCE(p_admin_note, '')), ''), 'Verified UPI payment deposit -> AR Tokens')
    );

    INSERT INTO public.notifications (
      user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
    )
    VALUES (
      v_req.user_id,
      'announcement',
      format('+%s AR Tokens Added!', v_req.amount_inr),
      format('+%s AR टोकन जोड़े गए!', v_req.amount_inr),
      format('Your ₹%s UPI payment (UTR: %s) is verified! +%s AR Tokens added. Win matches to convert into withdrawable A Tokens.', v_req.amount_inr, v_req.utr_number, v_req.amount_inr),
      format('आपका ₹%s UPI भुगतान (UTR: %s) सत्यापित हो गया है! +%s AR टोकन वॉलेट में जोड़े गए। मैच जीतकर A टोकन पाएं।', v_req.amount_inr, v_req.utr_number, v_req.amount_inr),
      v_req.id,
      format('topup_approved_%s', v_req.id)
    )
    ON CONFLICT (dedupe_key) DO NOTHING;

    -- Referral 1st-Deposit Reward: credit 5% (max 100 AR) ONLY to referrer on referred user's FIRST deposit
    SELECT r.referrer_id, r.first_deposit_rewarded
    INTO v_referrer_id, v_already_rewarded
    FROM public.referrals r
    WHERE r.referred_user_id = v_req.user_id
    FOR UPDATE;

    IF v_referrer_id IS NULL THEN
      SELECT p.referred_by INTO v_referrer_id
      FROM public.profiles p
      WHERE p.id = v_req.user_id AND p.referred_by IS NOT NULL AND p.referred_by <> v_req.user_id;

      IF v_referrer_id IS NOT NULL THEN
        SELECT referral_code INTO v_ref_code FROM public.profiles WHERE id = v_referrer_id;
        INSERT INTO public.referrals (
          referrer_id, referred_user_id, referral_code, total_ar_earned, first_deposit_rewarded
        )
        VALUES (v_referrer_id, v_req.user_id, COALESCE(v_ref_code, 'REF'), 0, false)
        ON CONFLICT (referred_user_id) DO NOTHING;
      END IF;
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM public.wallet_topup_requests w2
      WHERE w2.user_id = v_req.user_id AND w2.status = 'approved' AND w2.id <> v_req.id
    ) INTO v_has_prior_topup;

    v_ref_idem := 'ref_1st_dep_' || v_req.user_id::text;

    IF v_referrer_id IS NOT NULL
       AND v_referrer_id <> v_req.user_id
       AND NOT COALESCE(v_already_rewarded, false)
       AND NOT v_has_prior_topup
       AND NOT EXISTS (SELECT 1 FROM public.token_transactions WHERE idempotency_key = v_ref_idem) THEN

      v_reward_ar := LEAST(100, GREATEST(0, FLOOR(v_req.amount_inr * 0.05)::INTEGER));

      SELECT COALESCE(SUM(GREATEST(0, COALESCE(ar_balance, 0))), 0)
      INTO v_issued_ar
      FROM public.token_wallets;
      v_available_ar := GREATEST(0, 10000 - v_issued_ar::INTEGER);
      v_reward_ar := LEAST(v_reward_ar, v_available_ar);

      UPDATE public.referrals
      SET first_deposit_rewarded = true,
          first_deposit_amount_inr = v_req.amount_inr,
          first_deposit_rewarded_at = now(),
          total_ar_earned = COALESCE(total_ar_earned, 0) + v_reward_ar
      WHERE referred_user_id = v_req.user_id;

      IF v_reward_ar > 0 THEN
        SELECT * INTO v_ref_wallet FROM public.token_wallets WHERE user_id = v_referrer_id FOR UPDATE;
        v_ref_bal_before := COALESCE(v_ref_wallet.ar_balance, 0);

        INSERT INTO public.token_wallets (user_id, ar_balance, ar_total_earned)
        VALUES (v_referrer_id, v_reward_ar, v_reward_ar)
        ON CONFLICT (user_id) DO UPDATE
        SET ar_balance = COALESCE(public.token_wallets.ar_balance, 0) + v_reward_ar,
            ar_total_earned = COALESCE(public.token_wallets.ar_total_earned, 0) + v_reward_ar,
            updated_at = now()
        RETURNING * INTO v_ref_wallet;

        INSERT INTO public.token_transactions (
          user_id, tx_type, token_currency, direction, amount, before_balance, balance_after,
          reference_code, note, created_by, idempotency_key, status, payment_order_id, metadata
        )
        VALUES (
          v_referrer_id, 'referral_ar_credited', 'AR', 'credit', v_reward_ar, v_ref_bal_before, v_ref_wallet.ar_balance,
          v_req.utr_number,
          format('Referral 1st Deposit Reward (5%% of ₹%s, max 100 AR): +%s AR Tokens', v_req.amount_inr, v_reward_ar),
          v_admin_id, v_ref_idem, 'completed', v_req.id,
          jsonb_build_object('referred_user_id', v_req.user_id, 'deposit_inr', v_req.amount_inr, 'rate_pct', 5, 'max_cap', 100)
        );

        INSERT INTO public.wallet_audit_logs (
          user_id, actor_id, actor_label, action, token_currency, amount,
          balance_before, balance_after, reserved_before, reserved_after,
          reference_id, reason
        )
        VALUES (
          v_referrer_id, v_admin_id, COALESCE(v_admin_id::text, 'referral_system'),
          'referral_first_deposit_5pct', 'AR', v_reward_ar,
          v_ref_bal_before, v_ref_wallet.ar_balance, COALESCE(v_ref_wallet.reserved_balance, 0), COALESCE(v_ref_wallet.reserved_balance, 0),
          v_req.id::text, format('5%% referral bonus on referred user 1st deposit (₹%s -> +%s AR)', v_req.amount_inr, v_reward_ar)
        );

        INSERT INTO public.notifications (
          user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
        )
        VALUES (
          v_referrer_id,
          'announcement',
          format('+%s AR Referral Deposit Bonus!', v_reward_ar),
          format('+%s AR रेफरल जमा बोनस!', v_reward_ar),
          format('Your referred friend completed their 1st Add Money deposit (₹%s)! You earned 5%% = +%s AR Tokens.', v_req.amount_inr, v_reward_ar),
          format('आपके रेफरल लिंक से जुड़े खिलाड़ी ने पहला ₹%s ऐड मनी किया! आपको 5%% = +%s AR टोकन मिले।', v_req.amount_inr, v_reward_ar),
          v_req.id,
          v_ref_idem
        )
        ON CONFLICT (dedupe_key) DO NOTHING;
      END IF;
    END IF;
  ELSE
    INSERT INTO public.notifications (
      user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
    )
    VALUES (
      v_req.user_id,
      'announcement',
      format('Top-Up Rejected (₹%s)', v_req.amount_inr),
      format('पेमेंट अस्वीकृत (₹%s)', v_req.amount_inr),
      format('Your ₹%s Add Money order (%s) was rejected. Reason: %s', v_req.amount_inr, COALESCE(v_req.order_code, v_req.utr_number), COALESCE(NULLIF(trim(COALESCE(p_admin_note, '')), ''), 'Payment UTR mismatch or unverified')),
      format('आपका ₹%s ऐड मनी अनुरोध (%s) अस्वीकृत हुआ। कारण: %s', v_req.amount_inr, COALESCE(v_req.order_code, v_req.utr_number), COALESCE(NULLIF(trim(COALESCE(p_admin_note, '')), ''), 'UTR सत्यापन विफल')),
      v_req.id,
      format('topup_rejected_%s', v_req.id)
    )
    ON CONFLICT (dedupe_key) DO NOTHING;
  END IF;

  RETURN v_req;
END;
$$;

REVOKE ALL ON FUNCTION public.process_wallet_topup_request(UUID, TEXT, TEXT, BOOLEAN, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_wallet_topup_request(UUID, TEXT, TEXT, BOOLEAN, INTEGER) TO authenticated, service_role;
