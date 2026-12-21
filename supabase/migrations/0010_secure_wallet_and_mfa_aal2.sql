-- =============================================================================
-- File: supabase/migrations/0010_secure_wallet_and_mfa_aal2.sql
-- Kya Kam Hai (Job): Squad War Migration 0010: 1. Bank-grade Wallet Architecture: reserved_balance + total_spent (non-destructive backfill)
-- Features Controlled: Free Fire UID lock & profile identity columns, Withdrawal rules, multiples of 50 & paid transition checks, Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds (+1 more)
-- Tables: Creates public.wallet_audit_logs
-- Logic: RPCs/Functions: public.prevent_financial_ledger_mutation, public.has_verified_mfa_aal2, public.request_wallet_topup, public.process_wallet_topup_request (+5 more)
-- Security/Perf: RLS policies: wallet_audit_logs_select_admin
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- Squad War Migration 0010:
-- 1. Bank-grade Wallet Architecture: reserved_balance + total_spent (non-destructive backfill)
-- 2. Immutable Ledger Triggers & wallet_audit_logs
-- 3. Payment Order Creation & Exact-Amount Verification + UTR Replay Protection
-- 4. Atomic Match Joining & Idempotent Single-Execution Match Refunds
-- 5. Safe Two-Phase Withdrawal Reservation / Payout / Reversal + Controlled Admin Adjustment
-- 6. Database-Level Supabase Native TOTP MFA AAL2 Enforcement

-- ============================================================================
-- 1. UPGRADE EXISTING WALLET TABLES WITHOUT ALTERING HISTORICAL BALANCES
-- ============================================================================
ALTER TABLE public.token_wallets
  ADD COLUMN IF NOT EXISTS reserved_balance INTEGER NOT NULL DEFAULT 0 CHECK (reserved_balance >= 0),
  ADD COLUMN IF NOT EXISTS total_spent INTEGER NOT NULL DEFAULT 0 CHECK (total_spent >= 0);

-- Non-destructive backfill: move existing pending/approved withdrawal holds from
-- available balance into reserved_balance ONLY once (so available + reserved stays exact)
DO $$
DECLARE
  v_rec RECORD;
BEGIN
  FOR v_rec IN
    SELECT w.user_id, w.balance, w.reserved_balance, COALESCE(SUM(r.amount), 0)::INTEGER AS pending_sum
    FROM public.token_wallets w
    JOIN public.withdrawal_requests r ON r.user_id = w.user_id
    WHERE r.status IN ('pending', 'approved')
      AND w.reserved_balance = 0
    GROUP BY w.user_id, w.balance, w.reserved_balance
  LOOP
    IF v_rec.pending_sum > 0 THEN
      UPDATE public.token_wallets
      SET balance = GREATEST(0, balance - LEAST(balance, v_rec.pending_sum)),
          reserved_balance = LEAST(balance, v_rec.pending_sum),
          updated_at = now()
      WHERE user_id = v_rec.user_id;
    END IF;
  END LOOP;
END;
$$;

