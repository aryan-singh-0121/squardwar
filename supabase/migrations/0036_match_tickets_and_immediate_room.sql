-- =============================================================================
-- File: supabase/migrations/0036_match_tickets_and_immediate_room.sql
-- Kya Kam Hai (Job): Ensure every approved quick-entry registration receives an active Match Ticket and backfill tickets for existing approved registrations.
-- Features Controlled: Withdrawal rules, multiples of 50 & paid transition checks, Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds
-- Tables: Core schema helpers/seed
-- Logic: DDL constraints & policies
-- Security/Perf: Transaction-safe least-privilege execution
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- Ensure every approved quick-entry registration receives an active Match Ticket
-- and backfill tickets for existing approved registrations.

INSERT INTO public.match_tickets (
  ticket_code,
  tournament_id,
  match_id,
  team_id,
  registration_id,
  user_id,
  status
)
SELECT
  'TKT-' || UPPER(LEFT(REPLACE(gen_random_uuid()::text, '-', ''), 8)),
  r.tournament_id,
  m.id,
  r.team_id,
  r.id,
  u.user_id,
  CASE WHEN m.status = 'cancelled' THEN 'cancelled' WHEN m.status = 'completed' THEN 'used' ELSE 'active' END
FROM public.registrations r
JOIN LATERAL (
  SELECT tm.user_id FROM public.team_members tm WHERE tm.team_id = r.team_id
  UNION
  SELECT t.captain_id AS user_id FROM public.teams t WHERE t.id = r.team_id
) u ON u.user_id IS NOT NULL
LEFT JOIN LATERAL (
  SELECT m1.id, m1.status
  FROM public.matches m1
  WHERE m1.tournament_id = r.tournament_id
  ORDER BY m1.match_number ASC
  LIMIT 1
) m ON true
WHERE r.status = 'approved'
  AND NOT EXISTS (
    SELECT 1
    FROM public.match_tickets mt
    WHERE mt.registration_id = r.id
      AND COALESCE(mt.match_id, '00000000-0000-0000-0000-000000000000'::uuid) = COALESCE(m.id, '00000000-0000-0000-0000-000000000000'::uuid)
      AND mt.user_id = u.user_id
  );

DO $$
DECLARE
  v_tbl TEXT;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY[
    'tournaments',
    'matches',
    'registrations',
    'token_wallets',
    'wallet_topup_requests',
    'withdrawal_requests',
    'token_transactions',
    'match_tickets'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = v_tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_tbl);
    END IF;
  END LOOP;
END
$$;
