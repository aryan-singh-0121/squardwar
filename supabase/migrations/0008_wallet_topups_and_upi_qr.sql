-- =============================================================================
-- File: supabase/migrations/0008_wallet_topups_and_upi_qr.sql
-- Kya Kam Hai (Job): Squad War Migration 0008: 1. Wallet Add Cash -> A Tokens Top-Up Requests (amarmgr229-2@okhdfcbank UPI QR + UTR)
-- Features Controlled: Free Fire UID lock & profile identity columns, Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds, Invite-link referral deposit reward tracking
-- Tables: Creates public.wallet_topup_requests
-- Logic: RPCs/Functions: public.request_wallet_topup, public.process_wallet_topup_request, public.submit_quick_tournament_entry
-- Security/Perf: RLS policies: wallet_topups_select_own_or_admin
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- Squad War Migration 0008:
-- 1. Wallet Add Cash -> A Tokens Top-Up Requests (amarmgr229-2@okhdfcbank UPI QR + UTR)
-- 2. Strict UTR enforcement (min 8 alphanumeric chars) on direct match entry & add-cash for Email Payment Reader
-- 3. Service-role safe top-up approval + Email Reader linkage

CREATE TABLE IF NOT EXISTS public.wallet_topup_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount_inr INTEGER NOT NULL CHECK (amount_inr >= 10 AND amount_inr <= 100000),
  upi_id TEXT NOT NULL DEFAULT 'amarmgr229-2@okhdfcbank',
  utr_number TEXT UNIQUE NOT NULL CHECK (char_length(trim(utr_number)) >= 8),
  payment_proof_path TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  email_verified BOOLEAN NOT NULL DEFAULT false,
  admin_note TEXT,
  processed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_wallet_topups_user ON public.wallet_topup_requests (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_topups_status ON public.wallet_topup_requests (status, created_at DESC);

ALTER TABLE public.wallet_topup_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY wallet_topups_select_own_or_admin ON public.wallet_topup_requests
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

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
      'add_cash_credited'
    )
  );

ALTER TABLE public.email_payment_logs
  ADD COLUMN IF NOT EXISTS matched_topup_id UUID REFERENCES public.wallet_topup_requests(id) ON DELETE SET NULL;

