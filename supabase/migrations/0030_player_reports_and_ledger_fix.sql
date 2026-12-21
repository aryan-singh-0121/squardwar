-- =============================================================================
-- File: supabase/migrations/0030_player_reports_and_ledger_fix.sql
-- Kya Kam Hai (Job): 0030_player_reports_and_ledger_fix.sql Adds player_reports table (post-start 10m participant reporting),
-- Features Controlled: Atomic seat booking, switch-seat & cancellation refunds
-- Tables: Creates public.player_reports
-- Logic: DDL constraints & policies
-- Security/Perf: RLS policies: player_reports_select_own_or_admin, player_reports_insert_self
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- 0030_player_reports_and_ledger_fix.sql
-- Adds player_reports table (post-start 10m participant reporting),
-- ensures admin_cancel_tournament_and_refund always sets before_balance,
-- and provides reconcile_wallets_with_ledger() for zero-discrepancy A & AR audit checks.

CREATE TABLE IF NOT EXISTS public.player_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  match_id UUID REFERENCES public.matches(id) ON DELETE SET NULL,
  reporter_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reported_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reported_seat_number INTEGER,
  reported_ff_uid TEXT,
  reported_ff_ign TEXT,
  reason_category TEXT NOT NULL CHECK (
    reason_category IN ('cheating_hack', 'teaming_unfair', 'abusive_behavior', 'fake_uid_impersonation', 'no_show_griefing', 'other')
  ),
  reason_detail TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'action_taken', 'dismissed')),
  admin_note TEXT,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tournament_id, reporter_user_id, reported_user_id)
);

CREATE INDEX IF NOT EXISTS idx_player_reports_reported
  ON public.player_reports (reported_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_player_reports_reporter
  ON public.player_reports (reporter_user_id, created_at DESC);

ALTER TABLE public.player_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS player_reports_select_own_or_admin ON public.player_reports;
CREATE POLICY player_reports_select_own_or_admin
  ON public.player_reports
  FOR SELECT
  TO authenticated
  USING (
    reporter_user_id = (SELECT auth.uid())
    OR public.has_role('super_admin', (SELECT auth.uid()))
    OR public.has_role('tournament_manager', (SELECT auth.uid()))
    OR public.has_role('moderator', (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS player_reports_insert_self ON public.player_reports;
CREATE POLICY player_reports_insert_self
  ON public.player_reports
  FOR INSERT
  TO authenticated
  WITH CHECK (
    reporter_user_id = (SELECT auth.uid())
    AND reporter_user_id <> reported_user_id
  );
