-- =============================================================================
-- File: supabase/migrations/0022_security_ledger_reconciliation_and_storage.sql
-- Kya Kam Hai (Job): Squad War Migration 0022: 1. Shared Distributed Rate Limiter (UNLOGGED table + atomic consume_rate_limit RPC)
-- Features Controlled: Dual-token ledger, 10k admin pool & atomic balance updates
-- Tables: Creates public.wallet_reconciliation_reports, public.token_action_approvals
-- Logic: RPCs/Functions: public.consume_rate_limit, public.get_login_lock_status, public.record_login_failure, public.clear_login_failures (+5 more)
-- Security/Perf: Indexes: idx_shared_rate_limits_reset_at, idx_email_payment_logs_webhook_event_id, idx_token_action_approvals_status
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- =============================================================================
-- Squad War Migration 0022:
-- 1. Shared Distributed Rate Limiter (UNLOGGED table + atomic consume_rate_limit RPC)
-- 2. Webhook Event Idempotency on email_payment_logs
-- 3. Immutable Ledger Guard & before_balance / actor_label / idempotency completeness
-- 4. Daily Wallet-to-Ledger Reconciliation RPC & Reports Table
-- 5. Two-Person Token Action Approvals Table (Dual Control)
-- 6. 5 GB Database Storage Monitoring & Automated Bloat Retention RPC
-- =============================================================================