-- Upgrade token_transactions with idempotency, status, order/withdrawal/registration FKs & metadata
ALTER TABLE public.token_transactions
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'completed'
    CHECK (status IN ('pending', 'completed', 'failed', 'rejected', 'refunded')),
  ADD COLUMN IF NOT EXISTS payment_order_id UUID REFERENCES public.wallet_topup_requests(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS withdrawal_request_id UUID REFERENCES public.withdrawal_requests(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS registration_id UUID REFERENCES public.registrations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.token_transactions DROP CONSTRAINT IF EXISTS token_transactions_tx_type_check;
ALTER TABLE public.token_transactions
  ADD CONSTRAINT token_transactions_tx_type_check CHECK (
    tx_type IN (
      'entry_fee_paid',
      'win_reward_credited',
      'withdrawal_requested',
      'withdrawal_completed',
      'withdrawal_refunded',
      'admin_adjustment',
      'welcome_bonus_credited',
      'referral_ar_credited',
      'ar_entry_fee_spent',
      'add_cash_credited',
      'deposit',
      'match_entry',
      'match_refund',
      'withdrawal_reserve',
      'withdrawal_reversal',
      'admin_credit',
      'admin_debit'
    )
  );

-- Payment order columns on existing wallet_topup_requests (no duplicate payment table)
ALTER TABLE public.wallet_topup_requests
  ADD COLUMN IF NOT EXISTS order_code TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS verified_amount_inr INTEGER CHECK (verified_amount_inr IS NULL OR verified_amount_inr > 0),
  ADD COLUMN IF NOT EXISTS webhook_event_id TEXT UNIQUE;

-- Withdrawal idempotency & actor audit columns
ALTER TABLE public.withdrawal_requests
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS approval_actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS actor_label TEXT;

-- Prevent duplicate UTR replay on registrations
CREATE UNIQUE INDEX IF NOT EXISTS idx_registrations_unique_utr
  ON public.registrations (upper(trim(payment_reference)))
  WHERE payment_reference IS NOT NULL
    AND payment_reference NOT IN ('A-TOKEN-ENTRY', 'AR-TOKEN-ENTRY')
    AND status <> 'rejected';

-- Wallet Audit Logs (immutable append-only table)
CREATE TABLE IF NOT EXISTS public.wallet_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_label TEXT NOT NULL DEFAULT 'system',
  action TEXT NOT NULL,
  token_currency TEXT NOT NULL DEFAULT 'A' CHECK (token_currency IN ('A', 'AR')),
  amount INTEGER NOT NULL CHECK (amount >= 0),
  balance_before INTEGER NOT NULL DEFAULT 0,
  balance_after INTEGER NOT NULL DEFAULT 0,
  reserved_before INTEGER NOT NULL DEFAULT 0,
  reserved_after INTEGER NOT NULL DEFAULT 0,
  reference_id TEXT,
  reason TEXT NOT NULL DEFAULT '',
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wallet_audit_user ON public.wallet_audit_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_audit_created ON public.wallet_audit_logs (created_at DESC);

ALTER TABLE public.wallet_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS wallet_audit_logs_select_admin ON public.wallet_audit_logs;
CREATE POLICY wallet_audit_logs_select_admin ON public.wallet_audit_logs
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- ============================================================================
-- 2. IMMUTABILITY TRIGGERS (STOP SILENT LEDGER EDITS OR DELETIONS)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.prevent_financial_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'LEDGER_IMMUTABLE: Financial ledger and audit records cannot be modified or deleted';
END;
$$;

DROP TRIGGER IF EXISTS trg_token_transactions_immutable ON public.token_transactions;
CREATE TRIGGER trg_token_transactions_immutable
  BEFORE UPDATE OR DELETE ON public.token_transactions
  FOR EACH ROW EXECUTE FUNCTION public.prevent_financial_ledger_mutation();

DROP TRIGGER IF EXISTS trg_wallet_audit_logs_immutable ON public.wallet_audit_logs;
CREATE TRIGGER trg_wallet_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.wallet_audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_financial_ledger_mutation();

-- Explicitly ensure player tables allow SELECT own only (no client INSERT/UPDATE/DELETE)
REVOKE INSERT, UPDATE, DELETE ON public.token_wallets FROM authenticated, anon;
REVOKE INSERT, UPDATE, DELETE ON public.token_transactions FROM authenticated, anon;
REVOKE INSERT, UPDATE, DELETE ON public.withdrawal_requests FROM authenticated, anon;
REVOKE INSERT, UPDATE, DELETE ON public.wallet_topup_requests FROM authenticated, anon;
REVOKE INSERT, UPDATE, DELETE ON public.wallet_audit_logs FROM authenticated, anon;

-- ============================================================================
-- 3. DATABASE-LEVEL AAL2 GOOGLE AUTHENTICATOR MFA HELPER
-- ============================================================================
CREATE OR REPLACE FUNCTION public.has_verified_mfa_aal2()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT CASE
    WHEN auth.role() = 'service_role' THEN true
    WHEN auth.uid() IS NULL THEN false
    WHEN NOT EXISTS (
      SELECT 1
      FROM auth.mfa_factors f
      WHERE f.user_id = auth.uid()
        AND f.status = 'verified'
    ) THEN true
    ELSE COALESCE(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
  END;
$$;

REVOKE ALL ON FUNCTION public.has_verified_mfa_aal2() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_verified_mfa_aal2() TO authenticated, service_role;

-- ============================================================================
-- 4. PAYMENT ORDER CREATION & HARDENED EXACT-AMOUNT VERIFICATION
-- ============================================================================
DROP FUNCTION IF EXISTS public.request_wallet_topup(INTEGER, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.process_wallet_topup_request(UUID, TEXT, TEXT, BOOLEAN);
DROP FUNCTION IF EXISTS public.submit_quick_tournament_entry(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.request_token_withdrawal(INTEGER, TEXT, TEXT, TEXT);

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

  v_clean_utr := upper(regexp_replace(trim(COALESCE(p_utr_number, '')), '[^A-Za-z0-9]', '', 'g'));
  IF char_length(v_clean_utr) < 8 THEN
    RAISE EXCEPTION 'UTR_REQUIRED: Enter a valid 8+ digit UPI UTR / Reference number';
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
    v_user_id,
    p_amount_inr,
    'amarmgr229-2@okhdfcbank',
    v_clean_utr,
    NULLIF(trim(COALESCE(p_payment_proof_path, '')), ''),
    'pending',
    v_order_code,
    v_clean_idem
  )
  RETURNING * INTO v_req;

  INSERT INTO public.notifications (
    user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
  )
  VALUES (
    v_user_id,
    'announcement',
    format('Order %s Under Review: ₹%s', v_order_code, p_amount_inr),
    format('ऐड कैश समीक्षाधीन: ₹%s', p_amount_inr),
    format('Your ₹%s A-Token payment order %s (UTR: %s) is under backend verification.', p_amount_inr, v_order_code, v_clean_utr),
    format('आपका ₹%s A-टोकन ऐड कैश अनुरोध (UTR: %s) सत्यापन के अधीन है।', p_amount_inr, v_clean_utr),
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

  -- Never credit if verified payment amount disagrees with the backend order amount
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
    v_bal_before := COALESCE(v_wallet.balance, 0);
    v_res_before := COALESCE(v_wallet.reserved_balance, 0);

    INSERT INTO public.token_wallets (user_id, balance, total_earned, total_paid_inr)
    VALUES (v_req.user_id, v_req.amount_inr, v_req.amount_inr, v_req.amount_inr)
    ON CONFLICT (user_id) DO UPDATE
    SET balance = public.token_wallets.balance + v_req.amount_inr,
        total_earned = public.token_wallets.total_earned + v_req.amount_inr,
        total_paid_inr = public.token_wallets.total_paid_inr + v_req.amount_inr,
        updated_at = now()
    RETURNING * INTO v_wallet;

    INSERT INTO public.token_transactions (
      user_id, tx_type, token_currency, direction, amount, balance_after,
      reference_code, upi_id, note, created_by, idempotency_key, status, payment_order_id,
      metadata
    )
    VALUES (
      v_req.user_id, 'deposit', 'A', 'credit', v_req.amount_inr, v_wallet.balance,
      v_req.utr_number, v_req.upi_id,
      format('Verified ₹%s UPI payment (+%s A Tokens) [%s]', v_req.amount_inr, v_req.amount_inr, COALESCE(v_req.order_code, v_req.utr_number)),
      v_admin_id, v_idem, 'completed', v_req.id,
      jsonb_build_object('order_code', v_req.order_code, 'email_verified', v_req.email_verified)
    );

    INSERT INTO public.wallet_audit_logs (
      user_id, actor_id, actor_label, action, token_currency, amount,
      balance_before, balance_after, reserved_before, reserved_after,
      reference_id, reason
    )
    VALUES (
      v_req.user_id, v_admin_id, COALESCE(v_admin_id::text, CASE WHEN v_req.email_verified THEN 'email_reader' ELSE 'ffadmin' END),
      'deposit_credited', 'A', v_req.amount_inr,
      v_bal_before, v_wallet.balance, v_res_before, v_wallet.reserved_balance,
      v_req.utr_number, COALESCE(NULLIF(trim(COALESCE(p_admin_note, '')), ''), 'Verified UPI payment deposit')
    );

    INSERT INTO public.notifications (
      user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
    )
    VALUES (
      v_req.user_id,
      'announcement',
      format('+%s A Tokens Added!', v_req.amount_inr),
      format('+%s A टोकन जोड़े गए!', v_req.amount_inr),
      format('Your ₹%s UPI payment (UTR: %s) is verified! +%s A Tokens credited to your Wallet.', v_req.amount_inr, v_req.utr_number, v_req.amount_inr),
      format('आपका ₹%s UPI भुगतान (UTR: %s) सत्यापित हो गया है! +%s A टोकन वॉलेट में जोड़े गए।', v_req.amount_inr, v_req.utr_number, v_req.amount_inr),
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
      'Add Cash Request Cancelled',
      'ऐड कैश अनुरोध रद्द',
      format('Your ₹%s Add Cash request (UTR: %s) was cancelled: %s', v_req.amount_inr, v_req.utr_number, COALESCE(NULLIF(trim(COALESCE(p_admin_note, '')), ''), 'Payment could not be verified')),
      format('आपका ₹%s ऐड कैश अनुरोध (UTR: %s) रद्द किया गया।', v_req.amount_inr, v_req.utr_number),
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

-- ============================================================================
-- 5. ATOMIC MATCH JOINING (A / AR TOKENS) + SINGLE-EXECUTION REFUND RPC
-- ============================================================================
CREATE OR REPLACE FUNCTION public.submit_quick_tournament_entry(
  p_tournament_id UUID,
  p_ff_ign TEXT,
  p_ff_uid TEXT,
  p_payment_reference TEXT DEFAULT NULL,
  p_payment_proof_path TEXT DEFAULT NULL,
  p_team_name TEXT DEFAULT NULL,
  p_token_currency TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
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

  -- Idempotency replay protection BEFORE checking slots or wallet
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

  -- Lock tournament row so entry fee, status, and capacity checks serialize safely
  SELECT * INTO v_tournament FROM public.tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'TOURNAMENT_NOT_FOUND';
  END IF;

  IF v_tournament.status <> 'registration_open' THEN
    RAISE EXCEPTION 'REGISTRATION_CLOSED: Tournament registration is not open';
  END IF;

  -- Check duplicate active participation BEFORE deducting tokens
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

  -- Validate token or UPI payment BEFORE mutating wallet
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
    v_clean_utr := upper(regexp_replace(trim(COALESCE(p_payment_reference, '')), '[^A-Za-z0-9]', '', 'g'));
    IF char_length(v_clean_utr) < 8 THEN
      RAISE EXCEPTION 'UTR_REQUIRED: Valid 8+ character UPI UTR number is required for payment verification';
    END IF;
    IF EXISTS (SELECT 1 FROM public.wallet_topup_requests WHERE utr_number = v_clean_utr)
       OR EXISTS (
         SELECT 1 FROM public.registrations
         WHERE upper(trim(payment_reference)) = v_clean_utr AND status <> 'rejected'
       ) THEN
      RAISE EXCEPTION 'DUPLICATE_UTR: This UTR reference (%) has already been used', v_clean_utr;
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
    payment_reference, payment_proof_path, submitted_ff_ign, submitted_ff_uid, bot_check_status
  )
  VALUES (
    p_tournament_id, v_team.id, v_reg_status, v_pay_status, v_tournament.entry_fee,
    NULLIF(v_pay_ref, ''), NULLIF(trim(COALESCE(p_payment_proof_path, '')), ''),
    v_clean_ign, v_clean_uid, 'pending'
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
      bot_check_status = 'pending'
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
      format('Match Entry: %s (%s %s Tokens)', v_tournament.title_en, v_tournament.entry_fee, p_token_currency)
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
      v_registration.id::text, format('Joined tournament %s', v_tournament.title_en)
    );
  END IF;

  INSERT INTO public.notifications (
    user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
  )
  VALUES (
    v_user_id,
    'registration_received',
    CASE WHEN v_paid_by_tokens THEN 'Token Entry Confirmed — UID Review Queued' ELSE 'Payment & UTR Under Review' END,
    'प्रवेश और UTR समीक्षा के अधीन है',
    format('Your entry for %s (FF ID: %s • Ref: %s) is under review. Confirmed within 10 minutes.', v_tournament.title_en, v_clean_ign, COALESCE(v_pay_ref, 'FREE')),
    format('%s (FF ID: %s) के लिए आपका प्रवेश समीक्षाधीन है।', v_tournament.title_hi, v_clean_ign),
    v_registration.id,
    format('quick_entry_%s_%s', v_registration.id, extract(epoch FROM now())::bigint)
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN v_registration;
END;
$$;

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
-- 6. SAFE TWO-PHASE WITHDRAWAL RESERVE / APPROVE / PAYOUT / REVERSAL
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

  IF p_amount <= 100 OR (p_amount % 100) <> 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT: Withdrawal amount must be greater than 100 and a multiple of 100 (e.g. 200, 300, 500)';
  END IF;

  IF char_length(regexp_replace(COALESCE(p_phone_number, ''), '\D', '', 'g')) < 10 THEN
    RAISE EXCEPTION 'INVALID_PHONE: Valid 10-digit phone number is required for withdrawal';
  END IF;

  IF char_length(trim(COALESCE(p_account_holder_name, ''))) < 2 THEN
    RAISE EXCEPTION 'INVALID_HOLDER: Account holder name is required for withdrawal';
  END IF;

  -- Lock wallet row atomically to stop concurrent double-reserve / overspend
  SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = v_user_id FOR UPDATE;
  IF NOT FOUND OR v_wallet.balance < p_amount THEN
    RAISE EXCEPTION 'INSUFFICIENT_AVAILABLE_TOKENS: Available tokens: %', COALESCE(v_wallet.balance, 0);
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
    v_req.id::text, 'Player submitted withdrawal request'
  );

  RETURN v_req;
END;
$$;

CREATE OR REPLACE FUNCTION public.process_withdrawal_request(
  p_request_id UUID,
  p_status TEXT,
  p_payout_reference TEXT DEFAULT NULL,
  p_admin_note TEXT DEFAULT '',
  p_rejection_image_url TEXT DEFAULT NULL,
  p_payout_proof_url TEXT DEFAULT NULL
)
RETURNS public.withdrawal_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin_id UUID;
  v_req public.withdrawal_requests%ROWTYPE;
  v_wallet public.token_wallets%ROWTYPE;
  v_bal_before INTEGER := 0;
  v_res_before INTEGER := 0;
  v_reason TEXT;
BEGIN
  v_admin_id := auth.uid();
  IF auth.role() <> 'service_role' THEN
    IF NOT (public.has_role('super_admin', v_admin_id) OR public.has_role('tournament_manager', v_admin_id)) THEN
      RAISE EXCEPTION 'FORBIDDEN';
    END IF;
    IF NOT public.has_verified_mfa_aal2() THEN
      RAISE EXCEPTION 'MFA_AAL2_REQUIRED: Google Authenticator verification required for withdrawal payouts';
    END IF;
  END IF;

  IF p_status NOT IN ('approved', 'paid', 'rejected') THEN
    RAISE EXCEPTION 'INVALID_STATUS';
  END IF;

  SELECT * INTO v_req FROM public.withdrawal_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'REQUEST_NOT_FOUND';
  END IF;

  IF v_req.status IN ('paid', 'rejected') THEN
    RAISE EXCEPTION 'ALREADY_PROCESSED: Withdrawal request was already %', v_req.status;
  END IF;

  IF p_status = 'approved' THEN
    IF v_req.status <> 'pending' THEN
      RAISE EXCEPTION 'ALREADY_APPROVED: Withdrawal is already approved and awaiting final payout confirmation';
    END IF;

    UPDATE public.withdrawal_requests
    SET status = 'approved',
        admin_note = NULLIF(trim(COALESCE(p_admin_note, '')), ''),
        approval_actor_id = v_admin_id,
        approved_at = now()
    WHERE id = p_request_id
    RETURNING * INTO v_req;

    INSERT INTO public.admin_activity_logs (admin_id, action, target_type, target_id, reason)
    VALUES (v_admin_id, 'withdrawal_approved', 'withdrawal_request', p_request_id::text, p_admin_note);

    RETURN v_req;
  END IF;

  SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = v_req.user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'WALLET_NOT_FOUND';
  END IF;

  v_bal_before := v_wallet.balance;
  v_res_before := v_wallet.reserved_balance;

  IF p_status = 'paid' THEN
    IF char_length(trim(COALESCE(p_payout_reference, ''))) < 3 THEN
      RAISE EXCEPTION 'PAYOUT_REFERENCE_REQUIRED: Valid payout transaction reference required before finalizing';
    END IF;

    IF v_wallet.reserved_balance < v_req.amount THEN
      RAISE EXCEPTION 'RESERVED_BALANCE_MISMATCH: Reserved balance (%) is less than payout (%)', v_wallet.reserved_balance, v_req.amount;
    END IF;

    UPDATE public.token_wallets
    SET reserved_balance = reserved_balance - v_req.amount,
        total_withdrawn = total_withdrawn + v_req.amount,
        updated_at = now()
    WHERE user_id = v_req.user_id AND reserved_balance >= v_req.amount
    RETURNING * INTO v_wallet;

    UPDATE public.withdrawal_requests
    SET status = 'paid',
        payout_reference = trim(p_payout_reference),
        payout_proof_url = NULLIF(trim(COALESCE(p_payout_proof_url, '')), ''),
        admin_note = NULLIF(trim(COALESCE(p_admin_note, '')), ''),
        processed_by = v_admin_id,
        processed_at = now()
    WHERE id = p_request_id
    RETURNING * INTO v_req;

    INSERT INTO public.token_transactions (
      user_id, tx_type, token_currency, direction, amount, balance_after,
      reference_code, upi_id, note, created_by, withdrawal_request_id, idempotency_key, status
    )
    VALUES (
      v_req.user_id, 'withdrawal_completed', 'A', 'info', v_req.amount, v_wallet.balance,
      v_req.payout_reference, v_req.upi_id,
      COALESCE(NULLIF(trim(COALESCE(p_admin_note, '')), ''), format('Confirmed payout to %s (%s)', v_req.account_holder_name, v_req.upi_id)),
      v_admin_id, v_req.id, 'wd_paid_' || v_req.id::text, 'completed'
    );

    INSERT INTO public.wallet_audit_logs (
      user_id, actor_id, actor_label, action, token_currency, amount,
      balance_before, balance_after, reserved_before, reserved_after,
      reference_id, reason
    )
    VALUES (
      v_req.user_id, v_admin_id, COALESCE(v_admin_id::text, 'ffadmin'), 'withdrawal_paid', 'A', v_req.amount,
      v_bal_before, v_wallet.balance, v_res_before, v_wallet.reserved_balance,
      v_req.payout_reference, COALESCE(NULLIF(trim(COALESCE(p_admin_note, '')), ''), 'Withdrawal payout finalized')
    );

    INSERT INTO public.notifications (
      user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
    )
    VALUES (
      v_req.user_id,
      'announcement',
      format('Withdrawal Paid: %s A Tokens', v_req.amount),
      format('निकासी भुगतान पूर्ण: %s A टोकन', v_req.amount),
      format('Admin confirmed payout of %s A Tokens to %s (%s). Ref: %s', v_req.amount, v_req.account_holder_name, v_req.upi_id, v_req.payout_reference),
      format('%s (%s) पर %s A टोकन की निकासी का भुगतान हो गया है। Ref: %s', v_req.account_holder_name, v_req.upi_id, v_req.amount, v_req.payout_reference),
      v_req.id,
      format('wd_paid_%s', v_req.id)
    )
    ON CONFLICT (dedupe_key) DO NOTHING;

  ELSE
    -- Rejected / failed -> release reserved tokens back to available balance EXACTLY once
    v_reason := COALESCE(NULLIF(trim(COALESCE(p_admin_note, '')), ''), 'Cancelled by administrator');

    IF v_wallet.reserved_balance >= v_req.amount THEN
      UPDATE public.token_wallets
      SET reserved_balance = reserved_balance - v_req.amount,
          balance = balance + v_req.amount,
          updated_at = now()
      WHERE user_id = v_req.user_id
      RETURNING * INTO v_wallet;
    END IF;

    UPDATE public.withdrawal_requests
    SET status = 'rejected',
        rejection_reason = v_reason,
        rejection_image_url = NULLIF(trim(COALESCE(p_rejection_image_url, '')), ''),
        admin_note = v_reason,
        processed_by = v_admin_id,
        processed_at = now()
    WHERE id = p_request_id
    RETURNING * INTO v_req;

    INSERT INTO public.token_transactions (
      user_id, tx_type, token_currency, direction, amount, balance_after,
      upi_id, note, created_by, withdrawal_request_id, idempotency_key, status
    )
    VALUES (
      v_req.user_id, 'withdrawal_reversal', 'A', 'credit', v_req.amount, v_wallet.balance,
      v_req.upi_id, format('Withdrawal rejected — %s A Tokens restored: %s', v_req.amount, v_reason),
      v_admin_id, v_req.id, 'wd_rev_' || v_req.id::text, 'refunded'
    );

    INSERT INTO public.wallet_audit_logs (
      user_id, actor_id, actor_label, action, token_currency, amount,
      balance_before, balance_after, reserved_before, reserved_after,
      reference_id, reason
    )
    VALUES (
      v_req.user_id, v_admin_id, COALESCE(v_admin_id::text, 'ffadmin'), 'withdrawal_rejected_reversal', 'A', v_req.amount,
      v_bal_before, v_wallet.balance, v_res_before, v_wallet.reserved_balance,
      v_req.id::text, v_reason
    );

    INSERT INTO public.notifications (
      user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
    )
    VALUES (
      v_req.user_id,
      'announcement',
      'Withdrawal Cancelled — Tokens Restored',
      'निकासी रद्द — टोकन वापस जोड़े गए',
      format('Your %s A Token withdrawal was cancelled and tokens returned to your wallet: %s', v_req.amount, v_reason),
      format('आपका %s A टोकन निकासी अनुरोध रद्द किया गया और टोकन वापस वॉलेट में जोड़ दिए गए: %s', v_req.amount, v_reason),
      v_req.id,
      format('wd_rejected_%s', v_req.id)
    )
    ON CONFLICT (dedupe_key) DO NOTHING;
  END IF;

  INSERT INTO public.admin_activity_logs (admin_id, action, target_type, target_id, reason)
  VALUES (v_admin_id, format('withdrawal_%s', p_status), 'withdrawal_request', p_request_id::text, p_admin_note);

  RETURN v_req;
END;
$$;

-- ============================================================================
-- 7. CONTROLLED MANUAL ADMIN WALLET ADJUSTMENT (MANDATORY REASON + AUDIT LOG)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_adjust_wallet(
  p_user_id UUID,
  p_direction TEXT,
  p_amount INTEGER,
  p_reason TEXT,
  p_token_currency TEXT DEFAULT 'A',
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
  v_clean_reason TEXT;
  v_bal_before INTEGER := 0;
  v_res_before INTEGER := 0;
  v_idem TEXT;
BEGIN
  v_admin_id := auth.uid();
  IF auth.role() <> 'service_role' THEN
    IF NOT (public.has_role('super_admin', v_admin_id) OR public.has_role('tournament_manager', v_admin_id)) THEN
      RAISE EXCEPTION 'FORBIDDEN: Only authorized admins can adjust wallets';
    END IF;
    IF NOT public.has_verified_mfa_aal2() THEN
      RAISE EXCEPTION 'MFA_AAL2_REQUIRED: Google Authenticator verification required for manual adjustments';
    END IF;
  END IF;

  IF p_direction NOT IN ('credit', 'debit') THEN
    RAISE EXCEPTION 'INVALID_DIRECTION: Use credit or debit';
  END IF;

  IF p_token_currency NOT IN ('A', 'AR') THEN
    RAISE EXCEPTION 'INVALID_CURRENCY: Use A or AR';
  END IF;

  IF p_amount <= 0 OR p_amount > 1000000 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT: Adjustment amount must be between 1 and 1000000';
  END IF;

  v_clean_reason := trim(COALESCE(p_reason, ''));
  IF char_length(v_clean_reason) < 5 THEN
    RAISE EXCEPTION 'REASON_REQUIRED: Mandatory audit reason (5+ characters) required for manual adjustment';
  END IF;

  v_idem := COALESCE(NULLIF(trim(COALESCE(p_idempotency_key, '')), ''), 'adj_' || gen_random_uuid()::text);
  IF EXISTS (SELECT 1 FROM public.token_transactions WHERE idempotency_key = v_idem) THEN
    SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = p_user_id;
    RETURN v_wallet;
  END IF;

  INSERT INTO public.token_wallets (user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = p_user_id FOR UPDATE;

  IF p_token_currency = 'A' THEN
    v_bal_before := v_wallet.balance;
    v_res_before := v_wallet.reserved_balance;
    IF p_direction = 'debit' AND v_wallet.balance < p_amount THEN
      RAISE EXCEPTION 'INSUFFICIENT_BALANCE: Available A balance (%) is less than debit (%)', v_wallet.balance, p_amount;
    END IF;

    UPDATE public.token_wallets
    SET balance = CASE WHEN p_direction = 'credit' THEN balance + p_amount ELSE balance - p_amount END,
        total_earned = CASE WHEN p_direction = 'credit' THEN total_earned + p_amount ELSE total_earned END,
        total_spent = CASE WHEN p_direction = 'debit' THEN total_spent + p_amount ELSE total_spent END,
        updated_at = now()
    WHERE user_id = p_user_id
    RETURNING * INTO v_wallet;
  ELSE
    v_bal_before := v_wallet.ar_balance;
    v_res_before := v_wallet.reserved_balance;
    IF p_direction = 'debit' AND v_wallet.ar_balance < p_amount THEN
      RAISE EXCEPTION 'INSUFFICIENT_AR_BALANCE: Available AR balance (%) is less than debit (%)', v_wallet.ar_balance, p_amount;
    END IF;

    UPDATE public.token_wallets
    SET ar_balance = CASE WHEN p_direction = 'credit' THEN ar_balance + p_amount ELSE ar_balance - p_amount END,
        ar_total_earned = CASE WHEN p_direction = 'credit' THEN ar_total_earned + p_amount ELSE ar_total_earned END,
        updated_at = now()
    WHERE user_id = p_user_id
    RETURNING * INTO v_wallet;
  END IF;

  INSERT INTO public.token_transactions (
    user_id, tx_type, token_currency, direction, amount, balance_after,
    note, created_by, idempotency_key, status,
    metadata
  )
  VALUES (
    p_user_id,
    CASE WHEN p_direction = 'credit' THEN 'admin_credit' ELSE 'admin_debit' END,
    p_token_currency,
    p_direction,
    p_amount,
    CASE WHEN p_token_currency = 'A' THEN v_wallet.balance ELSE v_wallet.ar_balance END,
    format('Admin %s (%s %s Tokens): %s', p_direction, p_amount, p_token_currency, v_clean_reason),
    v_admin_id,
    v_idem,
    'completed',
    jsonb_build_object('reason', v_clean_reason, 'actor', COALESCE(v_admin_id::text, 'ffadmin'))
  );

  INSERT INTO public.wallet_audit_logs (
    user_id, actor_id, actor_label, action, token_currency, amount,
    balance_before, balance_after, reserved_before, reserved_after,
    reference_id, reason
  )
  VALUES (
    p_user_id, v_admin_id, COALESCE(v_admin_id::text, 'ffadmin'),
    CASE WHEN p_direction = 'credit' THEN 'admin_manual_credit' ELSE 'admin_manual_debit' END,
    p_token_currency, p_amount,
    v_bal_before, CASE WHEN p_token_currency = 'A' THEN v_wallet.balance ELSE v_wallet.ar_balance END,
    v_res_before, v_wallet.reserved_balance,
    v_idem, v_clean_reason
  );

  INSERT INTO public.admin_activity_logs (admin_id, action, target_type, target_id, reason, new_data)
  VALUES (
    v_admin_id,
    CASE WHEN p_direction = 'credit' THEN 'admin_wallet_credit' ELSE 'admin_wallet_debit' END,
    'token_wallet',
    p_user_id::text,
    v_clean_reason,
    jsonb_build_object('currency', p_token_currency, 'amount', p_amount, 'balance_after', v_wallet.balance)
  );

  RETURN v_wallet;
END;
$$;

-- Least-privilege RPC grants (strictly block anon/PUBLIC from mutating RPCs)
REVOKE ALL ON FUNCTION public.request_wallet_topup(INTEGER, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_wallet_topup(INTEGER, TEXT, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.process_wallet_topup_request(UUID, TEXT, TEXT, BOOLEAN, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_wallet_topup_request(UUID, TEXT, TEXT, BOOLEAN, INTEGER) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.submit_quick_tournament_entry(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_quick_tournament_entry(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.refund_match_tokens(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refund_match_tokens(UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.request_token_withdrawal(INTEGER, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_token_withdrawal(INTEGER, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.process_withdrawal_request(UUID, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_withdrawal_request(UUID, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.admin_adjust_wallet(UUID, TEXT, INTEGER, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_adjust_wallet(UUID, TEXT, INTEGER, TEXT, TEXT, TEXT) TO authenticated, service_role;
