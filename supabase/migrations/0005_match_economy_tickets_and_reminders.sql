-- =============================================================================
-- File: supabase/migrations/0005_match_economy_tickets_and_reminders.sql
-- Kya Kam Hai (Job): ArenaX Migration 0005: Extended Match Modes, Entry Fee QR, Match Tickets, Game Token Wallet, Withdrawal Requests, 1-Month UPI Ledger & Reminder Support
-- Features Controlled: Free Fire UID lock & profile identity columns, Withdrawal rules, multiples of 50 & paid transition checks, Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds
-- Tables: Creates public.match_tickets, public.token_wallets, public.token_transactions, public.withdrawal_requests
-- Logic: RPCs/Functions: public.register_team_for_tournament, public.issue_tickets_for_registration, public.approve_win_reward_tokens, public.request_token_withdrawal (+1 more)
-- Security/Perf: RLS policies: match_tickets_select_own_or_admin, match_tickets_write_admin, token_wallets_select_own_or_admin, token_transactions_select_own_or_admin (+5 more)
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- ArenaX Migration 0005: Extended Match Modes, Entry Fee QR, Match Tickets,
-- Game Token Wallet, Withdrawal Requests, 1-Month UPI Ledger & Reminder Support

-- 1. Extend tournaments with custom modes, entry fee, QR, icon, winning tokens & highlights
ALTER TABLE public.tournaments DROP CONSTRAINT IF EXISTS tournaments_mode_check;
ALTER TABLE public.tournaments
  ADD CONSTRAINT tournaments_mode_check CHECK (mode IN ('solo', 'duo', 'squad', 'custom'));

ALTER TABLE public.tournaments DROP CONSTRAINT IF EXISTS tournaments_game_mode_check;
ALTER TABLE public.tournaments
  ADD CONSTRAINT tournaments_game_mode_check
  CHECK (game_mode IN ('battle_royale', 'clash_squad', 'custom', 'cs_rank', 'br_rank'));

ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS custom_team_size INTEGER NOT NULL DEFAULT 4 CHECK (custom_team_size BETWEEN 1 AND 12),
  ADD COLUMN IF NOT EXISTS entry_fee INTEGER NOT NULL DEFAULT 0 CHECK (entry_fee >= 0),
  ADD COLUMN IF NOT EXISTS winning_prize_tokens INTEGER NOT NULL DEFAULT 0 CHECK (winning_prize_tokens >= 0),
  ADD COLUMN IF NOT EXISTS payment_qr_url TEXT,
  ADD COLUMN IF NOT EXISTS icon_url TEXT,
  ADD COLUMN IF NOT EXISTS highlights_en TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS highlights_hi TEXT NOT NULL DEFAULT '';

-- 2. Extend matches for full Admin Create Match metadata
ALTER TABLE public.matches
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS mode TEXT CHECK (mode IS NULL OR mode IN ('solo', 'duo', 'squad', 'custom')),
  ADD COLUMN IF NOT EXISTS game_mode TEXT CHECK (game_mode IS NULL OR game_mode IN ('battle_royale', 'clash_squad', 'custom', 'cs_rank', 'br_rank')),
  ADD COLUMN IF NOT EXISTS custom_team_size INTEGER CHECK (custom_team_size IS NULL OR custom_team_size BETWEEN 1 AND 12),
  ADD COLUMN IF NOT EXISTS entry_fee INTEGER NOT NULL DEFAULT 0 CHECK (entry_fee >= 0),
  ADD COLUMN IF NOT EXISTS winning_prize_tokens INTEGER NOT NULL DEFAULT 0 CHECK (winning_prize_tokens >= 0),
  ADD COLUMN IF NOT EXISTS payment_qr_url TEXT,
  ADD COLUMN IF NOT EXISTS poster_url TEXT,
  ADD COLUMN IF NOT EXISTS icon_url TEXT,
  ADD COLUMN IF NOT EXISTS rules_en TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS rules_hi TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS highlights_en TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS highlights_hi TEXT NOT NULL DEFAULT '';

