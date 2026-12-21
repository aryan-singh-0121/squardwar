-- =============================================================================
-- File: supabase/migrations/0023_database_hardening_and_performance.sql
-- Kya Kam Hai (Job): Squad War Migration 0023: Database Hardening, Indexing & Query Optimization 1. SQL-side Treasury aggregate RPC (replaces 2000-row JS transfer loop)
-- Features Controlled: Dual-token ledger, 10k admin pool & atomic balance updates, Staff admin & ffadmin RBAC privilege controls
-- Tables: Core schema helpers/seed
-- Logic: RPCs/Functions: public.get_treasury_pool_totals, public.verify_staff_admin_login, public.enforce_treasury_10000_cap, public.consume_rate_limit (+1 more)
-- Security/Perf: Indexes: idx_token_transactions_recon
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- =============================================================================
-- Squad War Migration 0023: Database Hardening, Indexing & Query Optimization
-- 1. SQL-side Treasury aggregate RPC (replaces 2000-row JS transfer loop)
-- 2. Covering index on token_transactions for fast wallet reconciliation
-- 3. Drop legacy verify_ffadmin_db_login if re-seeded & revoke staff_admins table access
-- 4. Fix IP-level immediate lockout reporting in verify_staff_admin_login
-- 5. Harden search_path on enforce_treasury_10000_cap & reduce write IOPS on consume_rate_limit
-- 6. Protect 5 GB quota with 60-day unread notification TTL in maintenance RPC
-- =============================================================================

-- 1. Fast SQL-side Treasury Pool Totals
CREATE OR REPLACE FUNCTION public.get_treasury_pool_totals()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_circulating_a NUMERIC := 0;
  v_reserved_a NUMERIC := 0;
  v_issued_ar NUMERIC := 0;
  v_wallet_count BIGINT := 0;
  v_pending_topup_a NUMERIC := 0;
