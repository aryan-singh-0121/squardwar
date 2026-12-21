-- =============================================================================
-- File: supabase/migrations/0042_weekly_winners_and_7d_history_purge.sql
-- Kya Kam Hai (Job): 0042_weekly_winners_and_7d_history_purge.sql Retains strictly 1 week (7 calendar IST days) of settled user match & winner history
-- Features Controlled: Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds, 7-day rolling winners ranking & auto-purge
-- Tables: Core schema helpers/seed
-- Logic: RPCs/Functions: public.purge_expired_weekly_match_history, public.run_database_storage_maintenance
-- Security/Perf: Transaction-safe least-privilege execution
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- 0042_weekly_winners_and_7d_history_purge.sql
-- Retains strictly 1 week (7 calendar IST days) of settled user match & winner history
-- and purges expired 7th-day records daily without touching token_transactions or wallets.

CREATE OR REPLACE FUNCTION public.purge_expired_weekly_match_history(
  p_cutoff_iso timestamptz DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_cutoff timestamptz;
  v_del_results integer := 0;
  v_del_tournaments integer := 0;
BEGIN
  -- 7 calendar IST days = current IST day + previous 6 days -> cutoff is (IST today 00:00 - 6 days)
  v_cutoff := COALESCE(
    p_cutoff_iso,
    ((date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') - interval '6 days') AT TIME ZONE 'Asia/Kolkata')
  );

  -- Delete expired match results older than the 7-day window (skip any open dispute)
  DELETE FROM public.match_results mr
  WHERE COALESCE(mr.verified_at, mr.created_at) < v_cutoff
    AND NOT EXISTS (
      SELECT 1
      FROM public.result_disputes rd
      WHERE rd.match_result_id = mr.id
        AND rd.status IN ('submitted', 'under_review')
    );
  GET DIAGNOSTICS v_del_results = ROW_COUNT;

  -- Delete finished/cancelled tournaments older than the 7-day window
  -- Cascades registrations, matches, match_teams, match_tickets, and teams;
  -- token_transactions keeps audit rows via ON DELETE SET NULL.
  DELETE FROM public.tournaments tr
  WHERE tr.status IN ('completed', 'cancelled')
    AND COALESCE(tr.updated_at, tr.start_at, tr.created_at) < v_cutoff
    AND tr.start_at < v_cutoff
    AND NOT EXISTS (
      SELECT 1
      FROM public.result_disputes rd
      WHERE rd.tournament_id = tr.id
        AND rd.status IN ('submitted', 'under_review')
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.player_reports pr
      WHERE pr.tournament_id = tr.id
        AND pr.status = 'open'
    );
  GET DIAGNOSTICS v_del_tournaments = ROW_COUNT;

  RETURN jsonb_build_object(
    'cutoff_iso', v_cutoff,
    'deleted_match_results', v_del_results,
    'deleted_tournaments', v_del_tournaments
  );
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_weekly_match_history(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_weekly_match_history(timestamptz) TO service_role;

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
  v_weekly_purge JSONB := '{}'::jsonb;
BEGIN
  v_weekly_purge := public.purge_expired_weekly_match_history(NULL);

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
      'expired_weekly_match_results', COALESCE((v_weekly_purge->>'deleted_match_results')::integer, 0),
      'expired_weekly_tournaments', COALESCE((v_weekly_purge->>'deleted_tournaments')::integer, 0),
      'unmatched_email_logs_30d', v_del_email_logs,
      'clean_recon_reports_90d', v_del_reports,
      'transient_admin_logs_90d', v_del_audit
    ),
    'telemetry', public.get_database_storage_telemetry()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.run_database_storage_maintenance() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_database_storage_maintenance() TO service_role;