-- Player submits Add Cash -> A Tokens request after scanning amarmgr229-2@okhdfcbank UPI QR
CREATE OR REPLACE FUNCTION public.request_wallet_topup(
  p_amount_inr INTEGER,
  p_utr_number TEXT,
  p_payment_proof_path TEXT DEFAULT NULL
)
RETURNS public.wallet_topup_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_clean_utr TEXT;
  v_req public.wallet_topup_requests%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED';
  END IF;

  IF NOT public.is_account_active(v_user_id) THEN
    RAISE EXCEPTION 'ACCOUNT_RESTRICTED';
  END IF;

  IF p_amount_inr < 10 OR p_amount_inr > 100000 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT: Enter a valid rupee amount between ₹10 and ₹1,00,000';
  END IF;

  v_clean_utr := upper(regexp_replace(trim(COALESCE(p_utr_number, '')), '[^A-Za-z0-9]', '', 'g'));
  IF char_length(v_clean_utr) < 8 THEN
    RAISE EXCEPTION 'UTR_REQUIRED: Enter a valid 8+ digit UPI UTR / Reference number';
  END IF;

  IF EXISTS (SELECT 1 FROM public.wallet_topup_requests WHERE utr_number = v_clean_utr) THEN
    RAISE EXCEPTION 'DUPLICATE_UTR: This UTR reference (%) has already been submitted', v_clean_utr;
  END IF;

  INSERT INTO public.wallet_topup_requests (
    user_id, amount_inr, upi_id, utr_number, payment_proof_path, status
  )
  VALUES (
    v_user_id, p_amount_inr, 'amarmgr229-2@okhdfcbank', v_clean_utr,
    NULLIF(trim(COALESCE(p_payment_proof_path, '')), ''), 'pending'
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
    format('Your ₹%s A-Token add-cash request (UTR: %s) is under review. Confirmed automatically via Email Reader within 10 minutes.', p_amount_inr, v_clean_utr),
    format('आपका ₹%s A-टोकन ऐड कैश अनुरोध (UTR: %s) समीक्षाधीन है। 10 मिनट में सत्यापित किया जाएगा।', p_amount_inr, v_clean_utr),
    v_req.id,
    format('topup_req_%s', v_req.id)
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN v_req;
END;
$$;

-- Admin / Email Reader approves or cancels Wallet Add Cash request
CREATE OR REPLACE FUNCTION public.process_wallet_topup_request(
  p_topup_id UUID,
  p_status TEXT,
  p_admin_note TEXT DEFAULT '',
  p_email_verified BOOLEAN DEFAULT false
)
RETURNS public.wallet_topup_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID;
  v_req public.wallet_topup_requests%ROWTYPE;
  v_wallet public.token_wallets%ROWTYPE;
BEGIN
  v_admin_id := auth.uid();
  IF auth.role() <> 'service_role' AND NOT (
    public.has_role('super_admin', v_admin_id) OR public.has_role('tournament_manager', v_admin_id)
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  SELECT * INTO v_req FROM public.wallet_topup_requests WHERE id = p_topup_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'TOPUP_NOT_FOUND';
  END IF;

  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'ALREADY_PROCESSED';
  END IF;

  UPDATE public.wallet_topup_requests
  SET status = p_status,
      email_verified = p_email_verified OR email_verified,
      admin_note = NULLIF(trim(COALESCE(p_admin_note, '')), ''),
      processed_by = v_admin_id,
      processed_at = now()
  WHERE id = p_topup_id
  RETURNING * INTO v_req;

  IF p_status = 'approved' THEN
    INSERT INTO public.token_wallets (user_id, balance, total_earned, total_paid_inr)
    VALUES (v_req.user_id, v_req.amount_inr, v_req.amount_inr, v_req.amount_inr)
    ON CONFLICT (user_id) DO UPDATE
    SET balance = public.token_wallets.balance + v_req.amount_inr,
        total_earned = public.token_wallets.total_earned + v_req.amount_inr,
        total_paid_inr = public.token_wallets.total_paid_inr + v_req.amount_inr,
        updated_at = now()
    RETURNING * INTO v_wallet;

    INSERT INTO public.token_transactions (
      user_id, tx_type, token_currency, direction, amount, balance_after, reference_code, upi_id, note, created_by
    )
    VALUES (
      v_req.user_id, 'add_cash_credited', 'A', 'credit', v_req.amount_inr, v_wallet.balance,
      v_req.utr_number, v_req.upi_id,
      format('Added ₹%s via UPI QR (+%s A Tokens)', v_req.amount_inr, v_req.amount_inr),
      v_admin_id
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

-- Tighten submit_quick_tournament_entry so direct UPI entries strictly enforce 8+ char UTR
CREATE OR REPLACE FUNCTION public.submit_quick_tournament_entry(
  p_tournament_id UUID,
  p_ff_ign TEXT,
  p_ff_uid TEXT,
  p_payment_reference TEXT DEFAULT NULL,
  p_payment_proof_path TEXT DEFAULT NULL,
  p_team_name TEXT DEFAULT NULL,
  p_token_currency TEXT DEFAULT NULL
)
RETURNS public.registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_tournament public.tournaments%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_wallet public.token_wallets%ROWTYPE;
  v_registration public.registrations%ROWTYPE;
  v_reserved_slots INTEGER;
  v_clean_ign TEXT;
  v_clean_uid TEXT;
  v_clean_utr TEXT;
  v_team_label TEXT;
  v_paid_by_tokens BOOLEAN := false;
  v_pay_status TEXT := 'not_required';
  v_reg_status TEXT := 'pending';
  v_pay_ref TEXT;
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

  IF char_length(v_clean_ign) < 2 OR char_length(v_clean_ign) > 40 THEN
    RAISE EXCEPTION 'INVALID_IGN: Enter your valid Free Fire In-Game Name (2-40 chars)';
  END IF;

  IF v_clean_uid !~ '^[0-9]{6,15}$' THEN
    RAISE EXCEPTION 'INVALID_UID: Enter a valid 6-15 digit Free Fire UID / ID Code';
  END IF;

  SELECT * INTO v_tournament FROM public.tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'TOURNAMENT_NOT_FOUND';
  END IF;

  IF v_tournament.status <> 'registration_open' THEN
    RAISE EXCEPTION 'REGISTRATION_CLOSED: Tournament registration is not open';
  END IF;

  IF v_tournament.entry_fee > 0 AND p_token_currency IN ('AR', 'A') THEN
    SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = v_user_id FOR UPDATE;
    IF p_token_currency = 'AR' THEN
      IF NOT FOUND OR v_wallet.ar_balance < v_tournament.entry_fee THEN
        RAISE EXCEPTION 'INSUFFICIENT_AR_TOKENS: Need % AR Tokens (Available: %)', v_tournament.entry_fee, COALESCE(v_wallet.ar_balance, 0);
      END IF;
      UPDATE public.token_wallets
      SET ar_balance = ar_balance - v_tournament.entry_fee,
          updated_at = now()
      WHERE user_id = v_user_id
      RETURNING * INTO v_wallet;

      INSERT INTO public.token_transactions (
        user_id, tx_type, token_currency, direction, amount, balance_after, tournament_id, note
      )
      VALUES (
        v_user_id, 'ar_entry_fee_spent', 'AR', 'debit', v_tournament.entry_fee, v_wallet.ar_balance,
        p_tournament_id, format('Joined %s using AR Referral Tokens', v_tournament.title_en)
      );
      v_pay_ref := 'AR-TOKEN-ENTRY';
    ELSE
      IF NOT FOUND OR v_wallet.balance < v_tournament.entry_fee THEN
        RAISE EXCEPTION 'INSUFFICIENT_A_TOKENS: Need % A Tokens (Available: %)', v_tournament.entry_fee, COALESCE(v_wallet.balance, 0);
      END IF;
      UPDATE public.token_wallets
      SET balance = balance - v_tournament.entry_fee,
          updated_at = now()
      WHERE user_id = v_user_id
      RETURNING * INTO v_wallet;

      INSERT INTO public.token_transactions (
        user_id, tx_type, token_currency, direction, amount, balance_after, tournament_id, note
      )
      VALUES (
        v_user_id, 'entry_fee_paid', 'A', 'debit', v_tournament.entry_fee, v_wallet.balance,
        p_tournament_id, format('Joined %s using A Tokens', v_tournament.title_en)
      );
      v_pay_ref := 'A-TOKEN-ENTRY';
    END IF;
    v_paid_by_tokens := true;
    v_pay_status := 'verified';
  ELSIF v_tournament.entry_fee > 0 THEN
    v_clean_utr := upper(regexp_replace(trim(COALESCE(p_payment_reference, '')), '[^A-Za-z0-9]', '', 'g'));
    IF char_length(v_clean_utr) < 8 THEN
      RAISE EXCEPTION 'UTR_REQUIRED: Valid 8+ character UPI UTR number is required for payment verification';
    END IF;
    v_pay_status := 'pending_verification';
    v_pay_ref := v_clean_utr;
  END IF;

  UPDATE public.profiles
  SET freefire_uid = v_clean_uid,
      game_nickname = v_clean_ign,
      updated_at = now()
  WHERE id = v_user_id;

  SELECT COUNT(*) INTO v_reserved_slots
  FROM public.registrations r
  WHERE r.tournament_id = p_tournament_id AND r.status IN ('pending', 'approved');

  IF v_reserved_slots >= v_tournament.maximum_slots THEN
    RAISE EXCEPTION 'TOURNAMENT_FULL: All slots are filled';
  END IF;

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
    tournament_id,
    team_id,
    status,
    payment_status,
    payment_amount,
    payment_reference,
    payment_proof_path,
    submitted_ff_ign,
    submitted_ff_uid,
    bot_check_status
  )
  VALUES (
    p_tournament_id,
    v_team.id,
    v_reg_status,
    v_pay_status,
    v_tournament.entry_fee,
    NULLIF(v_pay_ref, ''),
    NULLIF(trim(COALESCE(p_payment_proof_path, '')), ''),
    v_clean_ign,
    v_clean_uid,
    'pending'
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

  INSERT INTO public.notifications (
    user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
  )
  VALUES (
    v_user_id,
    'registration_received',
    CASE WHEN v_paid_by_tokens THEN 'Token Entry Confirmed — UID Review Queued' ELSE 'Payment & UTR Under Review' END,
    'प्रवेश और UTR समीक्षा के अधीन है',
    format('Your entry for %s (FF ID: %s • UTR: %s) is under review. Confirmed via Email Reader within 10 minutes.', v_tournament.title_en, v_clean_ign, COALESCE(v_pay_ref, 'TOKEN')),
    format('%s (FF ID: %s) के लिए आपका प्रवेश समीक्षाधीन है। हम 10 मिनट के भीतर पुष्टि करेंगे।', v_tournament.title_hi, v_clean_ign),
    v_registration.id,
    format('quick_entry_%s_%s', v_registration.id, extract(epoch FROM now())::bigint)
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN v_registration;
END;
$$;
