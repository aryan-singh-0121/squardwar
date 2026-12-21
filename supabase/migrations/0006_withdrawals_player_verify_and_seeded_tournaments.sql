-- =============================================================================
-- File: supabase/migrations/0006_withdrawals_player_verify_and_seeded_tournaments.sql
-- Kya Kam Hai (Job): ArenaX Migration 0006: Withdrawal Rules (>100, multiples of 100, phone + holder name, 2-step Admin Pay confirmation deducting balance only on final Confirm Pay, rejection reason + image),
-- Features Controlled: Free Fire UID lock & profile identity columns, Withdrawal rules, multiples of 50 & paid transition checks, Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds (+1 more)
-- Tables: Creates public.email_payment_logs
-- Logic: RPCs/Functions: public.request_token_withdrawal, public.process_withdrawal_request, public.submit_quick_tournament_entry
-- Security/Perf: RLS policies: email_payment_logs_admin_only
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- ArenaX Migration 0006: Withdrawal Rules (>100, multiples of 100, phone + holder name,
-- 2-step Admin Pay confirmation deducting balance only on final Confirm Pay, rejection reason + image),
-- Quick Tournament QR Checkout + Free Fire IGN/UID Bot Check, Email Payment Reader Logs, & 8 Seeded Tournaments.

-- 1. Extend withdrawal_requests
ALTER TABLE public.withdrawal_requests
  ADD COLUMN IF NOT EXISTS phone_number TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS account_holder_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS rejection_image_url TEXT,
  ADD COLUMN IF NOT EXISTS payout_proof_url TEXT;

ALTER TABLE public.withdrawal_requests
  DROP CONSTRAINT IF EXISTS withdrawal_requests_amount_multiple_check;
ALTER TABLE public.withdrawal_requests
  ADD CONSTRAINT withdrawal_requests_amount_multiple_check
  CHECK (amount > 100 AND (amount % 100) = 0) NOT VALID;

-- 2. Extend registrations for quick QR checkout, Free Fire anti-bot check, and auto email verification
ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS submitted_ff_ign TEXT,
  ADD COLUMN IF NOT EXISTS submitted_ff_uid TEXT,
  ADD COLUMN IF NOT EXISTS payment_email_verified BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS payment_email_excerpt TEXT,
  ADD COLUMN IF NOT EXISTS bot_check_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (bot_check_status IN ('pending', 'verified_real', 'flagged_bot'));

-- 3. Email Payment Reader Logs table
CREATE TABLE IF NOT EXISTS public.email_payment_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_email TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  parsed_amount INTEGER,
  parsed_utr TEXT,
  raw_excerpt TEXT NOT NULL,
  matched_registration_id UUID REFERENCES public.registrations(id) ON DELETE SET NULL,
  match_status TEXT NOT NULL DEFAULT 'unmatched' CHECK (match_status IN ('matched', 'unmatched', 'duplicate')),
  processed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.email_payment_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY email_payment_logs_admin_only ON public.email_payment_logs
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4. Update request_token_withdrawal RPC:
--    * Enforces amount > 100 AND amount % 100 = 0
--    * Stores phone_number & account_holder_name
--    * Checks (balance - pending_withdrawals) >= p_amount, reserving without deducting until Admin confirms Pay
CREATE OR REPLACE FUNCTION public.request_token_withdrawal(
  p_amount INTEGER,
  p_upi_id TEXT,
  p_phone_number TEXT DEFAULT '',
  p_account_holder_name TEXT DEFAULT ''
)
RETURNS public.withdrawal_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_wallet public.token_wallets%ROWTYPE;
  v_pending_sum INTEGER := 0;
  v_req public.withdrawal_requests%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED';
  END IF;

  IF NOT public.is_account_active(v_user_id) THEN
    RAISE EXCEPTION 'ACCOUNT_RESTRICTED';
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

  SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INSUFFICIENT_TOKENS: Not enough Game Tokens in wallet';
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_pending_sum
  FROM public.withdrawal_requests
  WHERE user_id = v_user_id AND status IN ('pending', 'approved');

  IF (v_wallet.balance - v_pending_sum) < p_amount THEN
    RAISE EXCEPTION 'INSUFFICIENT_AVAILABLE_TOKENS: Available tokens after pending withdrawals: %', GREATEST(0, v_wallet.balance - v_pending_sum);
  END IF;

  INSERT INTO public.withdrawal_requests (
    user_id, amount, upi_id, phone_number, account_holder_name, status
  )
  VALUES (
    v_user_id,
    p_amount,
    trim(p_upi_id),
    trim(p_phone_number),
    trim(p_account_holder_name),
    'pending'
  )
  RETURNING * INTO v_req;

  INSERT INTO public.token_transactions (
    user_id, tx_type, direction, amount, balance_after, upi_id, note
  )
  VALUES (
    v_user_id,
    'withdrawal_requested',
    'info',
    p_amount,
    v_wallet.balance,
    trim(p_upi_id),
    format('Withdrawal request (%s Tokens) submitted by %s (%s)', p_amount, trim(p_account_holder_name), trim(p_phone_number))
  );

  RETURN v_req;
