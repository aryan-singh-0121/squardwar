-- =============================================================================
-- File: supabase/migrations/0031_security_perf_hardening.sql
-- Kya Kam Hai (Job): 0031_security_perf_hardening.sql Fixes Supabase database performance & security advisors:
-- Features Controlled: Schema objects, access policies & DB constraints
-- Tables: Core schema helpers/seed
-- Logic: DDL constraints & policies
-- Security/Perf: RLS policies: user_admin_controls_select_self_or_admin, user_admin_controls_admin_insert, user_admin_controls_admin_update, user_admin_controls_admin_delete
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- 0031_security_perf_hardening.sql
-- Fixes Supabase database performance & security advisors:
-- 1. Add missing covering indexes on foreign keys (match_room_seat_overrides, token_action_approvals)
-- 2. Consolidate multiple permissive SELECT policies on public.user_admin_controls
-- 3. Restrict SECURITY DEFINER RPC EXECUTE privileges away from anon / unauthorized roles

CREATE INDEX IF NOT EXISTS idx_match_room_seat_overrides_assigned_by
  ON public.match_room_seat_overrides (assigned_by)
  WHERE assigned_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_match_room_seat_overrides_match_id
  ON public.match_room_seat_overrides (match_id);

CREATE INDEX IF NOT EXISTS idx_match_room_seat_overrides_user_id
  ON public.match_room_seat_overrides (user_id)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_token_action_approvals_target_user_id
  ON public.token_action_approvals (target_user_id);

CREATE INDEX IF NOT EXISTS idx_player_reports_match_id
  ON public.player_reports (match_id)
  WHERE match_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_player_reports_reviewed_by
  ON public.player_reports (reviewed_by)
  WHERE reviewed_by IS NOT NULL;

-- Consolidate SELECT policies on public.user_admin_controls so authenticated queries evaluate 1 permissive SELECT policy
DROP POLICY IF EXISTS user_admin_controls_admin_all ON public.user_admin_controls;
DROP POLICY IF EXISTS user_admin_controls_self_read ON public.user_admin_controls;
DROP POLICY IF EXISTS user_admin_controls_select_self_or_admin ON public.user_admin_controls;
DROP POLICY IF EXISTS user_admin_controls_admin_insert ON public.user_admin_controls;
DROP POLICY IF EXISTS user_admin_controls_admin_update ON public.user_admin_controls;
DROP POLICY IF EXISTS user_admin_controls_admin_delete ON public.user_admin_controls;

CREATE POLICY user_admin_controls_select_self_or_admin
  ON public.user_admin_controls
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role IN ('super_admin', 'tournament_manager', 'moderator')
    )
  );

CREATE POLICY user_admin_controls_admin_insert
  ON public.user_admin_controls
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role IN ('super_admin', 'tournament_manager', 'moderator')
    )
  );

CREATE POLICY user_admin_controls_admin_update
  ON public.user_admin_controls
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role IN ('super_admin', 'tournament_manager', 'moderator')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role IN ('super_admin', 'tournament_manager', 'moderator')
    )
  );

CREATE POLICY user_admin_controls_admin_delete
  ON public.user_admin_controls
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role IN ('super_admin', 'tournament_manager', 'moderator')
    )
  );

-- Restrict sensitive SECURITY DEFINER functions from anon / public RPC exposure
REVOKE ALL ON FUNCTION public.admin_cancel_tournament_and_refund(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_cancel_tournament_and_refund(UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.upsert_staff_admin_account(UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_staff_admin_account(UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.verify_staff_admin_login(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_staff_admin_login(TEXT, TEXT, TEXT, TEXT) TO service_role;
