-- =============================================================================
-- File: supabase/migrations/0025_admin_delete_tournament_with_conditional_refund.sql
-- Kya Kam Hai (Job): Squad War Migration 0025: 1. Allow FK ON DELETE SET NULL on token_transactions reference columns while
-- Features Controlled: Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds
-- Tables: Core schema helpers/seed
-- Logic: RPCs/Functions: public.prevent_ledger_mutation, public.reconcile_wallets_with_ledger, public.admin_delete_tournament_safe
-- Security/Perf: Transaction-safe least-privilege execution
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- =============================================================================
-- Squad War Migration 0025:
-- 1. Allow FK ON DELETE SET NULL on token_transactions reference columns while
--    preserving strict immutability on all financial/amount/balance columns.
-- 2. Include match_refund ('refunded' credit) in reconcile_wallets_with_ledger().
-- 3. Add atomic admin_delete_tournament_safe(UUID, TEXT) RPC:
--    - If tournament is completed (or win rewards already distributed): deletes
--      tournament ONLY with zero token movement.
--    - If not completed yet: idempotently refunds all verified A/AR token
--      entries back to players' wallets + notifies players before deleting.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.prevent_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = OLD.user_id
  ) THEN
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND TG_TABLE_NAME = 'token_transactions' THEN
    IF NEW.id = OLD.id
       AND NEW.user_id = OLD.user_id
       AND NEW.tx_type = OLD.tx_type
       AND NEW.direction = OLD.direction
       AND NEW.amount = OLD.amount
       AND NEW.balance_after = OLD.balance_after
       AND NEW.token_currency IS NOT DISTINCT FROM OLD.token_currency
       AND NEW.idempotency_key IS NOT DISTINCT FROM OLD.idempotency_key
       AND NEW.status IS NOT DISTINCT FROM OLD.status
       AND NEW.before_balance IS NOT DISTINCT FROM OLD.before_balance
       AND NEW.actor_label IS NOT DISTINCT FROM OLD.actor_label
       AND (
         (NEW.tournament_id IS NULL AND OLD.tournament_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.tournaments t WHERE t.id = OLD.tournament_id))
         OR (NEW.match_id IS NULL AND OLD.match_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.matches m WHERE m.id = OLD.match_id))
         OR (NEW.registration_id IS NULL AND OLD.registration_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.registrations r WHERE r.id = OLD.registration_id))
       ) THEN
      RETURN NEW;
    END IF;
  END IF;

  RAISE EXCEPTION 'IMMUTABLE_LEDGER: Historical financial ledger entries cannot be modified or deleted.';
END;
$$;

