-- =============================================================================
-- File: supabase/migrations/0009_security_hardening_rls_and_rpcs.sql
-- Kya Kam Hai (Job): Squad War Migration 0009: PostgreSQL Function Search-Path, Least-Privilege RPC Grants, Service-Role (/ffadmin + Webhook) Compatibility, Storage MIME/Size Limits & Owner RLS
-- Features Controlled: Withdrawal rules, multiples of 50 & paid transition checks, Dual-token ledger, 10k admin pool & atomic balance updates, Private room credential storage & scheduled release, Atomic seat booking, switch-seat & cancellation refunds (+1 more)
-- Tables: Core schema helpers/seed
-- Logic: RPCs/Functions: public.upsert_match_room_secret, public.submit_or_correct_match_result, public.issue_tickets_for_registration, public.approve_win_reward_tokens (+1 more)
-- Security/Perf: RLS policies: storage_team_logos_update, storage_team_logos_delete, storage_payment_proofs_update, storage_payment_proofs_delete (+1 more)
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- Squad War Migration 0009: PostgreSQL Function Search-Path, Least-Privilege RPC Grants,
-- Service-Role (/ffadmin + Webhook) Compatibility, Storage MIME/Size Limits & Owner RLS

-- 1. Harden search_path on all SECURITY DEFINER helper & economy functions to prevent
--    search_path hijacking via pg_temp or untrusted schemas.
ALTER FUNCTION public.set_updated_at() SET search_path = public, pg_temp;
ALTER FUNCTION public.is_account_active(UUID) SET search_path = public, pg_temp;
ALTER FUNCTION public.has_role(TEXT, UUID) SET search_path = public, pg_temp;
ALTER FUNCTION public.is_admin(UUID) SET search_path = public, pg_temp;
ALTER FUNCTION public.handle_new_user() SET search_path = public, pg_temp;
ALTER FUNCTION public.enforce_roster_lock() SET search_path = public, pg_temp;
ALTER FUNCTION public.register_team_for_tournament(UUID, UUID, TEXT, INTEGER, TEXT, TEXT, TEXT, BOOLEAN) SET search_path = public, pg_temp;
ALTER FUNCTION public.get_match_room_credentials(UUID) SET search_path = public, internal, pg_temp;
ALTER FUNCTION public.generate_referral_code_str() SET search_path = public, pg_temp;
ALTER FUNCTION public.grant_new_user_wallet_bonus() SET search_path = public, pg_temp;
ALTER FUNCTION public.claim_welcome_and_referral(TEXT) SET search_path = public, pg_temp;
ALTER FUNCTION public.request_token_withdrawal(INTEGER, TEXT, TEXT, TEXT) SET search_path = public, pg_temp;
ALTER FUNCTION public.request_wallet_topup(INTEGER, TEXT, TEXT) SET search_path = public, pg_temp;
ALTER FUNCTION public.process_wallet_topup_request(UUID, TEXT, TEXT, BOOLEAN) SET search_path = public, pg_temp;
ALTER FUNCTION public.submit_quick_tournament_entry(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT) SET search_path = public, pg_temp;
ALTER FUNCTION public.generate_free_access_code(TEXT, INTEGER) SET search_path = public, pg_temp;
ALTER FUNCTION public.verify_free_access_code(TEXT, TEXT) SET search_path = public, pg_temp;
ALTER FUNCTION public.verify_ffadmin_db_login(TEXT, TEXT, TEXT, TEXT) SET search_path = public, extensions, pg_temp;

-- 2. Upgrade Admin / Automation SECURITY DEFINER RPCs so both Supabase Admin JWTs
--    (has_role) AND verified backend /ffadmin or email-reader sessions (service_role)
--    work reliably without relying on client-supplied identity, with locked search_path.

