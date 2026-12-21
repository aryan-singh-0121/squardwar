-- =============================================================================
-- File: supabase/migrations/0039_security_and_economy_fixes.sql
-- Kya Kam Hai (Job): Migration 0039: Withdrawal stage-1 enforcement + ledger-consistent refunds, distributed admin session revocation, and fast SQL daily leaderboard RPC
-- Features Controlled: Withdrawal rules, multiples of 50 & paid transition checks, Dual-token ledger, 10k admin pool & atomic balance updates
-- Tables: Creates internal.revoked_admin_sessions
-- Logic: RPCs/Functions: public.process_withdrawal_request, public.reconcile_wallets_with_ledger, public.revoke_admin_session_jti, public.is_admin_session_revoked (+1 more)
-- Security/Perf: Indexes: idx_revoked_admin_sessions_expires_at, idx_match_results_verified_at_created, idx_token_tx_win_reward_created, idx_team_members_team_user
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- Migration 0039: Withdrawal stage-1 enforcement + ledger-consistent refunds,
-- distributed admin session revocation, and fast SQL daily leaderboard RPC

CREATE OR REPLACE FUNCTION public.process_withdrawal_request(
  p_request_id uuid,
  p_status text,
  p_payout_reference text DEFAULT NULL::text,
  p_admin_note text DEFAULT ''::text,
  p_rejection_image_url text DEFAULT NULL::text,
  p_payout_proof_url text DEFAULT NULL::text
)
RETURNS withdrawal_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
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
    -- Strict two-step enforcement: pending withdrawals cannot skip Stage 1 approval
    IF v_req.status <> 'approved' THEN
      RAISE EXCEPTION 'APPROVAL_REQUIRED: Approve Stage 1 before finalizing withdrawal as paid (current status: %)', v_req.status;
    END IF;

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

    UPDATE public.token_transactions
    SET status = 'completed'
    WHERE idempotency_key = 'wd_res_' || v_req.id::text
      AND status = 'pending';

    INSERT INTO public.token_transactions (
      user_id, tx_type, token_currency, direction, amount, before_balance, balance_after,
      reference_code, upi_id, note, created_by, withdrawal_request_id, idempotency_key, status
    )
    VALUES (
      v_req.user_id, 'withdrawal_completed', 'A', 'info', v_req.amount, v_bal_before, v_wallet.balance,
      v_req.payout_reference, v_req.upi_id,
      COALESCE(NULLIF(trim(COALESCE(p_admin_note, '')), ''), format('Confirmed payout to %s (%s)', v_req.account_holder_name, v_req.upi_id)),
      v_admin_id, v_req.id, 'wd_paid_' || v_req.id::text, 'completed'
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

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
    v_reason := COALESCE(NULLIF(trim(COALESCE(p_admin_note, '')), ''), 'Cancelled by administrator');

    IF v_wallet.reserved_balance < v_req.amount THEN
      RAISE EXCEPTION 'RESERVED_BALANCE_MISMATCH: Reserved balance (%) is less than rejection restore (%)', v_wallet.reserved_balance, v_req.amount;
    END IF;

    UPDATE public.token_wallets
    SET reserved_balance = reserved_balance - v_req.amount,
        balance = balance + v_req.amount,
        updated_at = now()
    WHERE user_id = v_req.user_id AND reserved_balance >= v_req.amount
    RETURNING * INTO v_wallet;

    UPDATE public.withdrawal_requests
    SET status = 'rejected',
        rejection_reason = v_reason,
        rejection_image_url = NULLIF(trim(COALESCE(p_rejection_image_url, '')), ''),
        admin_note = v_reason,
        processed_by = v_admin_id,
        processed_at = now()
    WHERE id = p_request_id
    RETURNING * INTO v_req;

    UPDATE public.token_transactions
    SET status = 'completed'
    WHERE idempotency_key = 'wd_res_' || v_req.id::text
      AND status = 'pending';

    INSERT INTO public.token_transactions (
      user_id, tx_type, token_currency, direction, amount, before_balance, balance_after,
      upi_id, note, created_by, withdrawal_request_id, idempotency_key, status
    )
    VALUES (
      v_req.user_id, 'withdrawal_reversal', 'A', 'credit', v_req.amount, v_bal_before, v_wallet.balance,
      v_req.upi_id, format('Withdrawal rejected — %s A Tokens restored: %s', v_req.amount, v_reason),
      v_admin_id, v_req.id, 'wd_rev_' || v_req.id::text, 'completed'
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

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
$function$;

REVOKE ALL ON FUNCTION public.process_withdrawal_request(UUID, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_withdrawal_request(UUID, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.reconcile_wallets_with_ledger()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_rec RECORD;
  v_checked INTEGER := 0;
  v_mismatches JSONB := '[]'::jsonb;
  v_mismatch_count INTEGER := 0;
BEGIN
  FOR v_rec IN
    SELECT
      w.user_id,
      w.balance AS wallet_a,
      w.ar_balance AS wallet_ar,
      w.reserved_balance AS wallet_reserved,
      COALESCE((
        SELECT SUM(wr.amount)::INTEGER
        FROM public.withdrawal_requests wr
        WHERE wr.user_id = w.user_id
          AND wr.status IN ('pending', 'approved')
      ), 0) AS expected_reserved,
      COALESCE(SUM(
        CASE
          WHEN t.token_currency = 'A' AND (
            t.status IN ('completed', 'pending')
            OR (t.tx_type IN ('match_refund', 'withdrawal_reversal', 'withdrawal_refunded') AND t.status = 'refunded' AND t.direction = 'credit')
          ) THEN
            CASE WHEN t.direction = 'credit' THEN t.amount WHEN t.direction = 'debit' THEN -t.amount ELSE 0 END
          ELSE 0
        END
      ), 0)::INTEGER AS ledger_a,
      COALESCE(SUM(
        CASE
          WHEN t.token_currency = 'AR' AND (
            t.status IN ('completed', 'pending')
            OR (t.tx_type IN ('match_refund', 'withdrawal_reversal', 'withdrawal_refunded') AND t.status = 'refunded' AND t.direction = 'credit')
          ) THEN
            CASE WHEN t.direction = 'credit' THEN t.amount WHEN t.direction = 'debit' THEN -t.amount ELSE 0 END
          ELSE 0
        END
      ), 0)::INTEGER AS ledger_ar
    FROM public.token_wallets w
    LEFT JOIN public.token_transactions t ON t.user_id = w.user_id
    GROUP BY w.user_id, w.balance, w.ar_balance, w.reserved_balance
  LOOP
    v_checked := v_checked + 1;
    IF v_rec.wallet_a <> v_rec.ledger_a
       OR v_rec.wallet_ar <> v_rec.ledger_ar
       OR v_rec.wallet_reserved <> v_rec.expected_reserved THEN
      v_mismatch_count := v_mismatch_count + 1;
      v_mismatches := v_mismatches || jsonb_build_object(
        'user_id', v_rec.user_id,
        'wallet_a', v_rec.wallet_a,
        'ledger_a', v_rec.ledger_a,
        'wallet_ar', v_rec.wallet_ar,
        'ledger_ar', v_rec.ledger_ar,
        'wallet_reserved', v_rec.wallet_reserved,
        'expected_reserved', v_rec.expected_reserved
      );
    END IF;
  END LOOP;

  INSERT INTO public.wallet_reconciliation_reports (checked_wallets, mismatch_count, mismatches)
  VALUES (v_checked, v_mismatch_count, v_mismatches);

  IF v_mismatch_count > 0 THEN
    INSERT INTO public.admin_activity_logs (action, target_type, target_id, reason, details)
    VALUES (
      'wallet_reconciliation_mismatch',
      'token_wallet',
      'daily_reconciliation',
      format('%s wallet-to-ledger mismatch(es) detected', v_mismatch_count),
      jsonb_build_object('checked_wallets', v_checked, 'mismatch_count', v_mismatch_count, 'mismatches', v_mismatches)
    );
  END IF;

  RETURN jsonb_build_object(
    'checked_wallets', v_checked,
    'mismatch_count', v_mismatch_count,
    'mismatches', v_mismatches,
    'reconciled_at', now()
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.reconcile_wallets_with_ledger() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_wallets_with_ledger() TO service_role;

-- Distributed admin session JTI revocation store (cross-instance logout invalidation)
CREATE TABLE IF NOT EXISTS internal.revoked_admin_sessions (
  jti_hash text PRIMARY KEY,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_revoked_admin_sessions_expires_at
  ON internal.revoked_admin_sessions (expires_at);

CREATE OR REPLACE FUNCTION public.revoke_admin_session_jti(
  p_jti_hash text,
  p_expires_at timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'internal', 'pg_temp'
AS $$
BEGIN
  IF p_jti_hash IS NULL OR length(trim(p_jti_hash)) < 16 THEN
    RETURN;
  END IF;

  DELETE FROM internal.revoked_admin_sessions
  WHERE expires_at <= now()
    AND jti_hash IN (
      SELECT jti_hash FROM internal.revoked_admin_sessions WHERE expires_at <= now() LIMIT 100
    );

  INSERT INTO internal.revoked_admin_sessions (jti_hash, expires_at)
  VALUES (trim(p_jti_hash), COALESCE(p_expires_at, now() + interval '8 hours'))
  ON CONFLICT (jti_hash) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_admin_session_revoked(
  p_jti_hash text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'internal', 'pg_temp'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM internal.revoked_admin_sessions
    WHERE jti_hash = trim(COALESCE(p_jti_hash, ''))
      AND expires_at > now()
  );
$$;

REVOKE ALL ON FUNCTION public.revoke_admin_session_jti(text, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.is_admin_session_revoked(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_admin_session_jti(text, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.is_admin_session_revoked(text) TO service_role;

-- Leaderboard SQL aggregation RPC + targeted indexes
CREATE INDEX IF NOT EXISTS idx_match_results_verified_at_created
  ON public.match_results (verified_at DESC, created_at DESC)
  WHERE verification_status IN ('verified', 'corrected');

CREATE INDEX IF NOT EXISTS idx_token_tx_win_reward_created
  ON public.token_transactions (created_at DESC)
  WHERE tx_type = 'win_reward_credited';

CREATE INDEX IF NOT EXISTS idx_team_members_team_user
  ON public.team_members (team_id, user_id, tournament_id);

CREATE OR REPLACE FUNCTION public.get_daily_players_leaderboard(
  p_start_iso timestamptz,
  p_end_iso timestamptz,
  p_limit integer DEFAULT 50
)
RETURNS TABLE (
  player_id uuid,
  username text,
  game_nickname text,
  avatar_url text,
  tournaments_joined integer,
  matches_played integer,
  wins integer,
  team_kills integer,
  total_points numeric
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  WITH valid_results AS (
    SELECT
      mr.match_id,
      mr.team_id,
      mr.placement,
      mr.kills,
      mr.total_points
    FROM public.match_results mr
    WHERE mr.verification_status IN ('verified', 'corrected')
      AND COALESCE(mr.verified_at, mr.created_at) >= p_start_iso
      AND COALESCE(mr.verified_at, mr.created_at) < p_end_iso
  ),
  member_match_stats AS (
    SELECT DISTINCT ON (tm.user_id, vr.match_id)
      tm.user_id,
      vr.match_id,
      tm.tournament_id,
      vr.placement,
      COALESCE(vr.kills, 0)::integer AS kills,
      COALESCE(vr.total_points, 0)::numeric AS points
    FROM valid_results vr
    JOIN public.team_members tm ON tm.team_id = vr.team_id
  ),
  match_agg AS (
    SELECT
      mms.user_id,
      COUNT(DISTINCT mms.tournament_id)::integer AS tournaments_joined,
      COUNT(DISTINCT mms.match_id)::integer AS matches_played,
      COUNT(DISTINCT mms.match_id) FILTER (WHERE mms.placement = 1)::integer AS wins,
      COALESCE(SUM(mms.kills), 0)::integer AS team_kills,
      COALESCE(SUM(mms.points), 0)::numeric AS total_points
    FROM member_match_stats mms
    GROUP BY mms.user_id
  ),
  valid_win_txs AS (
    SELECT DISTINCT ON (
      tx.user_id,
      COALESCE(tx.match_id::text, tx.tournament_id::text, tx.created_at::text)
    )
      tx.user_id,
      tx.tournament_id,
      COALESCE(tx.amount, 0)::numeric AS points
    FROM public.token_transactions tx
    WHERE tx.tx_type = 'win_reward_credited'
      AND tx.created_at >= p_start_iso
      AND tx.created_at < p_end_iso
      AND (
        COALESCE(tx.note, '') ~* 'rank\s*#?1\b'
        OR COALESCE(tx.note, '') !~* 'rank\s*#?[2-9]'
      )
  ),
  tx_agg AS (
    SELECT
      wt.user_id,
      COUNT(*)::integer AS wins,
      COUNT(DISTINCT wt.tournament_id) FILTER (WHERE wt.tournament_id IS NOT NULL)::integer AS tournaments_joined,
      COALESCE(SUM(wt.points), 0)::numeric AS points
    FROM valid_win_txs wt
    GROUP BY wt.user_id
  ),
  combined AS (
    SELECT
      p.id AS player_id,
      p.username,
      p.game_nickname,
      p.avatar_url,
      GREATEST(COALESCE(ma.tournaments_joined, 0), COALESCE(ta.tournaments_joined, 0))::integer AS tournaments_joined,
      GREATEST(COALESCE(ma.matches_played, 0), COALESCE(ta.wins, 0))::integer AS matches_played,
      (COALESCE(ma.wins, 0) + COALESCE(ta.wins, 0))::integer AS wins,
      COALESCE(ma.team_kills, 0)::integer AS team_kills,
      ROUND(COALESCE(ma.total_points, 0) + COALESCE(ta.points, 0), 2) AS total_points,
      p.created_at
    FROM public.profiles p
    LEFT JOIN match_agg ma ON ma.user_id = p.id
    LEFT JOIN tx_agg ta ON ta.user_id = p.id
    WHERE p.account_status = 'active'
  )
  SELECT
    c.player_id,
    c.username,
    c.game_nickname,
    c.avatar_url,
    c.tournaments_joined,
    c.matches_played,
    c.wins,
    c.team_kills,
    c.total_points
  FROM combined c
  ORDER BY
    c.wins DESC,
    c.total_points DESC,
    c.team_kills DESC,
    c.username ASC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
$$;

REVOKE ALL ON FUNCTION public.get_daily_players_leaderboard(timestamptz, timestamptz, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_daily_players_leaderboard(timestamptz, timestamptz, integer) TO anon, authenticated, service_role;