CREATE OR REPLACE FUNCTION public.reconcile_wallets_with_ledger()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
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
      COALESCE(SUM(
        CASE
          WHEN t.token_currency = 'A' AND (
            t.status IN ('completed', 'pending')
            OR (t.tx_type = 'match_refund' AND t.status = 'refunded' AND t.direction = 'credit')
          ) THEN
            CASE WHEN t.direction = 'credit' THEN t.amount WHEN t.direction = 'debit' THEN -t.amount ELSE 0 END
          ELSE 0
        END
      ), 0)::INTEGER AS ledger_a,
      COALESCE(SUM(
        CASE
          WHEN t.token_currency = 'AR' AND (
            t.status IN ('completed', 'pending')
            OR (t.tx_type = 'match_refund' AND t.status = 'refunded' AND t.direction = 'credit')
          ) THEN
            CASE WHEN t.direction = 'credit' THEN t.amount WHEN t.direction = 'debit' THEN -t.amount ELSE 0 END
          ELSE 0
        END
      ), 0)::INTEGER AS ledger_ar
    FROM public.token_wallets w
    LEFT JOIN public.token_transactions t ON t.user_id = w.user_id
    GROUP BY w.user_id, w.balance, w.ar_balance
  LOOP
    v_checked := v_checked + 1;
    IF v_rec.wallet_a <> v_rec.ledger_a OR v_rec.wallet_ar <> v_rec.ledger_ar THEN
      v_mismatch_count := v_mismatch_count + 1;
      v_mismatches := v_mismatches || jsonb_build_object(
        'user_id', v_rec.user_id,
        'wallet_a', v_rec.wallet_a,
        'ledger_a', v_rec.ledger_a,
        'wallet_ar', v_rec.wallet_ar,
        'ledger_ar', v_rec.ledger_ar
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
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_tournament_safe(
  p_tournament_id UUID,
  p_reason TEXT DEFAULT 'Tournament deleted by administrator'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_admin_id UUID;
  v_tournament public.tournaments%ROWTYPE;
  v_is_completed BOOLEAN := false;
  v_reg RECORD;
  v_wallet public.token_wallets%ROWTYPE;
  v_currency TEXT;
  v_bal_before INTEGER := 0;
  v_bal_after INTEGER := 0;
  v_idem TEXT;
  v_refund_count INTEGER := 0;
  v_refund_a INTEGER := 0;
  v_refund_ar INTEGER := 0;
  v_refunded_users UUID[] := ARRAY[]::UUID[];
  v_clean_reason TEXT := COALESCE(NULLIF(trim(COALESCE(p_reason, '')), ''), 'Tournament deleted by administrator');
BEGIN
  v_admin_id := auth.uid();
  IF auth.role() <> 'service_role' THEN
    IF NOT (public.has_role('super_admin', v_admin_id) OR public.has_role('tournament_manager', v_admin_id)) THEN
      RAISE EXCEPTION 'FORBIDDEN';
    END IF;
    IF NOT public.has_verified_mfa_aal2() THEN
      RAISE EXCEPTION 'MFA_AAL2_REQUIRED: Google Authenticator verification required to delete tournaments';
    END IF;
  END IF;

  SELECT * INTO v_tournament
  FROM public.tournaments
  WHERE id = p_tournament_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TOURNAMENT_NOT_FOUND';
  END IF;

  v_is_completed := (v_tournament.status = 'completed') OR EXISTS (
    SELECT 1
    FROM public.token_transactions
    WHERE tournament_id = p_tournament_id
      AND tx_type = 'win_reward_credited'
  );

  IF NOT v_is_completed THEN
    FOR v_reg IN
      SELECT r.id, r.payment_amount, r.payment_reference, r.payment_status, r.status, tm.captain_id
      FROM public.registrations r
      JOIN public.teams tm ON tm.id = r.team_id
      WHERE r.tournament_id = p_tournament_id
        AND r.status IN ('approved', 'pending')
        AND r.payment_status = 'verified'
        AND COALESCE(r.payment_amount, 0) > 0
        AND r.payment_reference IN ('A-TOKEN-ENTRY', 'AR-TOKEN-ENTRY')
    LOOP
      v_idem := 'match_refund_' || v_reg.id::text;
      IF EXISTS (SELECT 1 FROM public.token_transactions WHERE idempotency_key = v_idem) THEN
        CONTINUE;
      END IF;

      v_currency := CASE WHEN v_reg.payment_reference = 'AR-TOKEN-ENTRY' THEN 'AR' ELSE 'A' END;
      SELECT * INTO v_wallet FROM public.token_wallets WHERE user_id = v_reg.captain_id FOR UPDATE;

      IF v_currency = 'AR' THEN
        v_bal_before := COALESCE(v_wallet.ar_balance, 0);
        INSERT INTO public.token_wallets (user_id, ar_balance, ar_total_earned)
        VALUES (v_reg.captain_id, v_reg.payment_amount, 0)
        ON CONFLICT (user_id) DO UPDATE
        SET ar_balance = public.token_wallets.ar_balance + v_reg.payment_amount,
            total_spent = GREATEST(0, public.token_wallets.total_spent - v_reg.payment_amount),
            updated_at = now()
        RETURNING * INTO v_wallet;
        v_bal_after := v_wallet.ar_balance;
        v_refund_ar := v_refund_ar + v_reg.payment_amount;
      ELSE
        v_bal_before := COALESCE(v_wallet.balance, 0);
        INSERT INTO public.token_wallets (user_id, balance, total_earned)
        VALUES (v_reg.captain_id, v_reg.payment_amount, 0)
        ON CONFLICT (user_id) DO UPDATE
        SET balance = public.token_wallets.balance + v_reg.payment_amount,
            total_spent = GREATEST(0, public.token_wallets.total_spent - v_reg.payment_amount),
            updated_at = now()
        RETURNING * INTO v_wallet;
        v_bal_after := v_wallet.balance;
        v_refund_a := v_refund_a + v_reg.payment_amount;
      END IF;

      INSERT INTO public.token_transactions (
        user_id, tx_type, token_currency, direction, amount,
        before_balance, balance_after, reference_code,
        tournament_id, registration_id, idempotency_key, status, note, created_by
      )
      VALUES (
        v_reg.captain_id,
        'match_refund',
        v_currency,
        'credit',
        v_reg.payment_amount,
        v_bal_before,
        v_bal_after,
        v_reg.payment_reference,
        p_tournament_id,
        v_reg.id,
        v_idem,
        'refunded',
        format('Refund (+%s %s Tokens) — "%s" cancelled before result: %s', v_reg.payment_amount, v_currency, v_tournament.title_en, v_clean_reason),
        v_admin_id
      );

      INSERT INTO public.wallet_audit_logs (
        user_id, actor_id, actor_label, action, token_currency, amount,
        balance_before, balance_after, reserved_before, reserved_after,
        reference_id, reason
      )
      VALUES (
        v_reg.captain_id, v_admin_id, COALESCE(v_admin_id::text, 'ffadmin'),
        'match_refund_credited', v_currency, v_reg.payment_amount,
        v_bal_before, v_bal_after, COALESCE(v_wallet.reserved_balance, 0), COALESCE(v_wallet.reserved_balance, 0),
        v_reg.id::text, format('Tournament deleted before win declaration (%s)', v_tournament.title_en)
      );

      INSERT INTO public.notifications (
        user_id, type, title_en, title_hi, message_en, message_hi, reference_id, dedupe_key
      )
      VALUES (
        v_reg.captain_id,
        'tournament_cancelled',
        format('Tournament Refunded: +%s %s Tokens', v_reg.payment_amount, v_currency),
        format('टूर्नामेंट रिफंड: +%s %s टोकन', v_reg.payment_amount, v_currency),
        format('"%s" was cancelled before results. Your %s %s Tokens have been refunded to your Wallet.', v_tournament.title_en, v_reg.payment_amount, v_currency),
        format('"%s" परिणाम घोषित होने से पहले रद्द हो गया। आपके %s %s टोकन वॉलेट में वापस कर दिए गए हैं।', COALESCE(v_tournament.title_hi, v_tournament.title_en), v_reg.payment_amount, v_currency),
        p_tournament_id,
        format('tour_del_refund_%s', v_reg.id)
      )
      ON CONFLICT (dedupe_key) DO NOTHING;

      v_refund_count := v_refund_count + 1;
      IF NOT (v_reg.captain_id = ANY(v_refunded_users)) THEN
        v_refunded_users := array_append(v_refunded_users, v_reg.captain_id);
      END IF;
    END LOOP;
  END IF;

  DELETE FROM public.tournaments WHERE id = p_tournament_id;

  RETURN jsonb_build_object(
    'deleted', true,
    'tournament_id', p_tournament_id,
    'title_en', v_tournament.title_en,
    'previous_status', v_tournament.status,
    'was_completed', v_is_completed,
    'refunded_count', v_refund_count,
    'refunded_a_tokens', v_refund_a,
    'refunded_ar_tokens', v_refund_ar,
    'refunded_user_ids', to_jsonb(v_refunded_users)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_tournament_safe(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_tournament_safe(UUID, TEXT) TO authenticated, service_role;