-- 1. Shared Distributed Rate Limiting Store (UNLOGGED = minimal WAL/storage overhead)
CREATE UNLOGGED TABLE IF NOT EXISTS public.shared_rate_limits (
  rate_key TEXT PRIMARY KEY,
  hits INTEGER NOT NULL DEFAULT 1,
  reset_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shared_rate_limits_reset_at
  ON public.shared_rate_limits (reset_at);

ALTER TABLE public.shared_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shared_rate_limits FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.consume_rate_limit(
  p_key TEXT,
  p_max INTEGER,
  p_window_ms INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_window INTERVAL := make_interval(secs => GREATEST(1, p_window_ms) / 1000.0);
  v_row public.shared_rate_limits%ROWTYPE;
BEGIN
  IF p_key IS NULL OR trim(p_key) = '' THEN
    RETURN jsonb_build_object('allowed', true, 'remaining', GREATEST(0, p_max - 1), 'retry_after_seconds', 0);
  END IF;

  -- Opportunistic micro-cleanup to keep table tiny on 5 GB storage quota
  DELETE FROM public.shared_rate_limits
  WHERE reset_at < v_now - interval '5 minutes'
    AND ctid IN (
      SELECT ctid FROM public.shared_rate_limits
      WHERE reset_at < v_now - interval '5 minutes'
      LIMIT 50
    );

  INSERT INTO public.shared_rate_limits (rate_key, hits, reset_at, updated_at)
  VALUES (p_key, 1, v_now + v_window, v_now)
  ON CONFLICT (rate_key) DO UPDATE
  SET hits = CASE
        WHEN public.shared_rate_limits.reset_at <= v_now THEN 1
        ELSE public.shared_rate_limits.hits + 1
      END,
      reset_at = CASE
        WHEN public.shared_rate_limits.reset_at <= v_now THEN v_now + v_window
        ELSE public.shared_rate_limits.reset_at
      END,
      updated_at = v_now
  RETURNING * INTO v_row;

  IF v_row.hits > p_max THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'remaining', 0,
      'retry_after_seconds', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_row.reset_at - v_now)))::INTEGER),
      'hits', v_row.hits
    );
  END IF;

  RETURN jsonb_build_object(
    'allowed', true,
    'remaining', GREATEST(0, p_max - v_row.hits),
    'retry_after_seconds', 0,
    'hits', v_row.hits
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_rate_limit(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;

-- Persistent Admin / Staff lockout reader & reset helpers (backed by Postgres across Vercel instances)
CREATE OR REPLACE FUNCTION public.get_login_lock_status(p_key TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_attempt public.ffadmin_login_attempts%ROWTYPE;
BEGIN
  SELECT * INTO v_attempt FROM public.ffadmin_login_attempts WHERE attempt_key = p_key;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('blocked', false, 'failures', 0, 'remaining_attempts', 5, 'retry_after_seconds', 0);
  END IF;
  IF v_attempt.blocked_until IS NOT NULL AND v_attempt.blocked_until > now() THEN
    RETURN jsonb_build_object(
      'blocked', true,
      'failures', v_attempt.failures,
      'remaining_attempts', 0,
      'retry_after_seconds', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_attempt.blocked_until - now())))::INTEGER)
    );
  END IF;
  IF v_attempt.blocked_until IS NOT NULL AND v_attempt.blocked_until <= now() THEN
    DELETE FROM public.ffadmin_login_attempts WHERE attempt_key = p_key;
    RETURN jsonb_build_object('blocked', false, 'failures', 0, 'remaining_attempts', 5, 'retry_after_seconds', 0);
  END IF;
  RETURN jsonb_build_object(
    'blocked', false,
    'failures', v_attempt.failures,
    'remaining_attempts', GREATEST(0, 5 - v_attempt.failures),
    'retry_after_seconds', 0
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.record_login_failure(p_key TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_attempt public.ffadmin_login_attempts%ROWTYPE;
BEGIN
  INSERT INTO public.ffadmin_login_attempts (attempt_key, failures, blocked_until, updated_at)
  VALUES (p_key, 1, NULL, now())
  ON CONFLICT (attempt_key) DO UPDATE
  SET failures = CASE
        WHEN public.ffadmin_login_attempts.blocked_until IS NOT NULL AND public.ffadmin_login_attempts.blocked_until <= now() THEN 1
        ELSE public.ffadmin_login_attempts.failures + 1
      END,
      blocked_until = CASE
        WHEN (
          CASE
            WHEN public.ffadmin_login_attempts.blocked_until IS NOT NULL AND public.ffadmin_login_attempts.blocked_until <= now() THEN 1
            ELSE public.ffadmin_login_attempts.failures + 1
          END
        ) >= 5 THEN now() + interval '1 hour'
        ELSE NULL
      END,
      updated_at = now()
  RETURNING * INTO v_attempt;

  RETURN jsonb_build_object(
    'blocked', (v_attempt.failures >= 5),
    'failures', v_attempt.failures,
    'remaining_attempts', GREATEST(0, 5 - v_attempt.failures),
    'retry_after_seconds', CASE WHEN v_attempt.failures >= 5 THEN 3600 ELSE 0 END
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.clear_login_failures(p_keys TEXT[])
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  DELETE FROM public.ffadmin_login_attempts WHERE attempt_key = ANY(p_keys);
END;
$$;

REVOKE ALL ON FUNCTION public.get_login_lock_status(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_login_failure(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.clear_login_failures(TEXT[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_login_lock_status(TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_login_failure(TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.clear_login_failures(TEXT[]) TO service_role;

-- 2. Webhook Event Idempotency on email_payment_logs
ALTER TABLE public.email_payment_logs
  ADD COLUMN IF NOT EXISTS webhook_event_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_email_payment_logs_webhook_event_id
  ON public.email_payment_logs (webhook_event_id)
  WHERE webhook_event_id IS NOT NULL;

-- 3. Ledger Completeness Columns on token_transactions (immutable trigger already active from 0010)
ALTER TABLE public.token_transactions
  ADD COLUMN IF NOT EXISTS before_balance INTEGER,
  ADD COLUMN IF NOT EXISTS actor_label TEXT;

CREATE OR REPLACE FUNCTION public.populate_token_transaction_defaults()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF NEW.before_balance IS NULL THEN
    IF NEW.direction = 'credit' THEN
      NEW.before_balance := GREATEST(0, NEW.balance_after - NEW.amount);
    ELSIF NEW.direction = 'debit' THEN
      NEW.before_balance := NEW.balance_after + NEW.amount;
    ELSE
      NEW.before_balance := NEW.balance_after;
    END IF;
  END IF;

  IF NEW.actor_label IS NULL OR trim(NEW.actor_label) = '' THEN
    NEW.actor_label := COALESCE(NEW.created_by::text, 'system_rpc');
  END IF;

  IF NEW.idempotency_key IS NULL OR trim(NEW.idempotency_key) = '' THEN
    NEW.idempotency_key := NEW.tx_type || '_' || gen_random_uuid()::text;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_token_transactions_defaults ON public.token_transactions;
CREATE TRIGGER trg_token_transactions_defaults
  BEFORE INSERT ON public.token_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.populate_token_transaction_defaults();

CREATE OR REPLACE FUNCTION public.prevent_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  RAISE EXCEPTION 'IMMUTABLE_LEDGER: Historical financial ledger entries cannot be modified or deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_token_transactions_immutable ON public.token_transactions;
CREATE TRIGGER trg_token_transactions_immutable
  BEFORE UPDATE OR DELETE ON public.token_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_ledger_mutation();

DROP TRIGGER IF EXISTS trg_wallet_audit_logs_immutable ON public.wallet_audit_logs;
CREATE TRIGGER trg_wallet_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.wallet_audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_ledger_mutation();

-- 4. Wallet-to-Ledger Daily Reconciliation Table & RPC
CREATE TABLE IF NOT EXISTS public.wallet_reconciliation_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  checked_wallets INTEGER NOT NULL DEFAULT 0,
  mismatch_count INTEGER NOT NULL DEFAULT 0,
  mismatches JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.wallet_reconciliation_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wallet_reconciliation_reports FROM PUBLIC, anon, authenticated;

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
          WHEN t.token_currency = 'A' AND t.status IN ('completed', 'pending') THEN
            CASE WHEN t.direction = 'credit' THEN t.amount WHEN t.direction = 'debit' THEN -t.amount ELSE 0 END
          ELSE 0
        END
      ), 0)::INTEGER AS ledger_a,
      COALESCE(SUM(
        CASE
          WHEN t.token_currency = 'AR' AND t.status IN ('completed', 'pending') THEN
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

REVOKE ALL ON FUNCTION public.reconcile_wallets_with_ledger() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_wallets_with_ledger() TO service_role;

-- 5. Two-Person Token Action Approvals (Dual Control for Mint/Adjustment & Payouts)
CREATE TABLE IF NOT EXISTS public.token_action_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action_type TEXT NOT NULL CHECK (action_type IN ('wallet_adjust', 'win_reward', 'withdrawal_payout')),
  target_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  token_currency TEXT NOT NULL DEFAULT 'A' CHECK (token_currency IN ('A', 'AR')),
  direction TEXT NOT NULL DEFAULT 'credit' CHECK (direction IN ('credit', 'debit', 'payout')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  reason TEXT NOT NULL CHECK (char_length(trim(reason)) >= 5),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  idempotency_key TEXT NOT NULL UNIQUE,
  requested_by TEXT NOT NULL,
  approved_by TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'executed', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at TIMESTAMPTZ,
  CHECK (approved_by IS NULL OR lower(trim(approved_by)) <> lower(trim(requested_by)))
);

CREATE INDEX IF NOT EXISTS idx_token_action_approvals_status
  ON public.token_action_approvals (status, created_at DESC);

ALTER TABLE public.token_action_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.token_action_approvals FROM PUBLIC, anon, authenticated;

-- 6. 5 GB Storage Telemetry & Maintenance RPC
CREATE OR REPLACE FUNCTION public.get_database_storage_telemetry()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_db_bytes BIGINT := pg_database_size(current_database());
  v_quota_bytes BIGINT := 5368709120; -- 5 GB
  v_tables JSONB;
BEGIN
  SELECT COALESCE(jsonb_agg(t_row), '[]'::jsonb)
  INTO v_tables
  FROM (
    SELECT jsonb_build_object(
      'table_name', relname,
      'total_bytes', pg_total_relation_size(relid),
      'total_pretty', pg_size_pretty(pg_total_relation_size(relid)),
      'live_rows', n_live_tup
    ) AS t_row
    FROM pg_stat_user_tables
    ORDER BY pg_total_relation_size(relid) DESC
    LIMIT 10
  ) sub;

  RETURN jsonb_build_object(
    'db_bytes', v_db_bytes,
    'db_pretty', pg_size_pretty(v_db_bytes),
    'quota_bytes', v_quota_bytes,
    'quota_pretty', '5 GB',
    'percent_used', ROUND((v_db_bytes::numeric / v_quota_bytes::numeric) * 100, 3),
    'remaining_bytes', GREATEST(0, v_quota_bytes - v_db_bytes),
    'remaining_pretty', pg_size_pretty(GREATEST(0, v_quota_bytes - v_db_bytes)),
    'top_tables', v_tables,
    'measured_at', now()
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.run_database_storage_maintenance()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_del_rl INTEGER := 0;
  v_del_attempts INTEGER := 0;
  v_del_notifs INTEGER := 0;
  v_del_email_logs INTEGER := 0;
  v_del_reports INTEGER := 0;
  v_del_audit INTEGER := 0;
BEGIN
  DELETE FROM public.shared_rate_limits
  WHERE reset_at < now() - interval '1 hour';
  GET DIAGNOSTICS v_del_rl = ROW_COUNT;

  DELETE FROM public.ffadmin_login_attempts
  WHERE (blocked_until IS NULL OR blocked_until < now())
    AND updated_at < now() - interval '2 days';
  GET DIAGNOSTICS v_del_attempts = ROW_COUNT;

  DELETE FROM public.notifications
  WHERE is_read = true
    AND created_at < now() - interval '10 days';
  GET DIAGNOSTICS v_del_notifs = ROW_COUNT;

  DELETE FROM public.email_payment_logs
  WHERE created_at < now() - interval '30 days'
    AND matched_topup_id IS NULL
    AND matched_registration_id IS NULL;
  GET DIAGNOSTICS v_del_email_logs = ROW_COUNT;

  DELETE FROM public.wallet_reconciliation_reports
  WHERE created_at < now() - interval '90 days'
    AND mismatch_count = 0;
  GET DIAGNOSTICS v_del_reports = ROW_COUNT;

  DELETE FROM public.admin_activity_logs
  WHERE created_at < now() - interval '90 days'
    AND action NOT IN ('wallet_reconciliation_mismatch', 'super_admin_delete_user_account');
  GET DIAGNOSTICS v_del_audit = ROW_COUNT;

  RETURN jsonb_build_object(
    'purged', jsonb_build_object(
      'expired_rate_limits', v_del_rl,
      'expired_login_attempts', v_del_attempts,
      'read_notifications_10d', v_del_notifs,
      'unmatched_email_logs_30d', v_del_email_logs,
      'clean_recon_reports_90d', v_del_reports,
      'transient_admin_logs_90d', v_del_audit
    ),
    'telemetry', public.get_database_storage_telemetry()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_database_storage_telemetry() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.run_database_storage_maintenance() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_database_storage_telemetry() TO service_role;
GRANT EXECUTE ON FUNCTION public.run_database_storage_maintenance() TO service_role;
