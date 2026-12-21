-- =============================================================================
-- File: supabase/migrations/0007_referrals_9_tokens_chat_db_security_and_codes.sql
-- Kya Kam Hai (Job): ArenaX Migration 0007: 1. 9 Free A Tokens Welcome Bonus + Two-Token Economy (A Tokens = withdrawable, AR Tokens = 5% referral win reward, play-only)
-- Features Controlled: Free Fire UID lock & profile identity columns, Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds, Invite-link referral deposit reward tracking
-- Tables: Creates public.referrals, public.user_access_codes, public.support_conversations, public.support_messages, public.ffadmin_vault (+1 more)
-- Logic: RPCs/Functions: public.generate_referral_code_str, public.grant_new_user_wallet_bonus, public.claim_welcome_and_referral, public.approve_win_reward_tokens (+4 more)
-- Security/Perf: RLS policies: referrals_select_own_or_admin, user_access_codes_select_own, support_conv_own_or_admin, support_msg_own_or_admin
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- ArenaX Migration 0007:
-- 1. 9 Free A Tokens Welcome Bonus + Two-Token Economy (A Tokens = withdrawable, AR Tokens = 5% referral win reward, play-only)
-- 2. Free Zero-Cost Postgres Verification Code Generator (user_access_codes)
-- 3. Player <-> Admin Live Support Chat (support_conversations, support_messages)
-- 4. Database-Verified /ffadmin Vault Credentials + Persistent Brute-Force Lockouts

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Referral codes on profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS referral_code TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS referred_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.generate_referral_code_str()
RETURNS TEXT
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN 'AX' || upper(substring(replace(gen_random_uuid()::text, '-', '') FROM 1 FOR 6));
END;
$$;

-- Backfill referral codes on existing profiles
UPDATE public.profiles
SET referral_code = public.generate_referral_code_str()
WHERE referral_code IS NULL;

-- 2. Extend token_wallets for A Tokens (balance) + AR Tokens (ar_balance)
ALTER TABLE public.token_wallets
  ADD COLUMN IF NOT EXISTS ar_balance INTEGER NOT NULL DEFAULT 0 CHECK (ar_balance >= 0),
  ADD COLUMN IF NOT EXISTS ar_total_earned INTEGER NOT NULL DEFAULT 0 CHECK (ar_total_earned >= 0),
  ADD COLUMN IF NOT EXISTS welcome_bonus_claimed BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.token_transactions
  ADD COLUMN IF NOT EXISTS token_currency TEXT NOT NULL DEFAULT 'A' CHECK (token_currency IN ('A', 'AR'));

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
      'ar_entry_fee_spent'
    )
  );

