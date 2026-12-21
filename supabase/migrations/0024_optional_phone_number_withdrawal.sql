-- =============================================================================
-- File: supabase/migrations/0024_optional_phone_number_withdrawal.sql
-- Kya Kam Hai (Job): Migration: Make contact phone number optional on token withdrawals (no SMS OTP required) CREATE OR REPLACE FUNCTION public.request_token_withdrawal(
-- Features Controlled: Withdrawal rules, multiples of 50 & paid transition checks, Dual-token ledger, 10k admin pool & atomic balance updates
-- Tables: Core schema helpers/seed
-- Logic: RPCs/Functions: public.request_token_withdrawal
-- Security/Perf: Transaction-safe least-privilege execution
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- Migration: Make contact phone number optional on token withdrawals (no SMS OTP required)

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
$$;
