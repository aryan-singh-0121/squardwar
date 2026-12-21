-- =============================================================================
-- File: supabase/migrations/0028_topup_credits_ar_tokens_and_admin_upi.sql
-- Kya Kam Hai (Job): Squad War Migration 0028: 1. Bought / Add-Money tokens credit AR Tokens ONLY (non-withdrawable play tokens)
-- Features Controlled: Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds
-- Tables: Core schema helpers/seed
-- Logic: RPCs/Functions: public.request_wallet_topup, public.process_wallet_topup_request, public.get_treasury_pool_totals
-- Security/Perf: Transaction-safe least-privilege execution
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- =============================================================================
-- Squad War Migration 0028:
-- 1. Bought / Add-Money tokens credit AR Tokens ONLY (non-withdrawable play tokens)
--    so players must compete and win matches to convert AR -> withdrawable A Tokens.
-- 2. Receiver UPI ID is read dynamically from public.site_settings.contact_config->>'merchantUpiId'
--    with fallback to 'amarmgr229-2@okhdfcbank'.
-- 3. Update get_treasury_pool_totals() pending counters accurately.
-- =============================================================================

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
  v_merchant_upi TEXT;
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

  IF p_amount_inr < 10 OR p_amount_inr > 10000 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT: Enter a valid rupee amount between ₹10 and ₹10,000';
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

  SELECT COALESCE(NULLIF(trim(contact_config->>'merchantUpiId'), ''), 'amarmgr229-2@okhdfcbank')
  INTO v_merchant_upi
  FROM public.site_settings
  WHERE singleton_key = 'default'
  LIMIT 1;

  v_merchant_upi := COALESCE(NULLIF(trim(COALESCE(v_merchant_upi, '')), ''), 'amarmgr229-2@okhdfcbank');
  v_order_code := 'SW-ORD-' || upper(substring(replace(gen_random_uuid()::text, '-', '') FROM 1 FOR 10));

  INSERT INTO public.wallet_topup_requests (
    user_id, amount_inr, upi_id, utr_number, payment_proof_path, status, order_code, idempotency_key
  )
  VALUES (
    v_user_id, p_amount_inr, v_merchant_upi, v_clean_utr,
    NULLIF(trim(COALESCE(p_payment_proof_path, '')), ''), 'pending', v_order_code, v_clean_idem
  )
  RETURNING * INTO v_req;

  INSERT INTO public.notifications (
    user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
  )
  VALUES (
    v_user_id,
    'announcement',
    format('Add Money Submitted: ₹%s -> %s AR', p_amount_inr, p_amount_inr),
    format('ऐड मनी अनुरोध भेजा गया: ₹%s -> %s AR', p_amount_inr, p_amount_inr),
    format('Your ₹%s AR-Token add-money request (Order %s • UTR: %s) is under review. Admin approval credits %s AR Tokens for match play.', p_amount_inr, v_order_code, v_clean_utr, p_amount_inr),
    format('आपका ₹%s AR-टोकन ऐड मनी अनुरोध (UTR: %s) समीक्षाधीन है। सत्यापन के बाद %s AR टोकन मिलेंगे।', p_amount_inr, v_clean_utr, p_amount_inr),
    v_req.id,
    format('topup_req_%s', v_req.id)
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN v_req;
END;
$$;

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
  ELSE
    INSERT INTO public.notifications (
      user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
    )
    VALUES (
      v_req.user_id,
      'announcement',
      'Add Money Request Cancelled',
      'ऐड मनी अनुरोध रद्द',
      format('Your ₹%s Add Money request (UTR: %s) was cancelled: %s', v_req.amount_inr, v_req.utr_number, COALESCE(NULLIF(trim(COALESCE(p_admin_note, '')), ''), 'Payment could not be verified')),
      format('आपका ₹%s ऐड मनी अनुरोध (UTR: %s) रद्द किया गया।', v_req.amount_inr, v_req.utr_number),
      v_req.id,
      format('topup_rejected_%s', v_req.id)
    )
    ON CONFLICT (dedupe_key) DO NOTHING;
  END IF;

  INSERT INTO public.admin_activity_logs (admin_id, action, target_type, target_id, reason)
  VALUES (v_admin_id, format('wallet_topup_%s', p_status), 'wallet_topup', p_topup_id::text, p_admin_note);

  RETURN v_req;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_treasury_pool_totals()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_circulating_a NUMERIC := 0;
  v_reserved_a NUMERIC := 0;
  v_issued_ar NUMERIC := 0;
  v_wallet_count BIGINT := 0;
  v_pending_topup_ar NUMERIC := 0;
BEGIN
  SELECT
    COALESCE(SUM(GREATEST(0, COALESCE(balance, 0))), 0),
    COALESCE(SUM(GREATEST(0, COALESCE(reserved_balance, 0))), 0),
    COALESCE(SUM(GREATEST(0, COALESCE(ar_balance, 0))), 0),
    COUNT(*)
  INTO v_circulating_a, v_reserved_a, v_issued_ar, v_wallet_count
  FROM public.token_wallets;

  SELECT
    COALESCE(SUM(GREATEST(0, COALESCE(amount_inr, 0))), 0)
  INTO v_pending_topup_ar
  FROM public.wallet_topup_requests
  WHERE status = 'pending';

  RETURN jsonb_build_object(
    'circulating_a', v_circulating_a,
    'reserved_a', v_reserved_a,
    'issued_a', v_circulating_a + v_reserved_a,
    'issued_ar', v_issued_ar,
    'pending_topup_a', 0,
    'pending_topup_ar', v_pending_topup_ar,
    'wallet_count', v_wallet_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.request_wallet_topup(INTEGER, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_wallet_topup(INTEGER, TEXT, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.process_wallet_topup_request(UUID, TEXT, TEXT, BOOLEAN, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_wallet_topup_request(UUID, TEXT, TEXT, BOOLEAN, INTEGER) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_treasury_pool_totals() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_treasury_pool_totals() TO authenticated, service_role;