-- 3. Extend registrations with payment verification tracking
ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'not_required'
    CHECK (payment_status IN ('not_required', 'pending_verification', 'verified', 'rejected')),
  ADD COLUMN IF NOT EXISTS payment_amount INTEGER NOT NULL DEFAULT 0 CHECK (payment_amount >= 0),
  ADD COLUMN IF NOT EXISTS payment_reference TEXT,
  ADD COLUMN IF NOT EXISTS payment_proof_path TEXT,
  ADD COLUMN IF NOT EXISTS payment_verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS payment_verified_at TIMESTAMPTZ;

-- 4. Match Tickets (issued upon approval so room credentials are delivered inside Ticket section)
CREATE TABLE IF NOT EXISTS public.match_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_code TEXT UNIQUE NOT NULL,
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  match_id UUID REFERENCES public.matches(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  registration_id UUID NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'checked_in', 'used', 'cancelled')),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_match_tickets_unique_assignment
  ON public.match_tickets (registration_id, COALESCE(match_id, '00000000-0000-0000-0000-000000000000'::uuid), user_id);

CREATE INDEX IF NOT EXISTS idx_match_tickets_user_id ON public.match_tickets (user_id, issued_at DESC);

ALTER TABLE public.match_tickets ENABLE ROW LEVEL SECURITY;

CREATE POLICY match_tickets_select_own_or_admin ON public.match_tickets
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

CREATE POLICY match_tickets_write_admin ON public.match_tickets
  FOR ALL TO authenticated
  USING (public.has_role('super_admin') OR public.has_role('tournament_manager'))
  WITH CHECK (public.has_role('super_admin') OR public.has_role('tournament_manager'));