END;
$$;

-- 5. Update process_withdrawal_request RPC:
--    * Only on p_status = 'paid' (after Admin Final Confirmation) does it deduct balance and update total_withdrawn
--    * On p_status = 'rejected', stores rejection_reason & optional rejection_image_url without reducing balance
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

  IF p_status = 'paid' THEN
    SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = v_req.user_id FOR UPDATE;
    IF NOT FOUND OR v_wallet.balance < v_req.amount THEN
      RAISE EXCEPTION 'INSUFFICIENT_BALANCE_ON_CONFIRM: Player balance (%) is less than payout (%)', COALESCE(v_wallet.balance, 0), v_req.amount;
    END IF;

    UPDATE public.token_wallets
    SET balance = balance - v_req.amount,
        total_withdrawn = total_withdrawn + v_req.amount,
        updated_at = now()
    WHERE user_id = v_req.user_id
    RETURNING * INTO v_wallet;

    UPDATE public.withdrawal_requests
    SET status = 'paid',
        payout_reference = NULLIF(trim(COALESCE(p_payout_reference, '')), ''),
        payout_proof_url = NULLIF(trim(COALESCE(p_payout_proof_url, '')), ''),
        admin_note = NULLIF(trim(COALESCE(p_admin_note, '')), ''),
        processed_by = v_admin_id,
        processed_at = now()
    WHERE id = p_request_id
    RETURNING * INTO v_req;

    INSERT INTO public.token_transactions (
      user_id, tx_type, direction, amount, balance_after, reference_code, upi_id, note, created_by
    )
    VALUES (
      v_req.user_id,
      'withdrawal_completed',
      'debit',
      v_req.amount,
      v_wallet.balance,
      v_req.payout_reference,
      v_req.upi_id,
      COALESCE(NULLIF(p_admin_note, ''), format('Confirmed payout to %s (%s)', v_req.account_holder_name, v_req.upi_id)),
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
      format('Admin confirmed and paid %s Game Tokens to %s (%s). Ref: %s', v_req.amount, v_req.account_holder_name, v_req.upi_id, COALESCE(v_req.payout_reference, 'Completed')),
      format('%s (%s) पर %s गेम टोकन की निकासी का भुगतान हो गया है। Ref: %s', v_req.account_holder_name, v_req.upi_id, v_req.amount, COALESCE(v_req.payout_reference, 'Completed')),
      v_req.id,
      format('wd_paid_%s', v_req.id)
    )
    ON CONFLICT (dedupe_key) DO NOTHING;

  ELSIF p_status = 'rejected' THEN
    UPDATE public.withdrawal_requests
    SET status = 'rejected',
        rejection_reason = COALESCE(NULLIF(trim(COALESCE(p_admin_note, '')), ''), 'Cancelled by administrator'),
        rejection_image_url = NULLIF(trim(COALESCE(p_rejection_image_url, '')), ''),
        admin_note = COALESCE(NULLIF(trim(COALESCE(p_admin_note, '')), ''), 'Cancelled by administrator'),
        processed_by = v_admin_id,
        processed_at = now()
    WHERE id = p_request_id
    RETURNING * INTO v_req;

    SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = v_req.user_id;

    INSERT INTO public.token_transactions (
      user_id, tx_type, direction, amount, balance_after, upi_id, note, created_by
    )
    VALUES (
      v_req.user_id,
      'withdrawal_refunded',
      'info',
      v_req.amount,
      COALESCE(v_wallet.balance, 0),
      v_req.upi_id,
      format('Withdrawal cancelled: %s', COALESCE(NULLIF(trim(COALESCE(p_admin_note, '')), ''), 'Cancelled by administrator')),
      v_admin_id
    );

    INSERT INTO public.notifications (
      user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
    )
    VALUES (
      v_req.user_id,
      'announcement',
      'Withdrawal Request Cancelled',
      'निकासी अनुरोध रद्द किया गया',
      format('Your %s Token withdrawal request was cancelled: %s', v_req.amount, v_req.rejection_reason),
      format('आपका %s टोकन निकासी अनुरोध रद्द किया गया: %s', v_req.amount, v_req.rejection_reason),
      v_req.id,
      format('wd_rejected_%s', v_req.id)
    )
    ON CONFLICT (dedupe_key) DO NOTHING;

  ELSE
    UPDATE public.withdrawal_requests
    SET status = p_status,
        admin_note = NULLIF(trim(COALESCE(p_admin_note, '')), ''),
        processed_by = v_admin_id
    WHERE id = p_request_id
    RETURNING * INTO v_req;
  END IF;

  INSERT INTO public.admin_activity_logs (admin_id, action, target_type, target_id, reason)
  VALUES (v_admin_id, format('withdrawal_%s', p_status), 'withdrawal_request', p_request_id::text, p_admin_note);

  RETURN v_req;
