-- =============================================================================
-- File: supabase/migrations/0018_match_custom_room_seats_and_sides.sql
-- Kya Kam Hai (Job): Squad War Migration 0018: Custom Room Seat & Side (Your Side / Enemy Side) Allocations filled by Admin per Created Match / Tournament
-- Features Controlled: Atomic seat booking, switch-seat & cancellation refunds
-- Tables: Creates public.match_room_seat_overrides
-- Logic: DDL constraints & policies
-- Security/Perf: RLS policies: match_room_seat_overrides_select_public, match_room_seat_overrides_admin_insert, match_room_seat_overrides_admin_update, match_room_seat_overrides_admin_delete
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- Squad War Migration 0018:
-- Custom Room Seat & Side (Your Side / Enemy Side) Allocations filled by Admin per Created Match / Tournament

CREATE TABLE IF NOT EXISTS public.match_room_seat_overrides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  match_id UUID REFERENCES public.matches(id) ON DELETE CASCADE,
  seat_number INTEGER NOT NULL CHECK (seat_number >= 1 AND seat_number <= 64),
  team_side TEXT NOT NULL DEFAULT 'auto' CHECK (team_side IN ('ally', 'enemy', 'auto')),
  player_ign TEXT NOT NULL CHECK (char_length(trim(player_ign)) BETWEEN 2 AND 40),
  player_uid TEXT NOT NULL CHECK (player_uid ~ '^[0-9]{6,15}$'),
  team_name TEXT NOT NULL DEFAULT '',
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tournament_id, seat_number)
);

CREATE INDEX IF NOT EXISTS idx_match_room_seat_overrides_tournament
  ON public.match_room_seat_overrides (tournament_id, seat_number);

ALTER TABLE public.match_room_seat_overrides ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS match_room_seat_overrides_select_public ON public.match_room_seat_overrides;
CREATE POLICY match_room_seat_overrides_select_public ON public.match_room_seat_overrides
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS match_room_seat_overrides_admin_insert ON public.match_room_seat_overrides;
CREATE POLICY match_room_seat_overrides_admin_insert ON public.match_room_seat_overrides
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role IN ('super_admin', 'tournament_manager', 'moderator')
    )
  );

DROP POLICY IF EXISTS match_room_seat_overrides_admin_update ON public.match_room_seat_overrides;
CREATE POLICY match_room_seat_overrides_admin_update ON public.match_room_seat_overrides
  FOR UPDATE TO authenticated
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

DROP POLICY IF EXISTS match_room_seat_overrides_admin_delete ON public.match_room_seat_overrides;
CREATE POLICY match_room_seat_overrides_admin_delete ON public.match_room_seat_overrides
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role IN ('super_admin', 'tournament_manager', 'moderator')
    )
  );