-- 3. Referrals tracking table
CREATE TABLE IF NOT EXISTS public.referrals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  referred_user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  referral_code TEXT NOT NULL,
  total_ar_earned INTEGER NOT NULL DEFAULT 0 CHECK (total_ar_earned >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON public.referrals (referrer_id, created_at DESC);

ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;

CREATE POLICY referrals_select_own_or_admin ON public.referrals
  FOR SELECT TO authenticated
  USING (referrer_id = auth.uid() OR referred_user_id = auth.uid() OR public.is_admin());

-- 4. Grant 9 Free A Tokens automatically on new profile creation + link referrer if present
CREATE OR REPLACE FUNCTION public.grant_new_user_wallet_bonus()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ref_code TEXT;
  v_referrer_id UUID;
BEGIN
  IF NEW.referral_code IS NULL THEN
    NEW.referral_code := public.generate_referral_code_str();
  END IF;

  INSERT INTO public.token_wallets (user_id, balance, total_earned, welcome_bonus_claimed)
  VALUES (NEW.id, 9, 9, true)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.token_transactions (
    user_id, tx_type, token_currency, direction, amount, balance_after, note
  )
  VALUES (
    NEW.id, 'welcome_bonus_credited', 'A', 'credit', 9, 9, 'Welcome Gift: 9 Free A Tokens credited to new player!'
  );

  INSERT INTO public.notifications (
    user_id, type, title_en, title_hi, message_en, message_hi, dedupe_key
  )
  VALUES (
    NEW.id,
    'announcement',
    'Welcome Gift: +9 A Tokens Credited!',
    'स्वागत उपहार: +9 A टोकन प्राप्त हुए!',
    'You received 9 Free A Tokens! Join tournaments or invite friends with your referral link to earn 5% AR Tokens on every win.',
    'आपको 9 मुफ्त A टोकन मिले हैं! टूर्नामेंट में शामिल हों या दोस्तों को रेफर करके हर जीत पर 5% AR टोकन कमाएं।',
    format('welcome_9a_%s', NEW.id)
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  -- Link referrer if referred_by was populated
  IF NEW.referred_by IS NOT NULL AND NEW.referred_by <> NEW.id THEN
    SELECT referral_code INTO v_ref_code FROM public.profiles WHERE id = NEW.referred_by;
    IF v_ref_code IS NOT NULL THEN
      INSERT INTO public.referrals (referrer_id, referred_user_id, referral_code)
      VALUES (NEW.referred_by, NEW.id, v_ref_code)
      ON CONFLICT (referred_user_id) DO NOTHING;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_welcome_bonus ON public.profiles;
CREATE TRIGGER trg_profiles_welcome_bonus
  AFTER INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.grant_new_user_wallet_bonus();

-- RPC: Idempotently claim 9 Free A Tokens or link referral code post-OAuth/Google sign-in
CREATE OR REPLACE FUNCTION public.claim_welcome_and_referral(p_referral_code TEXT DEFAULT NULL)
RETURNS public.token_wallets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_wallet public.token_wallets%ROWTYPE;
  v_referrer_id UUID;
  v_clean_code TEXT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED';
  END IF;

  -- Ensure wallet exists with 9 Free A Tokens if not claimed yet
  INSERT INTO public.token_wallets (user_id, balance, total_earned, welcome_bonus_claimed)
  VALUES (v_user_id, 9, 9, true)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = v_user_id FOR UPDATE;
  IF NOT v_wallet.welcome_bonus_claimed THEN
    UPDATE public.token_wallets
    SET balance = balance + 9,
        total_earned = total_earned + 9,
        welcome_bonus_claimed = true,
        updated_at = now()
    WHERE user_id = v_user_id
    RETURNING * INTO v_wallet;

    INSERT INTO public.token_transactions (
      user_id, tx_type, token_currency, direction, amount, balance_after, note
    )
    VALUES (
      v_user_id, 'welcome_bonus_credited', 'A', 'credit', 9, v_wallet.balance, 'Welcome Gift: 9 Free A Tokens credited!'
    );
  END IF;

  -- Ensure profile has referral_code
  UPDATE public.profiles
  SET referral_code = public.generate_referral_code_str()
  WHERE id = v_user_id AND referral_code IS NULL;

  -- Attach referral link once if user was not already referred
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

      INSERT INTO public.referrals (referrer_id, referred_user_id, referral_code)
      VALUES (v_referrer_id, v_user_id, v_clean_code)
      ON CONFLICT (referred_user_id) DO NOTHING;
    END IF;
  END IF;

  RETURN v_wallet;
END;
$$;

-- 5. Update approve_win_reward_tokens to credit 5% AR Token reward to referrer automatically!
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
  v_referrer_id UUID;
  v_ar_bonus INTEGER;
  v_ref_wallet public.token_wallets%ROWTYPE;
BEGIN
  v_admin_id := auth.uid();
  IF NOT (public.has_role('super_admin', v_admin_id) OR public.has_role('tournament_manager', v_admin_id)) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only authorized admins can credit win reward tokens';
  END IF;

  IF p_tokens <= 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT: Token reward must be greater than zero';
  END IF;

  INSERT INTO public.token_wallets (user_id, balance, total_earned, welcome_bonus_claimed)
  VALUES (p_user_id, p_tokens, p_tokens, true)
  ON CONFLICT (user_id) DO UPDATE
  SET balance = public.token_wallets.balance + p_tokens,
      total_earned = public.token_wallets.total_earned + p_tokens,
      updated_at = now()
  RETURNING * INTO v_wallet;

  INSERT INTO public.token_transactions (
    user_id, tx_type, token_currency, direction, amount, balance_after, match_id, tournament_id, note, created_by
  )
  VALUES (
    p_user_id, 'win_reward_credited', 'A', 'credit', p_tokens, v_wallet.balance, p_match_id, p_tournament_id, p_note, v_admin_id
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
    format('win_tokens_%s_%s_%s', p_user_id, COALESCE(p_match_id, p_tournament_id), extract(epoch FROM now())::bigint)
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  -- Credit 5% AR Token Referral Reward to Referrer (Play-Only -> convert via match wins!)
  SELECT referrer_id INTO v_referrer_id FROM public.referrals WHERE referred_user_id = p_user_id LIMIT 1;
  IF v_referrer_id IS NOT NULL AND v_referrer_id <> p_user_id THEN
    v_ar_bonus := GREATEST(1, ROUND(p_tokens * 0.05)::INTEGER);

    INSERT INTO public.token_wallets (user_id, ar_balance, ar_total_earned)
    VALUES (v_referrer_id, v_ar_bonus, v_ar_bonus)
    ON CONFLICT (user_id) DO UPDATE
    SET ar_balance = public.token_wallets.ar_balance + v_ar_bonus,
        ar_total_earned = public.token_wallets.ar_total_earned + v_ar_bonus,
        updated_at = now()
    RETURNING * INTO v_ref_wallet;

    UPDATE public.referrals
    SET total_ar_earned = total_ar_earned + v_ar_bonus
    WHERE referred_user_id = p_user_id;

    INSERT INTO public.token_transactions (
      user_id, tx_type, token_currency, direction, amount, balance_after, match_id, tournament_id, note, created_by
    )
    VALUES (
      v_referrer_id,
      'referral_ar_credited',
      'AR',
      'credit',
      v_ar_bonus,
      v_ref_wallet.ar_balance,
      p_match_id,
      p_tournament_id,
      format('5%% Referral Reward (+%s AR Tokens) from referred player match win!', v_ar_bonus),
      v_admin_id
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
      format('ref_ar_%s_%s_%s', v_referrer_id, p_user_id, extract(epoch FROM now())::bigint)
    )
    ON CONFLICT (dedupe_key) DO NOTHING;
  END IF;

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

-- 6. Support Paying Tournament Entry with AR Tokens (or A Tokens) right inside submit_quick_tournament_entry
CREATE OR REPLACE FUNCTION public.submit_quick_tournament_entry(
  p_tournament_id UUID,
  p_ff_ign TEXT,
  p_ff_uid TEXT,
  p_payment_reference TEXT DEFAULT NULL,
  p_payment_proof_path TEXT DEFAULT NULL,
  p_team_name TEXT DEFAULT NULL,
  p_token_currency TEXT DEFAULT NULL -- 'AR' | 'A' | NULL (UPI QR)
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
    IF char_length(trim(COALESCE(p_payment_reference, ''))) < 4 THEN
      RAISE EXCEPTION 'PAYMENT_REFERENCE_REQUIRED: Enter UPI Transaction / UTR ID or pay using AR/A Tokens';
    END IF;
    v_pay_status := 'pending_verification';
    v_pay_ref := trim(p_payment_reference);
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
    CASE WHEN v_paid_by_tokens THEN 'Token Entry Confirmed — UID Review Queued' ELSE 'Payment & ID Under Review' END,
    'प्रवेश और आईडी समीक्षा के अधीन है',
    format('Your entry for %s (FF ID: %s • UID: %s) is under review. We will confirm within 10 minutes.', v_tournament.title_en, v_clean_ign, v_clean_uid),
    format('%s (FF ID: %s • UID: %s) के लिए आपका प्रवेश समीक्षाधीन है। हम 10 मिनट के भीतर पुष्टि करेंगे।', v_tournament.title_hi, v_clean_ign, v_clean_uid),
    v_registration.id,
    format('quick_entry_%s_%s', v_registration.id, extract(epoch FROM now())::bigint)
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN v_registration;
END;
$$;

-- 7. Free Zero-Cost PostgreSQL Verification Code Generator
CREATE TABLE IF NOT EXISTS public.user_access_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL DEFAULT 'account_verify',
  code_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.user_access_codes ENABLE ROW LEVEL SECURITY;

CREATE POLICY user_access_codes_select_own ON public.user_access_codes
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

CREATE OR REPLACE FUNCTION public.generate_free_access_code(p_purpose TEXT DEFAULT 'account_verify')
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_raw_int INTEGER;
  v_code TEXT;
  v_expires TIMESTAMPTZ;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED';
  END IF;

  -- Cryptographically uniform 6-digit code in PostgreSQL (zero SMS/external cost)
  v_raw_int := 100000 + (abs(('x' || encode(gen_random_bytes(4), 'hex'))::bit(32)::int) % 900000);
  v_code := v_raw_int::TEXT;
  v_expires := now() + interval '10 minutes';

  DELETE FROM public.user_access_codes
  WHERE user_id = v_user_id AND purpose = p_purpose AND consumed_at IS NULL;

  INSERT INTO public.user_access_codes (user_id, purpose, code_hash, expires_at)
  VALUES (v_user_id, p_purpose, crypt(v_code, gen_salt('bf')), v_expires);

  INSERT INTO public.notifications (
    user_id, type, title_en, title_hi, message_en, message_hi, dedupe_key
  )
  VALUES (
    v_user_id,
    'announcement',
    format('Security Code: %s', v_code),
    format('सुरक्षा कोड: %s', v_code),
    format('Your free ArenaX security verification code is %s (valid 10 minutes).', v_code),
    format('आपका निःशुल्क ArenaX सुरक्षा कोड %s है (10 मिनट के लिए मान्य)।', v_code),
    format('free_code_%s_%s', v_user_id, extract(epoch FROM now())::bigint)
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN jsonb_build_object('code', v_code, 'purpose', p_purpose, 'expires_at', v_expires);
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_free_access_code(p_code TEXT, p_purpose TEXT DEFAULT 'account_verify')
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_row public.user_access_codes%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED';
  END IF;

  SELECT * INTO v_row
  FROM public.user_access_codes
  WHERE user_id = v_user_id
    AND purpose = p_purpose
    AND consumed_at IS NULL
    AND expires_at > now()
  ORDER BY created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_row.code_hash = crypt(trim(p_code), v_row.code_hash) THEN
    UPDATE public.user_access_codes SET consumed_at = now() WHERE id = v_row.id;
    RETURN true;
  END IF;

  RETURN false;
END;
$$;

-- 8. Live Player <-> Admin Support Chat Tables
CREATE TABLE IF NOT EXISTS public.support_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject TEXT NOT NULL DEFAULT 'General Support',
  category TEXT NOT NULL DEFAULT 'general' CHECK (category IN ('general', 'payment', 'withdrawal', 'room_id', 'report')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'replied', 'resolved')),
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.support_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.support_conversations(id) ON DELETE CASCADE,
  sender_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('player', 'admin')),
  body TEXT NOT NULL CHECK (char_length(trim(body)) >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_conv_user ON public.support_conversations (user_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_msg_conv ON public.support_messages (conversation_id, created_at ASC);

ALTER TABLE public.support_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY support_conv_own_or_admin ON public.support_conversations
  FOR ALL TO authenticated
  USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());

CREATE POLICY support_msg_own_or_admin ON public.support_messages
  FOR ALL TO authenticated
  USING (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.support_conversations c
      WHERE c.id = conversation_id AND c.user_id = auth.uid()
    )
  )
  WITH CHECK (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.support_conversations c
      WHERE c.id = conversation_id AND c.user_id = auth.uid()
    )
  );

-- 9. Database-Verified /ffadmin Security Credentials + Persistent Brute-Force Lockout
CREATE TABLE IF NOT EXISTS public.ffadmin_vault (
  username TEXT PRIMARY KEY,
  password_hash TEXT NOT NULL,
  passcode_hash TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ffadmin_login_attempts (
  attempt_key TEXT PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  blocked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.ffadmin_vault ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ffadmin_login_attempts ENABLE ROW LEVEL SECURITY;

-- Strict: neither anon nor authenticated users can select hashes directly; only SECURITY DEFINER RPC touches them
REVOKE ALL ON public.ffadmin_vault FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.ffadmin_login_attempts FROM PUBLIC, anon, authenticated;

INSERT INTO public.ffadmin_vault (username, password_hash, passcode_hash, is_active)
VALUES (
  'Aryan Singh',
  crypt('Singh@@1122', gen_salt('bf')),
  crypt('922915', gen_salt('bf')),
  true
)
ON CONFLICT (username) DO NOTHING;

CREATE OR REPLACE FUNCTION public.verify_ffadmin_db_login(
  p_username TEXT,
  p_password TEXT,
  p_passcode TEXT,
  p_ip_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_vault public.ffadmin_vault%ROWTYPE;
  v_attempt public.ffadmin_login_attempts%ROWTYPE;
  v_user_key TEXT;
  v_failures INTEGER;
  v_blocked BOOLEAN := false;
  v_blocked_until TIMESTAMPTZ;
  v_creds_ok BOOLEAN := false;
BEGIN
  v_user_key := lower(trim(COALESCE(p_username, ''))) || '::' || COALESCE(p_ip_key, 'local');

  -- Check both IP and user+IP locks
  SELECT * INTO v_attempt FROM public.ffadmin_login_attempts WHERE attempt_key = COALESCE(p_ip_key, 'local');
  IF FOUND AND v_attempt.blocked_until IS NOT NULL AND v_attempt.blocked_until > now() THEN
    RETURN jsonb_build_object(
      'ok', false,
      'blocked', true,
      'remaining_attempts', 0,
      'retry_after_seconds', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_attempt.blocked_until - now())))::INTEGER)
    );
  END IF;

  SELECT * INTO v_attempt FROM public.ffadmin_login_attempts WHERE attempt_key = v_user_key;
  IF FOUND AND v_attempt.blocked_until IS NOT NULL AND v_attempt.blocked_until > now() THEN
    RETURN jsonb_build_object(
      'ok', false,
      'blocked', true,
      'remaining_attempts', 0,
      'retry_after_seconds', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_attempt.blocked_until - now())))::INTEGER)
    );
  END IF;

  SELECT * INTO v_vault FROM public.ffadmin_vault WHERE lower(username) = lower(trim(p_username)) AND is_active = true LIMIT 1;
  IF FOUND THEN
    v_creds_ok :=
      (v_vault.password_hash = crypt(p_password, v_vault.password_hash))
      AND (v_vault.passcode_hash = crypt(trim(p_passcode), v_vault.passcode_hash));
  END IF;

  IF v_creds_ok THEN
    DELETE FROM public.ffadmin_login_attempts WHERE attempt_key IN (COALESCE(p_ip_key, 'local'), v_user_key);
    RETURN jsonb_build_object('ok', true, 'blocked', false, 'username', v_vault.username, 'remaining_attempts', 5);
  END IF;

  v_failures := COALESCE(v_attempt.failures, 0) + 1;
  IF v_failures >= 5 THEN
    v_blocked := true;
    v_blocked_until := now() + interval '1 hour';
  ELSE
    v_blocked_until := NULL;
  END IF;

  INSERT INTO public.ffadmin_login_attempts (attempt_key, failures, blocked_until, updated_at)
  VALUES (v_user_key, v_failures, v_blocked_until, now())
  ON CONFLICT (attempt_key) DO UPDATE
  SET failures = CASE
        WHEN public.ffadmin_login_attempts.blocked_until IS NOT NULL AND public.ffadmin_login_attempts.blocked_until <= now() THEN 1
        ELSE public.ffadmin_login_attempts.failures + 1
      END,
      blocked_until = CASE
        WHEN (public.ffadmin_login_attempts.failures + 1) >= 5 THEN now() + interval '1 hour'
        ELSE NULL
      END,
      updated_at = now()
  RETURNING * INTO v_attempt;

  INSERT INTO public.ffadmin_login_attempts (attempt_key, failures, blocked_until, updated_at)
  VALUES (COALESCE(p_ip_key, 'local'), v_failures, v_blocked_until, now())
  ON CONFLICT (attempt_key) DO UPDATE
  SET failures = public.ffadmin_login_attempts.failures + 1,
      blocked_until = CASE
        WHEN (public.ffadmin_login_attempts.failures + 1) >= 5 THEN now() + interval '1 hour'
        ELSE NULL
      END,
      updated_at = now();

  RETURN jsonb_build_object(
    'ok', false,
    'blocked', (v_attempt.failures >= 5),
    'remaining_attempts', GREATEST(0, 5 - v_attempt.failures),
    'retry_after_seconds', CASE WHEN v_attempt.failures >= 5 THEN 3600 ELSE 0 END
  );
END;
$$;