END;
$$;

-- 6. Quick QR Tournament Entry RPC (creates solo/captain team if needed + saves Free Fire IGN & UID + payment ref)
CREATE OR REPLACE FUNCTION public.submit_quick_tournament_entry(
  p_tournament_id UUID,
  p_ff_ign TEXT,
  p_ff_uid TEXT,
  p_payment_reference TEXT DEFAULT NULL,
  p_payment_proof_path TEXT DEFAULT NULL,
  p_team_name TEXT DEFAULT NULL
)
RETURNS public.registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_profile public.profiles%ROWTYPE;
  v_tournament public.tournaments%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_registration public.registrations%ROWTYPE;
  v_reserved_slots INTEGER;
  v_clean_ign TEXT;
  v_clean_uid TEXT;
  v_team_label TEXT;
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

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_user_id;
  SELECT * INTO v_tournament FROM public.tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'TOURNAMENT_NOT_FOUND';
  END IF;

  IF v_tournament.status <> 'registration_open' THEN
    RAISE EXCEPTION 'REGISTRATION_CLOSED: Tournament registration is not open';
  END IF;

  IF v_tournament.entry_fee > 0 AND char_length(trim(COALESCE(p_payment_reference, ''))) < 4 THEN
    RAISE EXCEPTION 'PAYMENT_REFERENCE_REQUIRED: Enter UPI Transaction / UTR ID after paying via QR';
  END IF;

  -- Sync profile Free Fire IGN & UID so admin sees up-to-date verification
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

  -- Find existing team where user is captain for this tournament, or create one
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
    'pending',
    CASE WHEN v_tournament.entry_fee > 0 THEN 'pending_verification' ELSE 'not_required' END,
    v_tournament.entry_fee,
    NULLIF(trim(COALESCE(p_payment_reference, '')), ''),
    NULLIF(trim(COALESCE(p_payment_proof_path, '')), ''),
    v_clean_ign,
    v_clean_uid,
    'pending'
  )
  ON CONFLICT (tournament_id, team_id) DO UPDATE
  SET status = 'pending',
      submitted_at = now(),
      rejection_reason = NULL,
      payment_status = CASE WHEN v_tournament.entry_fee > 0 THEN 'pending_verification' ELSE 'not_required' END,
      payment_amount = v_tournament.entry_fee,
      payment_reference = NULLIF(trim(COALESCE(p_payment_reference, '')), ''),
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
    'Payment & ID Under Review',
    'भुगतान और आईडी समीक्षा के अधीन है',
    format('Your entry for %s (FF ID: %s • UID: %s) is under review. We will confirm within 10 minutes.', v_tournament.title_en, v_clean_ign, v_clean_uid),
    format('%s (FF ID: %s • UID: %s) के लिए आपका प्रवेश समीक्षाधीन है। हम 10 मिनट के भीतर पुष्टि करेंगे।', v_tournament.title_hi, v_clean_ign, v_clean_uid),
    v_registration.id,
    format('quick_entry_%s_%s', v_registration.id, extract(epoch FROM now())::bigint)
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN v_registration;
END;
$$;

