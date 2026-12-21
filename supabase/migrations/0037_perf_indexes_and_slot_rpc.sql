-- =============================================================================
-- File: supabase/migrations/0037_perf_indexes_and_slot_rpc.sql
-- Kya Kam Hai (Job): Migration 0037: Performance indexes & single-query public tournament slot RPC CREATE INDEX IF NOT EXISTS idx_tournaments_public_start_at
-- Features Controlled: Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds
-- Tables: Core schema helpers/seed
-- Logic: RPCs/Functions: public.get_public_tournaments_with_slots
-- Security/Perf: Indexes: idx_tournaments_public_start_at, idx_matches_status_scheduled_at, idx_match_results_verified_created_at, idx_token_transactions_type_created_at (+3 more)
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- Migration 0037: Performance indexes & single-query public tournament slot RPC

CREATE INDEX IF NOT EXISTS idx_tournaments_public_start_at
  ON public.tournaments (start_at ASC)
  WHERE status <> 'draft';

CREATE INDEX IF NOT EXISTS idx_matches_status_scheduled_at
  ON public.matches (status, scheduled_at);

CREATE INDEX IF NOT EXISTS idx_match_results_verified_created_at
  ON public.match_results (created_at DESC)
  WHERE verification_status IN ('verified', 'corrected');

CREATE INDEX IF NOT EXISTS idx_token_transactions_type_created_at
  ON public.token_transactions (tx_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_match_tickets_match_status
  ON public.match_tickets (match_id, status);

CREATE INDEX IF NOT EXISTS idx_registrations_active_tournament
  ON public.registrations (tournament_id)
  WHERE status IN ('pending', 'approved');

CREATE INDEX IF NOT EXISTS idx_registrations_status_submitted_at
  ON public.registrations (status, submitted_at DESC);

CREATE OR REPLACE FUNCTION public.get_public_tournaments_with_slots(
  p_limit integer DEFAULT 60
)
RETURNS TABLE (
  id uuid,
  slug text,
  title_en text,
  title_hi text,
  description_en text,
  description_hi text,
  mode text,
  game_mode text,
  map text,
  status text,
  maximum_slots integer,
  registration_start timestamptz,
  registration_end timestamptz,
  roster_lock_at timestamptz,
  start_at timestamptz,
  timezone text,
  banner_url text,
  icon_url text,
  custom_team_size integer,
  is_team_vs_team boolean,
  entry_fee integer,
  winning_prize_tokens integer,
  per_kill_tokens integer,
  highlights_en text,
  highlights_hi text,
  is_featured boolean,
  created_by uuid,
  created_at timestamptz,
  updated_at timestamptz,
  reserved_slots integer,
  remaining_slots integer,
  total_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT
    tr.id,
    tr.slug,
    tr.title_en,
    tr.title_hi,
    tr.description_en,
    tr.description_hi,
    tr.mode,
    tr.game_mode,
    tr.map,
    tr.status,
    tr.maximum_slots,
    tr.registration_start,
    tr.registration_end,
    tr.roster_lock_at,
    tr.start_at,
    tr.timezone,
    tr.banner_url,
    tr.icon_url,
    tr.custom_team_size,
    tr.is_team_vs_team,
    tr.entry_fee,
    tr.winning_prize_tokens,
    tr.per_kill_tokens,
    tr.highlights_en,
    tr.highlights_hi,
    tr.is_featured,
    tr.created_by,
    tr.created_at,
    tr.updated_at,
    COALESCE(reg_counts.reserved_slots, 0)::integer AS reserved_slots,
    GREATEST(tr.maximum_slots - COALESCE(reg_counts.reserved_slots, 0), 0)::integer AS remaining_slots,
    COUNT(*) OVER () AS total_count
  FROM public.tournaments tr
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::integer AS reserved_slots
    FROM public.registrations r
    WHERE r.tournament_id = tr.id
      AND r.status IN ('pending', 'approved')
  ) reg_counts ON true
  WHERE tr.status <> 'draft'
  ORDER BY tr.start_at ASC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 60), 1), 120);
$$;

REVOKE ALL ON FUNCTION public.get_public_tournaments_with_slots(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_tournaments_with_slots(integer) TO anon, authenticated, service_role;