CREATE OR REPLACE FUNCTION public.upsert_match_room_secret(
  p_match_id UUID,
  p_room_id TEXT,
  p_room_password TEXT,
  p_release_at TIMESTAMPTZ
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_user_id UUID;
BEGIN
  v_user_id := auth.uid();
  IF auth.role() <> 'service_role' AND NOT (
    public.has_role('super_admin', v_user_id) OR public.has_role('tournament_manager', v_user_id)
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only Super Admin or Tournament Manager can set room credentials';
  END IF;

  INSERT INTO internal.match_room_secrets (match_id, room_id, room_password, release_at, updated_by)
  VALUES (p_match_id, trim(p_room_id), trim(p_room_password), p_release_at, v_user_id)
  ON CONFLICT (match_id) DO UPDATE
  SET room_id = EXCLUDED.room_id,
      room_password = EXCLUDED.room_password,
      release_at = EXCLUDED.release_at,
      updated_by = v_user_id,
      updated_at = now();

  UPDATE public.matches
  SET room_release_at = p_release_at
  WHERE id = p_match_id;

  INSERT INTO public.admin_activity_logs (admin_id, action, target_type, target_id, reason)
  VALUES (v_user_id, 'upsert_room_credentials', 'match', p_match_id::text, 'Room credentials configured');

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_or_correct_match_result(
  p_match_id UUID,
  p_team_id UUID,
  p_placement INTEGER,
  p_kills INTEGER,
  p_reason TEXT DEFAULT 'Initial verified score entry'
)
RETURNS public.match_results
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_match public.matches%ROWTYPE;
  v_rule public.scoring_rules%ROWTYPE;
  v_placement_pts NUMERIC(8,2);
  v_kill_pts NUMERIC(8,2);
  v_total_pts NUMERIC(8,2);
  v_existing public.match_results%ROWTYPE;
  v_result public.match_results%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF auth.role() <> 'service_role' AND NOT (
    public.has_role('super_admin', v_user_id) OR public.has_role('tournament_manager', v_user_id)
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only authorized tournament admins can submit or correct scores';
  END IF;

  IF p_placement < 1 OR p_kills < 0 THEN
    RAISE EXCEPTION 'INVALID_SCORE: Placement must be >= 1 and kills >= 0';
  END IF;

  SELECT * INTO v_match FROM public.matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'MATCH_NOT_FOUND: Match does not exist';
  END IF;

  SELECT * INTO v_rule FROM public.scoring_rules WHERE tournament_id = v_match.tournament_id;
  IF NOT FOUND THEN
    v_placement_pts := CASE p_placement
      WHEN 1 THEN 12 WHEN 2 THEN 9 WHEN 3 THEN 8 WHEN 4 THEN 7 WHEN 5 THEN 6
      WHEN 6 THEN 5 WHEN 7 THEN 4 WHEN 8 THEN 3 WHEN 9 THEN 2 WHEN 10 THEN 1
      ELSE 0
    END;
    v_kill_pts := p_kills * 1.00;
  ELSE
    v_placement_pts := COALESCE((v_rule.placement_points ->> p_placement::text)::numeric, 0);
    v_kill_pts := p_kills * v_rule.kill_point_value;
  END IF;

  v_total_pts := v_placement_pts + v_kill_pts;

  SELECT * INTO v_existing
  FROM public.match_results
  WHERE match_id = p_match_id AND team_id = p_team_id
  FOR UPDATE;

  IF FOUND THEN
    IF char_length(trim(COALESCE(p_reason, ''))) < 3 THEN
      RAISE EXCEPTION 'REASON_REQUIRED: Score corrections require an audit reason';
    END IF;

    UPDATE public.match_results
    SET placement = p_placement,
        kills = p_kills,
        placement_points = v_placement_pts,
        kill_points = v_kill_pts,
        total_points = v_total_pts,
        verification_status = 'corrected',
        verified_by = v_user_id,
        verified_at = now()
    WHERE id = v_existing.id
    RETURNING * INTO v_result;

    INSERT INTO public.match_result_history (
      match_result_id, match_id, team_id,
      previous_placement, previous_kills, previous_total_points,
      new_placement, new_kills, new_total_points,
      changed_by, reason
    ) VALUES (
      v_result.id, p_match_id, p_team_id,
      v_existing.placement, v_existing.kills, v_existing.total_points,
      p_placement, p_kills, v_total_pts,
      v_user_id, trim(p_reason)
    );
  ELSE
    INSERT INTO public.match_results (
      match_id, team_id, placement, kills,
      placement_points, kill_points, total_points,
      verification_status, verified_by, verified_at
    ) VALUES (
      p_match_id, p_team_id, p_placement, p_kills,
      v_placement_pts, v_kill_pts, v_total_pts,
      'verified', v_user_id, now()
    )
    RETURNING * INTO v_result;

    INSERT INTO public.match_result_history (
      match_result_id, match_id, team_id,
      previous_placement, previous_kills, previous_total_points,
      new_placement, new_kills, new_total_points,
      changed_by, reason
    ) VALUES (
      v_result.id, p_match_id, p_team_id,
      NULL, NULL, NULL,
      p_placement, p_kills, v_total_pts,
      v_user_id, COALESCE(NULLIF(trim(p_reason), ''), 'Initial verified score entry')
    );
  END IF;

  INSERT INTO public.admin_activity_logs (
    admin_id, action, target_type, target_id, reason, previous_data, new_data
  ) VALUES (
    v_user_id,
    CASE WHEN v_existing.id IS NULL THEN 'publish_match_result' ELSE 'correct_match_result' END,
    'match_result',
    v_result.id::text,
    p_reason,
    CASE WHEN v_existing.id IS NULL THEN NULL ELSE to_jsonb(v_existing) END,
    to_jsonb(v_result)
  );

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.issue_tickets_for_registration(p_registration_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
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
  IF auth.role() <> 'service_role' AND NOT (
    public.has_role('super_admin', v_admin_id) OR public.has_role('tournament_manager', v_admin_id)
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only authorized tournament admins can issue match tickets';
  END IF;

  SELECT * INTO v_reg FROM public.registrations WHERE id = p_registration_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'REGISTRATION_NOT_FOUND';
  END IF;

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

  FOR v_match IN
    SELECT mt.match_id
    FROM public.match_teams mt
    WHERE mt.team_id = v_reg.team_id
  LOOP
    v_has_matches := true;
    FOR v_member IN
      SELECT tm.user_id FROM public.team_members tm WHERE tm.team_id = v_reg.team_id
    LOOP
      v_code := 'SW-' || upper(substring(replace(gen_random_uuid()::text, '-', '') FROM 1 FOR 8));
      INSERT INTO public.match_tickets (ticket_code, tournament_id, match_id, team_id, registration_id, user_id)
      VALUES (v_code, v_reg.tournament_id, v_match.match_id, v_reg.team_id, v_reg.id, v_member.user_id)
      ON CONFLICT DO NOTHING;
      v_count := v_count + 1;
    END LOOP;
  END LOOP;

  IF NOT v_has_matches THEN
    FOR v_member IN
      SELECT tm.user_id FROM public.team_members tm WHERE tm.team_id = v_reg.team_id
    LOOP
      v_code := 'SW-' || upper(substring(replace(gen_random_uuid()::text, '-', '') FROM 1 FOR 8));
      INSERT INTO public.match_tickets (ticket_code, tournament_id, match_id, team_id, registration_id, user_id)
      VALUES (v_code, v_reg.tournament_id, NULL, v_reg.team_id, v_reg.id, v_member.user_id)
      ON CONFLICT DO NOTHING;
      v_count := v_count + 1;
    END LOOP;
  END IF;

  RETURN v_count;
END;
$$;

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
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin_id UUID;
  v_wallet public.token_wallets%ROWTYPE;
  v_referrer_id UUID;
  v_ar_bonus INTEGER;
  v_ref_wallet public.token_wallets%ROWTYPE;
BEGIN
  v_admin_id := auth.uid();
  IF auth.role() <> 'service_role' AND NOT (
    public.has_role('super_admin', v_admin_id) OR public.has_role('tournament_manager', v_admin_id)
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only authorized admins can credit win reward tokens';
  END IF;

  IF p_tokens <= 0 OR p_tokens > 1000000 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT: Token reward must be between 1 and 1000000';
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
BEGIN
  v_admin_id := auth.uid();
  IF auth.role() <> 'service_role' AND NOT (
    public.has_role('super_admin', v_admin_id) OR public.has_role('tournament_manager', v_admin_id)
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  IF p_status NOT IN ('pending', 'approved', 'paid', 'rejected') THEN
    RAISE EXCEPTION 'INVALID_STATUS';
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
      format('Admin confirmed and paid %s A Tokens to %s (%s). Ref: %s', v_req.amount, v_req.account_holder_name, v_req.upi_id, COALESCE(v_req.payout_reference, 'Completed')),
      format('%s (%s) पर %s A टोकन की निकासी का भुगतान हो गया है। Ref: %s', v_req.account_holder_name, v_req.upi_id, v_req.amount, COALESCE(v_req.payout_reference, 'Completed')),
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
      format('Your %s A Token withdrawal request was cancelled: %s', v_req.amount, v_req.rejection_reason),
      format('आपका %s A टोकन निकासी अनुरोध रद्द किया गया: %s', v_req.amount, v_req.rejection_reason),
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

-- 3. Principle of Least Privilege: revoke default PUBLIC & anon EXECUTE on SECURITY DEFINER
--    and privileged/mutating RPCs so anonymous callers cannot probe or invoke them directly.
REVOKE ALL ON FUNCTION public.verify_ffadmin_db_login(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_ffadmin_db_login(TEXT, TEXT, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.upsert_match_room_secret(UUID, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_match_room_secret(UUID, TEXT, TEXT, TIMESTAMPTZ) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.submit_or_correct_match_result(UUID, UUID, INTEGER, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_or_correct_match_result(UUID, UUID, INTEGER, INTEGER, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.issue_tickets_for_registration(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.issue_tickets_for_registration(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.approve_win_reward_tokens(UUID, UUID, UUID, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_win_reward_tokens(UUID, UUID, UUID, INTEGER, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.process_withdrawal_request(UUID, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_withdrawal_request(UUID, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.process_wallet_topup_request(UUID, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_wallet_topup_request(UUID, TEXT, TEXT, BOOLEAN) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.register_team_for_tournament(UUID, UUID, TEXT, INTEGER, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_team_for_tournament(UUID, UUID, TEXT, INTEGER, TEXT, TEXT, TEXT, BOOLEAN) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_match_room_credentials(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_match_room_credentials(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.request_token_withdrawal(INTEGER, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_token_withdrawal(INTEGER, TEXT, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.request_wallet_topup(INTEGER, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_wallet_topup(INTEGER, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.submit_quick_tournament_entry(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_quick_tournament_entry(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.claim_welcome_and_referral(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_welcome_and_referral(TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.generate_free_access_code(TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_free_access_code(TEXT, INTEGER) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.verify_free_access_code(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_free_access_code(TEXT, TEXT) TO authenticated, service_role;

-- 4. Lock down Storage bucket file size limits & MIME allowlists at Postgres level
--    (player-accessible buckets disallow image/svg+xml to prevent stored XSS payloads).
UPDATE storage.buckets
SET file_size_limit = 2097152, -- 2 MB
    allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp']
WHERE id IN ('avatars', 'team-logos');

UPDATE storage.buckets
SET file_size_limit = 5242880, -- 5 MB
    allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp']
WHERE id IN ('payment-proofs', 'dispute-evidence');

UPDATE storage.buckets
SET file_size_limit = 8388608, -- 8 MB
    allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif']
WHERE id IN ('tournament-banners', 'homepage-media', 'match-assets');

-- Tighten owner-scoped UPDATE/DELETE policies on storage.objects
DROP POLICY IF EXISTS storage_team_logos_update ON storage.objects;
CREATE POLICY storage_team_logos_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'team-logos' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'team-logos' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS storage_team_logos_delete ON storage.objects;
CREATE POLICY storage_team_logos_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'team-logos' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS storage_payment_proofs_update ON storage.objects;
CREATE POLICY storage_payment_proofs_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'payment-proofs' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'payment-proofs' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS storage_payment_proofs_delete ON storage.objects;
CREATE POLICY storage_payment_proofs_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'payment-proofs' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS storage_dispute_evidence_delete ON storage.objects;
CREATE POLICY storage_dispute_evidence_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'dispute-evidence' AND (storage.foldername(name))[1] = auth.uid()::text);