-- 7. Seed 8 Curated Free Fire Tournaments (idempotent)
INSERT INTO public.tournaments (
  slug, title_en, title_hi, description_en, description_hi,
  mode, game_mode, custom_team_size, entry_fee, winning_prize_tokens,
  payment_qr_url, banner_url, icon_url, highlights_en, highlights_hi,
  map, status, maximum_slots, registration_start, registration_end, start_at,
  timezone, rules_en, rules_hi, reward_description_en, reward_description_hi, is_featured
)
VALUES
(
  'booyah-grand-finals-s1',
  'Booyah! Grand Finals Season 1',
  'बूयाह! ग्रैंड फ़ाइनल्स सीज़न 1',
  'Flagship 48-squad Bermuda championship with verified anti-bot UID screening and 2,500 Game Token prize pool.',
  'सत्यापित एंटी-बॉट यूआईडी स्क्रीनिंग और 2,500 गेम टोकन पुरस्कार के साथ प्रमुख बरमूडा चैंपियनशिप।',
  'squad', 'br_rank', 4, 50, 2500,
  '/images/qr/arenax-upi-qr.svg', '/images/posters/booyah-grand-finals.svg', '/images/characters/char-booyah-queen.svg',
  'Double placement points in Final Zone • Live Kill Feed • 2,500 Token Pool',
  'अंतिम ज़ोन में डबल प्लेसमेंट अंक • 2,500 टोकन पूल',
  'Bermuda', 'registration_open', 12,
  now() - interval '1 day', now() + interval '3 days', now() + interval '4 days',
  'Asia/Kolkata',
  '1. Verified Free Fire UID & IGN mandatory.\n2. Emulators/hacks strictly banned.\n3. Room ID & Password released 15 mins prior inside Ticket Vault.',
  '1. सत्यापित फ्री फायर UID अनिवार्य।\n2. एमुलेटर या हैक प्रतिबंधित।\n3. मैच से 15 मिनट पहले टिकट वॉल्ट में रूम आईडी मिलेगी।',
  '2,500 Game Tokens Split (Booyah #1: 1,500 • #2: 600 • #3: 400)',
  '2,500 गेम टोकन पुरस्कार (#1: 1,500 • #2: 600 • #3: 400)',
  true
),
(
  'lone-wolf-1v1-iron-cage',
  'Lone Wolf Iron Cage 1v1',
  'लोन वुल्फ आयरन केज 1v1',
  'Intense Solo vs Solo close-combat duel. One Desert Eagle or shotgun — claim the Booyah crown.',
  'रोमांचक सोलो बनाम सोलो क्लोज-कॉम्बैट मुकाबला।',
  'solo', 'custom', 1, 30, 1000,
  '/images/qr/arenax-upi-qr.svg', '/images/posters/lone-wolf-1v1.svg', '/images/characters/char-samurai-ghost.svg',
  'First to 5 Rounds • Unlimited Gloo Wall • No Grenade Spam',
  'पहले 5 राउंड जीतें • अनलिमिटेड ग्लू वॉल',
  'Lone Wolf', 'registration_open', 32,
  now() - interval '1 day', now() + interval '2 days', now() + interval '2 days 4 hours',
  'Asia/Kolkata',
  '1. 1v1 Iron Cage rounds.\n2. No roof climbing or bug abuse.\n3. Winner submits final Booyah screenshot.',
  '1. 1v1 आयरन केज राउंड।\n2. रूफ क्लाइंबिंग मना है।',
  '1,000 Game Tokens Winner Takes All',
  'विजेता को 1,000 गेम टोकन',
  true
),
(
  'clash-squad-redzone-4v4',
  'Clash Squad 4v4 Redzone',
  'क्लैश स्क्वाड 4v4 रेडज़ोन',
  'Competitive CS Rank 4v4 knockout room featuring fast-paced tactical rounds on Bermuda Clash.',
  'बरमूडा क्लैश पर तेज़ गति वाले 4v4 सीएस रैंक मुकाबले।',
  'squad', 'cs_rank', 4, 100, 2000,
  '/images/qr/arenax-upi-qr.svg', '/images/posters/clash-squad.svg', '/images/characters/char-striker.svg',
  'Limited Ammo • No Character Skill Glitch • Best of 7',
  'लिमिटेड एमो • बेस्ट ऑफ 7 राउंड',
  'Bermuda Clash', 'registration_open', 16,
  now() - interval '1 day', now() + interval '5 days', now() + interval '5 days 3 hours',
  'Asia/Kolkata',
  '1. Gun attributes OFF for fair skill play.\n2. Respectful sportsmanship required.',
  '1. फेयर प्ले के लिए गन एट्रिब्यूट्स बंद रहेंगे।',
  '2,000 Game Tokens + Redzone MVP Bonus',
  '2,000 गेम टोकन + MVP बोनस',
  true
),
(
  'factory-roof-fist-brawl',
  'Factory Roof Survivor Brawl',
  'फैक्ट्री रूफ सर्वाइवर ब्रॉल',
  'Classic Free Fire Factory Roof mayhem! Drop straight onto Factory roof — Kla & fists allowed.',
  'क्लासिक फ्री फायर फैक्ट्री रूफ मुकाबला!',
  'custom', 'custom', 1, 20, 600,
  '/images/qr/arenax-upi-qr.svg', '/images/posters/factory-roof-fist.svg', '/images/characters/char-samurai-ghost.svg',
  'Fists + Melee Only • Fast Shrink Circle • Survival Frenzy',
  'केवल मुक्के और मिली हथियार • तेज़ ज़ोन',
  'Factory Roof', 'registration_open', 48,
  now() - interval '12 hours', now() + interval '1 day', now() + interval '1 day 2 hours',
  'Asia/Kolkata',
  '1. Land on Factory Roof only.\n2. Firearms prohibited until final 5 survivors.',
  '1. केवल फैक्ट्री की छत पर उतरें।',
  '600 Game Tokens (Top 3 Survivors)',
  'शीर्ष 3 विजेताओं को 600 गेम टोकन',
  false
),
(
  'peak-ridge-sniper-royale',
  'Peak Ridge Sniper Royale',
  'पीक रिज स्नाइपर रॉयल',
  'Duo custom room precision challenge — AWM & M82B snipers only on Peak & Clock Tower.',
  'पीक और क्लॉक टॉवर पर डुओ स्नाइपर चैलेंज।',
  'duo', 'custom', 2, 40, 1200,
  '/images/qr/arenax-upi-qr.svg', '/images/posters/peak-sniper-royale.svg', '/images/characters/char-sniper.svg',
  'AWM Only • Quick Switch Allowed • High Ground Headshots',
  'केवल AWM स्नाइपर • हाई ग्राउंड हेडशॉट्स',
  'Peak Ridge', 'registration_open', 24,
  now() - interval '6 hours', now() + interval '3 days', now() + interval '3 days 5 hours',
  'Asia/Kolkata',
  '1. Double sniper permitted.\n2. Vehicles banned during final two circles.',
  '1. डबल स्नाइपर की अनुमति है।',
  '1,200 Game Tokens + Most Headshots Bonus',
  '1,200 गेम टोकन + सर्वाधिक हेडशॉट बोनस',
  true
),
(
  'purgatory-headshot-masters',
  'Purgatory Headshot Masters',
  'पर्गेटरी हेडशॉट मास्टर्स',
  'Free-entry BR Rank solo showdown across Brasilia and Marbleworks. Prove your aim for Game Tokens.',
  'ब्रासीलिया और मार्बलवर्क्स में फ्री-एंट्री सोलो मुकाबला।',
  'solo', 'br_rank', 1, 0, 500,
  NULL, '/images/posters/purgatory-showdown.svg', '/images/characters/char-sniper.svg',
  'FREE ENTRY • Purgatory BR Rank • Kill Points Bonus',
  'निःशुल्क प्रवेश • पर्गेटरी बीआर रैंक',
  'Purgatory', 'registration_open', 48,
  now() - interval '2 days', now() + interval '2 days', now() + interval '2 days 6 hours',
  'Asia/Kolkata',
  '1. Teaming in Solo queue equals instant ban.\n2. Must maintain active ArenaX UID.',
  '1. सोलो मैच में टीमिंग प्रतिबंधित है।',
  '500 Game Tokens Prize Pool',
  '500 गेम टोकन पुरस्कार पूल',
  false
),
(
  'kalahari-gold-rush-duo',
  'Kalahari Gold Rush',
  'कालाहारी गोल्ड रश डुओ',
  'Desert warfare Duo BR Rank competition across Refinery and Mammoth with high loot drops.',
  'रिफाइनरी और मैमथ में हाई लूट ड्रॉप्स के साथ डुओ मुकाबला।',
  'duo', 'br_rank', 2, 60, 1500,
  '/images/qr/arenax-upi-qr.svg', '/images/posters/kalahari-blitz.svg', '/images/characters/char-rusher.svg',
  '2-Match Aggregate • Refinery Drops • 1,500 Token Pool',
  '2-मैच एग्रीगेट • 1,500 टोकन पूल',
  'Kalahari', 'published', 24,
  now() + interval '1 day', now() + interval '6 days', now() + interval '7 days',
  'Asia/Kolkata',
  '1. Two consecutive matches.\n2. Cumulative kill + placement scoring.',
  '1. लगातार दो मैच खेले जाएंगे।',
  '1,500 Game Tokens Split Among Top 3 Duos',
  'शीर्ष 3 डुओ के बीच 1,500 गेम टोकन',
  false
),
(
  'nexterra-cyber-cup-s1',
  'Nexterra Anti-Gravity Cup',
  'नेक्स्टेरा एंटी-ग्रेविटी कप',
  'Futuristic Nexterra custom squad tournament with Zipway zones, high-tier drops, and 3,000 Game Tokens.',
  'नेक्स्टेरा मैप पर 3,000 गेम टोकन का कस्टम स्क्वाड टूर्नामेंट।',
  'squad', 'br_rank', 4, 80, 3000,
  '/images/qr/arenax-upi-qr.svg', '/images/posters/nexterra-cyber.svg', '/images/characters/char-captain.svg',
  'Zero-G Zones • Zipway Flanks • 3,000 Token Grand Pool',
  'ज़िपवे फ्लैंक्स • 3,000 टोकन पूल',
  'Nexterra', 'registration_open', 12,
  now() - interval '1 day', now() + interval '4 days', now() + interval '4 days 6 hours',
  'Asia/Kolkata',
  '1. Standard 4-player Squad roster.\n2. Anti-cheat verification mandatory for all 4 members.',
  '1. सभी 4 खिलाड़ियों का सत्यापन अनिवार्य है।',
  '3,000 Game Tokens Grand Championship Pool',
  '3,000 गेम टोकन ग्रैंड चैंपियनशिप पूल',
  true
)
ON CONFLICT (slug) DO NOTHING;