-- 5. Game Token Wallets, UPI-style Transaction History & Withdrawal Requests
CREATE TABLE IF NOT EXISTS public.token_wallets (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  total_earned INTEGER NOT NULL DEFAULT 0 CHECK (total_earned >= 0),
  total_withdrawn INTEGER NOT NULL DEFAULT 0 CHECK (total_withdrawn >= 0),
  total_paid_inr INTEGER NOT NULL DEFAULT 0 CHECK (total_paid_inr >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_token_wallets_updated_at
  BEFORE UPDATE ON public.token_wallets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.token_wallets ENABLE ROW LEVEL SECURITY;

CREATE POLICY token_wallets_select_own_or_admin ON public.token_wallets
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

CREATE TABLE IF NOT EXISTS public.token_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  tx_type TEXT NOT NULL CHECK (
    tx_type IN (
      'entry_fee_paid',
      'win_reward_credited',
      'withdrawal_requested',
      'withdrawal_completed',
      'withdrawal_refunded',
      'admin_adjustment'
    )
  ),
  direction TEXT NOT NULL CHECK (direction IN ('credit', 'debit', 'info')),
  amount INTEGER NOT NULL CHECK (amount >= 0),
  balance_after INTEGER NOT NULL DEFAULT 0,
  reference_code TEXT,
  upi_id TEXT,
  match_id UUID REFERENCES public.matches(id) ON DELETE SET NULL,
  tournament_id UUID REFERENCES public.tournaments(id) ON DELETE SET NULL,
  note TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_token_transactions_user_date
  ON public.token_transactions (user_id, created_at DESC);

ALTER TABLE public.token_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY token_transactions_select_own_or_admin ON public.token_transactions
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

CREATE TABLE IF NOT EXISTS public.withdrawal_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK (amount > 0),
  upi_id TEXT NOT NULL CHECK (char_length(trim(upi_id)) >= 5),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paid', 'rejected')),
  payout_reference TEXT,
  admin_note TEXT,
  processed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_withdrawal_requests_user ON public.withdrawal_requests (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_withdrawal_requests_status ON public.withdrawal_requests (status, created_at DESC);

ALTER TABLE public.withdrawal_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY withdrawal_requests_select_own_or_admin ON public.withdrawal_requests
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

-- 6. Update register_team_for_tournament RPC to support custom_team_size & optional payment reference
CREATE OR REPLACE FUNCTION public.register_team_for_tournament(
  p_tournament_id UUID,
  p_team_id UUID,
  p_payment_reference TEXT DEFAULT NULL,
  p_payment_proof_path TEXT DEFAULT NULL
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
  v_required_size INTEGER;
  v_member_count INTEGER;
  v_invalid_members INTEGER;
  v_reserved_slots INTEGER;
  v_existing public.registrations%ROWTYPE;
  v_registration public.registrations%ROWTYPE;
  v_pay_status TEXT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED: Login required';
  END IF;

  IF NOT public.is_account_active(v_user_id) THEN
    RAISE EXCEPTION 'ACCOUNT_RESTRICTED: Your account is suspended or banned';
  END IF;

  SELECT * INTO v_tournament
  FROM public.tournaments
  WHERE id = p_tournament_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TOURNAMENT_NOT_FOUND: Tournament does not exist';
  END IF;

  IF v_tournament.status <> 'registration_open' THEN
    RAISE EXCEPTION 'REGISTRATION_CLOSED: Tournament registration is not open';
  END IF;

  IF now() < v_tournament.registration_start OR now() > v_tournament.registration_end THEN
    RAISE EXCEPTION 'REGISTRATION_DEADLINE_PASSED: Outside registration window';
  END IF;

  SELECT * INTO v_team
  FROM public.teams
  WHERE id = p_team_id AND tournament_id = p_tournament_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TEAM_NOT_FOUND: Team does not belong to this tournament';
  END IF;

  IF v_team.captain_id <> v_user_id THEN
    RAISE EXCEPTION 'NOT_CAPTAIN: Only the team captain may submit tournament registration';
  END IF;

  v_required_size := CASE v_tournament.mode
    WHEN 'solo' THEN 1
    WHEN 'duo' THEN 2
    WHEN 'squad' THEN 4
    WHEN 'custom' THEN COALESCE(v_tournament.custom_team_size, 4)
  END;

  SELECT COUNT(*) INTO v_member_count
  FROM public.team_members tm
  WHERE tm.team_id = p_team_id AND tm.tournament_id = p_tournament_id;

  IF v_member_count <> v_required_size THEN
    RAISE EXCEPTION 'INVALID_TEAM_SIZE: Mode % requires exactly % player(s), found %',
      v_tournament.mode, v_required_size, v_member_count;
  END IF;

  SELECT COUNT(*) INTO v_invalid_members
  FROM public.team_members tm
  JOIN public.profiles p ON p.id = tm.user_id
  WHERE tm.team_id = p_team_id
    AND (
      p.account_status <> 'active'
      OR tm.freefire_uid_snapshot IS NULL
      OR tm.freefire_uid_snapshot !~ '^[0-9]{6,15}$'
      OR char_length(trim(tm.game_nickname_snapshot)) = 0
    );

  IF v_invalid_members > 0 THEN
    RAISE EXCEPTION 'INELIGIBLE_MEMBERS: All roster members must be active with a valid Free Fire UID and nickname';
  END IF;

  IF v_tournament.entry_fee > 0 AND char_length(trim(COALESCE(p_payment_reference, ''))) < 4 THEN
    RAISE EXCEPTION 'PAYMENT_REFERENCE_REQUIRED: Entry fee of % requires a valid UPI/Transaction reference ID', v_tournament.entry_fee;
  END IF;

  SELECT * INTO v_existing
  FROM public.registrations r
  WHERE r.tournament_id = p_tournament_id AND r.team_id = p_team_id;

  IF FOUND AND v_existing.status IN ('pending', 'approved') THEN
    RAISE EXCEPTION 'DUPLICATE_REGISTRATION: Team is already registered for this tournament';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.team_members tm_curr
    JOIN public.team_members tm_other
      ON tm_other.tournament_id = tm_curr.tournament_id
     AND tm_other.user_id = tm_curr.user_id
     AND tm_other.team_id <> tm_curr.team_id
    JOIN public.registrations r_other
      ON r_other.team_id = tm_other.team_id
     AND r_other.tournament_id = tm_other.tournament_id
     AND r_other.status IN ('pending', 'approved')
    WHERE tm_curr.team_id = p_team_id
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_PLAYER_PARTICIPATION: A player in your lineup is already registered with another team';
  END IF;

  SELECT COUNT(*) INTO v_reserved_slots
  FROM public.registrations r
  WHERE r.tournament_id = p_tournament_id
    AND r.status IN ('pending', 'approved');

  IF v_reserved_slots >= v_tournament.maximum_slots THEN
    RAISE EXCEPTION 'TOURNAMENT_FULL: All % tournament slots are filled', v_tournament.maximum_slots;
  END IF;

  v_pay_status := CASE WHEN v_tournament.entry_fee > 0 THEN 'pending_verification' ELSE 'not_required' END;

  IF FOUND THEN
    UPDATE public.registrations
    SET status = 'pending',
        submitted_at = now(),
        approved_at = NULL,
        approved_by = NULL,
        rejection_reason = NULL,
        payment_status = v_pay_status,
        payment_amount = v_tournament.entry_fee,
        payment_reference = NULLIF(trim(COALESCE(p_payment_reference, '')), ''),
        payment_proof_path = NULLIF(trim(COALESCE(p_payment_proof_path, '')), '')
    WHERE id = v_existing.id
    RETURNING * INTO v_registration;
  ELSE
    INSERT INTO public.registrations (
      tournament_id, team_id, status, payment_status, payment_amount, payment_reference, payment_proof_path
    )
    VALUES (
      p_tournament_id, p_team_id, 'pending', v_pay_status, v_tournament.entry_fee,
      NULLIF(trim(COALESCE(p_payment_reference, '')), ''),
      NULLIF(trim(COALESCE(p_payment_proof_path, '')), '')
    )
    RETURNING * INTO v_registration;
  END IF;

  INSERT INTO public.notifications (
    user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
  )
  VALUES (
    v_user_id,
    'registration_received',
    'Registration Submitted',
    'पंजीकरण प्राप्त हुआ',
    format('Your team "%s" has been submitted for %s.', v_team.team_name, v_tournament.title_en),
    format('आपकी टीम "%s" का पंजीकरण %s के लिए प्राप्त हो गया है।', v_team.team_name, v_tournament.title_hi),
    v_registration.id,
    format('reg_received_%s_%s', v_registration.id, extract(epoch FROM v_registration.submitted_at)::bigint)
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN v_registration;
END;
$$;

-- 7. Issue Match Tickets + Record Entry Fee Ledger upon Approval
CREATE OR REPLACE FUNCTION public.issue_tickets_for_registration(p_registration_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID;
  v_reg public.registrations%ROWTYPE;
  v_member RECORD;
  v_match RECORD;
  v_wallet public.token_wallets%ROWTYPE;
  v_count INTEGER := 0;
  v_has_matches BOOLEAN := false;
  v_code TEXT;
BEGIN
  v_admin_id := auth.uid();
  IF NOT (public.has_role('super_admin', v_admin_id) OR public.has_role('tournament_manager', v_admin_id)) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only authorized tournament admins can issue match tickets';
  END IF;

  SELECT * INTO v_reg FROM public.registrations WHERE id = p_registration_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'REGISTRATION_NOT_FOUND';
  END IF;

  -- Record entry fee paid into captain's ledger once
  IF v_reg.payment_amount > 0 AND v_reg.payment_status <> 'verified' THEN
    UPDATE public.registrations
    SET payment_status = 'verified',
        payment_verified_by = v_admin_id,
        payment_verified_at = now()
    WHERE id = p_registration_id;

    INSERT INTO public.token_wallets (user_id, total_paid_inr)
    SELECT t.captain_id, v_reg.payment_amount
    FROM public.teams t WHERE t.id = v_reg.team_id
    ON CONFLICT (user_id) DO UPDATE
    SET total_paid_inr = public.token_wallets.total_paid_inr + v_reg.payment_amount,
        updated_at = now();

    SELECT w.* INTO v_wallet
    FROM public.token_wallets w
    JOIN public.teams t ON t.captain_id = w.user_id
    WHERE t.id = v_reg.team_id;

    INSERT INTO public.token_transactions (
      user_id, tx_type, direction, amount, balance_after, reference_code, tournament_id, note, created_by
    )
    SELECT
      t.captain_id,
      'entry_fee_paid',
      'info',
      v_reg.payment_amount,
      COALESCE(v_wallet.balance, 0),
      v_reg.payment_reference,
      v_reg.tournament_id,
      format('Entry fee verified for team %s', t.team_name),
      v_admin_id
    FROM public.teams t WHERE t.id = v_reg.team_id;
  END IF;

  -- Check if matches exist & assigned
  FOR v_match IN
    SELECT mt.match_id
    FROM public.match_teams mt
    WHERE mt.team_id = v_reg.team_id
  LOOP
    v_has_matches := true;
    FOR v_member IN
      SELECT tm.user_id FROM public.team_members tm WHERE tm.team_id = v_reg.team_id
    LOOP
      v_code := 'AX-' || upper(substring(replace(gen_random_uuid()::text, '-', '') FROM 1 FOR 8));
      INSERT INTO public.match_tickets (ticket_code, tournament_id, match_id, team_id, registration_id, user_id)
      VALUES (v_code, v_reg.tournament_id, v_match.match_id, v_reg.team_id, v_reg.id, v_member.user_id)
      ON CONFLICT DO NOTHING;
      v_count := v_count + 1;
    END LOOP;
  END LOOP;

  -- Also issue tournament-level ticket if no match assigned yet
  IF NOT v_has_matches THEN
    FOR v_member IN
      SELECT tm.user_id FROM public.team_members tm WHERE tm.team_id = v_reg.team_id
    LOOP
      v_code := 'AX-' || upper(substring(replace(gen_random_uuid()::text, '-', '') FROM 1 FOR 8));
      INSERT INTO public.match_tickets (ticket_code, tournament_id, match_id, team_id, registration_id, user_id)
      VALUES (v_code, v_reg.tournament_id, NULL, v_reg.team_id, v_reg.id, v_member.user_id)
      ON CONFLICT DO NOTHING;
      v_count := v_count + 1;
    END LOOP;
  END IF;

  RETURN v_count;
END;
$$;

-- 8. Admin Win Approval -> Credit Game Tokens to Player Wallet
CREATE OR REPLACE FUNCTION public.approve_win_reward_tokens(
  p_user_id UUID,
  p_tournament_id UUID,
  p_match_id UUID,
  p_tokens INTEGER,
  p_note TEXT DEFAULT 'Tournament win reward approved'
)
RETURNS public.token_wallets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID;
  v_wallet public.token_wallets%ROWTYPE;
BEGIN
  v_admin_id := auth.uid();
  IF NOT (public.has_role('super_admin', v_admin_id) OR public.has_role('tournament_manager', v_admin_id)) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only authorized admins can credit win reward tokens';
  END IF;

  IF p_tokens <= 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT: Token reward must be greater than zero';
  END IF;

  INSERT INTO public.token_wallets (user_id, balance, total_earned)
  VALUES (p_user_id, p_tokens, p_tokens)
  ON CONFLICT (user_id) DO UPDATE
  SET balance = public.token_wallets.balance + p_tokens,
      total_earned = public.token_wallets.total_earned + p_tokens,
      updated_at = now()
  RETURNING * INTO v_wallet;

  INSERT INTO public.token_transactions (
    user_id, tx_type, direction, amount, balance_after, match_id, tournament_id, note, created_by
  )
  VALUES (
    p_user_id, 'win_reward_credited', 'credit', p_tokens, v_wallet.balance, p_match_id, p_tournament_id, p_note, v_admin_id
  );

  INSERT INTO public.notifications (
    user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
  )
  VALUES (
    p_user_id,
    'result_published',
    format('+%s Game Tokens Credited!', p_tokens),
    format('+%s गेम टोकन प्राप्त हुए!', p_tokens),
    format('Win reward of %s Game Tokens has been approved and added to your wallet.', p_tokens),
    format('आपके वॉलेट में %s गेम टोकन का विजेता पुरस्कार जोड़ा गया है।', p_tokens),
    COALESCE(p_match_id, p_tournament_id),
    format('win_tokens_%s_%s_%s', p_user_id, COALESCE(p_match_id, p_tournament_id), extract(epoch FROM now())::bigint)
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  INSERT INTO public.admin_activity_logs (admin_id, action, target_type, target_id, reason, new_data)
  VALUES (
    v_admin_id,
    'credit_win_tokens',
    'token_wallet',
    p_user_id::text,
    p_note,
    jsonb_build_object('tokens', p_tokens, 'balance_after', v_wallet.balance)
  );

  RETURN v_wallet;
END;
$$;

-- 9. Player Withdrawal Request -> Atomically reserves tokens so user cannot overspend
CREATE OR REPLACE FUNCTION public.request_token_withdrawal(
  p_amount INTEGER,
  p_upi_id TEXT
)
RETURNS public.withdrawal_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_wallet public.token_wallets%ROWTYPE;
  v_req public.withdrawal_requests%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED';
  END IF;

  IF NOT public.is_account_active(v_user_id) THEN
    RAISE EXCEPTION 'ACCOUNT_RESTRICTED';
  END IF;

  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT';
  END IF;

  SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = v_user_id FOR UPDATE;
  IF NOT FOUND OR v_wallet.balance < p_amount THEN
    RAISE EXCEPTION 'INSUFFICIENT_TOKENS: Not enough Game Tokens in wallet';
  END IF;

  UPDATE public.token_wallets
  SET balance = balance - p_amount,
      updated_at = now()
  WHERE user_id = v_user_id
  RETURNING * INTO v_wallet;

  INSERT INTO public.withdrawal_requests (user_id, amount, upi_id, status)
  VALUES (v_user_id, p_amount, trim(p_upi_id), 'pending')
  RETURNING * INTO v_req;

  INSERT INTO public.token_transactions (
    user_id, tx_type, direction, amount, balance_after, upi_id, note
  )
  VALUES (
    v_user_id, 'withdrawal_requested', 'debit', p_amount, v_wallet.balance, trim(p_upi_id),
    format('Withdrawal request submitted to %s', trim(p_upi_id))
  );

  RETURN v_req;
END;
$$;

-- 10. Admin Process Withdrawal -> Marks paid (updates total_withdrawn + alerts user) or refunds on rejection
CREATE OR REPLACE FUNCTION public.process_withdrawal_request(
  p_request_id UUID,
  p_status TEXT,
  p_payout_reference TEXT DEFAULT NULL,
  p_admin_note TEXT DEFAULT ''
)
RETURNS public.withdrawal_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID;
  v_req public.withdrawal_requests%ROWTYPE;
  v_wallet public.token_wallets%ROWTYPE;
BEGIN
  v_admin_id := auth.uid();
  IF NOT (public.has_role('super_admin', v_admin_id) OR public.has_role('tournament_manager', v_admin_id)) THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  SELECT * INTO v_req FROM public.withdrawal_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'REQUEST_NOT_FOUND';
  END IF;

  IF v_req.status IN ('paid', 'rejected') THEN
    RAISE EXCEPTION 'ALREADY_PROCESSED';
  END IF;

  UPDATE public.withdrawal_requests
  SET status = p_status,
      payout_reference = NULLIF(trim(COALESCE(p_payout_reference, '')), ''),
      admin_note = NULLIF(trim(COALESCE(p_admin_note, '')), ''),
      processed_by = v_admin_id,
      processed_at = now()
  WHERE id = p_request_id
  RETURNING * INTO v_req;

  IF p_status = 'paid' THEN
    UPDATE public.token_wallets
    SET total_withdrawn = total_withdrawn + v_req.amount,
        updated_at = now()
    WHERE user_id = v_req.user_id
    RETURNING * INTO v_wallet;

    INSERT INTO public.token_transactions (
      user_id, tx_type, direction, amount, balance_after, reference_code, upi_id, note, created_by
    )
    VALUES (
      v_req.user_id, 'withdrawal_completed', 'debit', v_req.amount, COALESCE(v_wallet.balance, 0),
      v_req.payout_reference, v_req.upi_id,
      COALESCE(NULLIF(p_admin_note, ''), format('Payout completed via %s', v_req.upi_id)),
      v_admin_id
    );

    INSERT INTO public.notifications (
      user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
    )
    VALUES (
      v_req.user_id,
      'announcement',
      format('Withdrawal Paid: %s Tokens', v_req.amount),
      format('निकासी भुगतान पूर्ण: %s टोकन', v_req.amount),
      format('Your withdrawal of %s Game Tokens to %s has been paid. Ref: %s', v_req.amount, v_req.upi_id, COALESCE(v_req.payout_reference, 'N/A')),
      format('%s पर %s गेम टोकन की निकासी का भुगतान हो गया है। Ref: %s', v_req.upi_id, v_req.amount, COALESCE(v_req.payout_reference, 'N/A')),
      v_req.id,
      format('wd_paid_%s', v_req.id)
    )
    ON CONFLICT (dedupe_key) DO NOTHING;

  ELSIF p_status = 'rejected' THEN
    UPDATE public.token_wallets
    SET balance = balance + v_req.amount,
        updated_at = now()
    WHERE user_id = v_req.user_id
    RETURNING * INTO v_wallet;

    INSERT INTO public.token_transactions (
      user_id, tx_type, direction, amount, balance_after, upi_id, note, created_by
    )
    VALUES (
      v_req.user_id, 'withdrawal_refunded', 'credit', v_req.amount, COALESCE(v_wallet.balance, 0),
      v_req.upi_id, COALESCE(NULLIF(p_admin_note, ''), 'Withdrawal rejected — tokens refunded'), v_admin_id
    );
  END IF;

  INSERT INTO public.admin_activity_logs (admin_id, action, target_type, target_id, reason)
  VALUES (v_admin_id, format('withdrawal_%s', p_status), 'withdrawal_request', p_request_id::text, p_admin_note);

  RETURN v_req;
END;
$$;

-- 11. Storage Buckets for Payment Proofs (private) & Match QR/Icons (public)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('payment-proofs', 'payment-proofs', false, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp']),
  ('match-assets', 'match-assets', true, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY storage_payment_proofs_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'payment-proofs'
    AND (public.is_admin() OR (storage.foldername(name))[1] = auth.uid()::text)
  );

CREATE POLICY storage_payment_proofs_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'payment-proofs'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY storage_match_assets_select ON storage.objects
  FOR SELECT USING (bucket_id = 'match-assets');

CREATE POLICY storage_match_assets_admin_write ON storage.objects
  FOR ALL TO authenticated
  USING (
    bucket_id = 'match-assets'
    AND (public.has_role('super_admin') OR public.has_role('tournament_manager'))
  )
  WITH CHECK (
    bucket_id = 'match-assets'
    AND (public.has_role('super_admin') OR public.has_role('tournament_manager'))
  );
