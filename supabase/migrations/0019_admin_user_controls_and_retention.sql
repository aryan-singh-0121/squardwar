-- =============================================================================
-- File: supabase/migrations/0019_admin_user_controls_and_retention.sql
-- Kya Kam Hai (Job): ArenaX Migration 0019: 6-Digit Unique User Identity Codes, Account Freeze / Pause / Withdraw-Pause Controls & 10-Day Retention Helpers CREATE TABLE IF NOT EXISTS public.user_admin_controls (
-- Features Controlled: Schema objects, access policies & DB constraints
-- Tables: Creates public.user_admin_controls
-- Logic: DDL constraints & policies
-- Security/Perf: RLS policies: user_admin_controls_self_read, user_admin_controls_admin_all
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- ArenaX Migration 0019: 6-Digit Unique User Identity Codes, Account Freeze / Pause / Withdraw-Pause Controls & 10-Day Retention Helpers

CREATE TABLE IF NOT EXISTS public.user_admin_controls (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_code TEXT UNIQUE NOT NULL CHECK (user_code ~ '^[0-9]{6}$'),
  is_paused BOOLEAN NOT NULL DEFAULT false,
  withdraw_paused BOOLEAN NOT NULL DEFAULT false,
  is_frozen BOOLEAN NOT NULL DEFAULT false,
  freeze_reason TEXT,
  admin_notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_admin_controls_code
  ON public.user_admin_controls (user_code);

ALTER TABLE public.user_admin_controls ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_admin_controls_self_read ON public.user_admin_controls;
CREATE POLICY user_admin_controls_self_read
  ON public.user_admin_controls
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS user_admin_controls_admin_all ON public.user_admin_controls;
CREATE POLICY user_admin_controls_admin_all
  ON public.user_admin_controls
  FOR ALL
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