BEGIN
  SELECT
    COALESCE(SUM(GREATEST(0, COALESCE(balance, 0))), 0),
    COALESCE(SUM(GREATEST(0, COALESCE(reserved_balance, 0))), 0),
    COALESCE(SUM(GREATEST(0, COALESCE(ar_balance, 0))), 0),
    COUNT(*)
  INTO v_circulating_a, v_reserved_a, v_issued_ar, v_wallet_count
  FROM public.token_wallets;

  SELECT
    COALESCE(SUM(GREATEST(0, COALESCE(amount_inr, 0))), 0)
  INTO v_pending_topup_a
  FROM public.wallet_topup_requests
  WHERE status = 'pending';

  RETURN jsonb_build_object(
    'circulating_a', v_circulating_a,
    'reserved_a', v_reserved_a,
    'issued_a', v_circulating_a + v_reserved_a,
    'issued_ar', v_issued_ar,
    'pending_topup_a', v_pending_topup_a,
    'wallet_count', v_wallet_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_treasury_pool_totals() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_treasury_pool_totals() TO authenticated, service_role;

-- 2. Covering Index for reconcile_wallets_with_ledger()
CREATE INDEX IF NOT EXISTS idx_token_transactions_recon
  ON public.token_transactions (user_id, token_currency, status)
  INCLUDE (direction, amount);

-- 3. Drop obsolete verify_ffadmin_db_login & lock down direct staff_admins table access
REVOKE ALL ON public.staff_admins FROM PUBLIC, anon, authenticated;
DO $$
BEGIN
  IF to_regprocedure('public.verify_ffadmin_db_login(text, text, text, text)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.verify_ffadmin_db_login(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.verify_ffadmin_db_login(TEXT, TEXT, TEXT, TEXT);

-- 4. Fix verify_staff_admin_login so IP-level lockouts report blocked immediately on failure #5
CREATE OR REPLACE FUNCTION public.verify_staff_admin_login(
  p_username TEXT,
  p_fixed_email TEXT,
  p_password TEXT,
  p_ip_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_staff public.staff_admins%ROWTYPE;
  v_attempt public.ffadmin_login_attempts%ROWTYPE;
  v_ip_attempt public.ffadmin_login_attempts%ROWTYPE;
  v_user_key TEXT;
  v_ip_key TEXT;
  v_creds_ok BOOLEAN := false;
  v_effective_failures INTEGER := 0;
BEGIN
  v_ip_key := 'staff_ip::' || COALESCE(NULLIF(trim(p_ip_key), ''), 'local');
  v_user_key := 'staff::' || lower(trim(COALESCE(p_username, ''))) || '::' || v_ip_key;

  SELECT * INTO v_ip_attempt FROM public.ffadmin_login_attempts WHERE attempt_key = v_ip_key;
  IF FOUND AND v_ip_attempt.blocked_until IS NOT NULL AND v_ip_attempt.blocked_until > now() THEN
    RETURN jsonb_build_object(
      'ok', false,
      'blocked', true,
      'remaining_attempts', 0,
      'retry_after_seconds', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_ip_attempt.blocked_until - now())))::INTEGER)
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

  SELECT * INTO v_staff
  FROM public.staff_admins
  WHERE lower(username) = lower(trim(COALESCE(p_username, '')))
    AND lower(fixed_email) = lower(trim(COALESCE(p_fixed_email, '')))
    AND is_active = true
  LIMIT 1;

  IF FOUND THEN
    v_creds_ok := (v_staff.password_hash = extensions.crypt(COALESCE(p_password, ''), v_staff.password_hash));
  END IF;

  IF v_creds_ok THEN
    DELETE FROM public.ffadmin_login_attempts WHERE attempt_key IN (v_ip_key, v_user_key);
    UPDATE public.staff_admins SET last_login_at = now() WHERE id = v_staff.id;
    RETURN jsonb_build_object(
      'ok', true,
      'blocked', false,
      'id', v_staff.id,
      'username', v_staff.username,
      'fixed_email', v_staff.fixed_email,
      'display_name', v_staff.display_name,
      'remaining_attempts', 5
    );
  END IF;

  INSERT INTO public.ffadmin_login_attempts (attempt_key, failures, blocked_until, updated_at)
  VALUES (v_user_key, 1, NULL, now())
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

  INSERT INTO public.ffadmin_login_attempts (attempt_key, failures, blocked_until, updated_at)
  VALUES (v_ip_key, 1, NULL, now())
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
  RETURNING * INTO v_ip_attempt;

  v_effective_failures := GREATEST(v_attempt.failures, v_ip_attempt.failures);

  RETURN jsonb_build_object(
    'ok', false,
    'blocked', (v_effective_failures >= 5),
    'remaining_attempts', GREATEST(0, 5 - v_effective_failures),
    'retry_after_seconds', CASE WHEN v_effective_failures >= 5 THEN 3600 ELSE 0 END
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.verify_staff_admin_login(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_staff_admin_login(TEXT, TEXT, TEXT, TEXT) TO service_role;

-- 5. Harden search_path on enforce_treasury_10000_cap & sample cleanup on consume_rate_limit
CREATE OR REPLACE FUNCTION public.enforce_treasury_10000_cap()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_delta_a NUMERIC := (COALESCE(NEW.balance, 0) + COALESCE(NEW.reserved_balance, 0))
    - CASE WHEN TG_OP = 'UPDATE' THEN (COALESCE(OLD.balance, 0) + COALESCE(OLD.reserved_balance, 0)) ELSE 0 END;
  v_delta_ar NUMERIC := COALESCE(NEW.ar_balance, 0)
    - CASE WHEN TG_OP = 'UPDATE' THEN COALESCE(OLD.ar_balance, 0) ELSE 0 END;
  v_total_a NUMERIC;
  v_total_ar NUMERIC;
BEGIN
  IF v_delta_a <= 0 AND v_delta_ar <= 0 THEN
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(720020);

  IF v_delta_a > 0 THEN
    SELECT
      COALESCE(SUM(COALESCE(balance, 0) + COALESCE(reserved_balance, 0)), 0)
    INTO v_total_a
    FROM public.token_wallets
    WHERE user_id <> NEW.user_id;

    v_total_a := v_total_a + COALESCE(NEW.balance, 0) + COALESCE(NEW.reserved_balance, 0);
    IF v_total_a > 10000 THEN
      RAISE EXCEPTION 'TREASURY_A_CAP_EXCEEDED: Fixed 10,000 A Token pool exceeded (attempted total: %)', v_total_a;
    END IF;
  END IF;

  IF v_delta_ar > 0 THEN
    SELECT
      COALESCE(SUM(COALESCE(ar_balance, 0)), 0)
    INTO v_total_ar
    FROM public.token_wallets
    WHERE user_id <> NEW.user_id;

    v_total_ar := v_total_ar + COALESCE(NEW.ar_balance, 0);
    IF v_total_ar > 10000 THEN
      RAISE EXCEPTION 'TREASURY_AR_CAP_EXCEEDED: Fixed 10,000 AR Token pool exceeded (attempted total: %)', v_total_ar;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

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

  -- Sampled micro-cleanup (~5% of calls) to avoid redundant DELETE scans on every hit
  IF random() < 0.05 THEN
    DELETE FROM public.shared_rate_limits
    WHERE reset_at < v_now - interval '5 minutes'
      AND ctid IN (
        SELECT ctid FROM public.shared_rate_limits
        WHERE reset_at < v_now - interval '5 minutes'
        LIMIT 100
      );
  END IF;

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

-- 6. Extend storage maintenance to also prune unread notifications older than 60 days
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
  WHERE (is_read = true AND created_at < now() - interval '10 days')
     OR created_at < now() - interval '60 days';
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
      'notifications_pruned', v_del_notifs,
      'unmatched_email_logs_30d', v_del_email_logs,
      'clean_recon_reports_90d', v_del_reports,
      'transient_admin_logs_90d', v_del_audit
    ),
    'telemetry', public.get_database_storage_telemetry()
  );
END;
$$;
