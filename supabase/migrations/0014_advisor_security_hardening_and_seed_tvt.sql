-- =============================================================================
-- File: supabase/migrations/0014_advisor_security_hardening_and_seed_tvt.sql
-- Purpose: Squad War Migration 0014: 1. Drop stale legacy RPC overloads that bypassed >=50 / AAL2 / rese...
-- Operates on Squad War database schema objects.
-- Executes transactional schema & data constraints.
-- Enforces strict privilege boundaries, idempotency & data integrity.
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- Applied chronologically via migration tooling; keeps production data safe.
-- =============================================================================

-- Squad War Migration 0014:
-- 1. Drop stale legacy RPC overloads that bypassed >=50 / AAL2 / reserved_balance checks
-- 2. Switch public leaderboard views to security_invoker = true
-- 3. Seed curated Team vs Team 4v4 match into public.tournaments

DROP FUNCTION IF EXISTS public.request_token_withdrawal(INTEGER, TEXT);
DROP FUNCTION IF EXISTS public.process_withdrawal_request(UUID, TEXT, TEXT, TEXT);

ALTER VIEW public.leaderboard_tournament_view SET (security_invoker = true);
ALTER VIEW public.leaderboard_player_view SET (security_invoker = true);

INSERT INTO public.tournaments (
  slug, title_en, title_hi, description_en, description_hi,
  mode, game_mode, custom_team_size, is_team_vs_team, entry_fee, winning_prize_tokens,
  payment_qr_url, banner_url, icon_url, highlights_en, highlights_hi,
  map, status, maximum_slots, registration_start, registration_end, start_at,
  timezone, rules_en, rules_hi, reward_description_en, reward_description_hi, is_featured
)
VALUES (
  'team-vs-team-4v4-clash-slot',
  'Team vs Team 4v4 Showdown (1-Pay)',
  'टीम बनाम टीम 4v4 मुकाबला (1-Pay)',
  'Book 1 complete Team Slot in a single payment (captain + 3 teammates) and battle another full squad head-to-head!',
  'एक ही भुगतान में पूरा टीम स्लॉट बुक करें और दूसरी टीम के साथ सीधा 4v4 मुकाबला खेलें!',
  'squad', 'clash_squad', 4, true, 100, 180,
  '/images/qr/arenax-upi-qr.svg', '/images/posters/clash-squad.svg', '/images/characters/char-captain.svg',
  '2 Team Slots Only • 1 Payment Covers All 4 Players • Winner Converts to A Tokens',
  'केवल 2 टीम स्लॉट • 1 भुगतान में सभी 4 खिलाड़ी',
  'Bermuda Clash', 'registration_open', 2,
  now() - interval '30 minutes', now() + interval '50 minutes', now() + interval '1 hour',
  'Asia/Kolkata',
  '1. One captain books the entire Team Slot and pays once.\n2. Opposite team books the second slot.\n3. Room ID & Password auto-release 20 mins before match.',
  '1. कप्तान एक ही भुगतान में पूरा टीम स्लॉट बुक करता है।\n2. मैच से 20 मिनट पहले रूम आईडी जारी होगी।',
  '180 Withdrawable A Tokens to Winning Squad',
  'विजेता टीम को 180 निकासी योग्य A टोकन',
  true
)
ON CONFLICT (slug) DO NOTHING;
