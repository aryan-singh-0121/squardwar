-- =============================================================================
-- File: supabase/tests/rls_security.test.sql
-- Kya Kam Hai (Job): ArenaX pgTAP Security & RPC Verification Suite Run with: supabase test db (requires pgTAP extension enabled in test DB)
-- Features Controlled: Free Fire UID lock & profile identity columns, Private room credential storage & scheduled release, Atomic seat booking, switch-seat & cancellation refunds
-- Tables: Core schema helpers/seed
-- Logic: DDL constraints & policies
-- Security/Perf: Transaction-safe least-privilege execution
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- ArenaX pgTAP Security & RPC Verification Suite
-- Run with: supabase test db (requires pgTAP extension enabled in test DB)

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(14);

-- Helper UUIDs for isolated test execution
DO $$
DECLARE
  v_admin_id UUID := '11111111-1111-1111-1111-111111111111';
  v_mod_id UUID := '22222222-2222-2222-2222-222222222222';
  v_captain_id UUID := '33333333-3333-3333-3333-333333333333';
  v_outsider_id UUID := '44444444-4444-4444-4444-444444444444';
  v_tournament_id UUID := '55555555-5555-5555-5555-555555555555';
  v_team_id UUID := '66666666-6666-6666-6666-666666666666';
  v_match_id UUID := '77777777-7777-7777-7777-777777777777';
BEGIN
  INSERT INTO auth.users (id, email)
  VALUES
    (v_admin_id, 'admin_pgtap@arenax.test'),
    (v_mod_id, 'mod_pgtap@arenax.test'),
    (v_captain_id, 'captain_pgtap@arenax.test'),
    (v_outsider_id, 'outsider_pgtap@arenax.test')
  ON CONFLICT (id) DO NOTHING;

  UPDATE public.profiles SET freefire_uid = '123456789', game_nickname = 'CapTest' WHERE id = v_captain_id;
  UPDATE public.profiles SET freefire_uid = '987654321', game_nickname = 'OutTest' WHERE id = v_outsider_id;

  INSERT INTO public.user_roles (user_id, role) VALUES (v_admin_id, 'super_admin') ON CONFLICT DO NOTHING;
  INSERT INTO public.user_roles (user_id, role) VALUES (v_mod_id, 'moderator') ON CONFLICT DO NOTHING;

  INSERT INTO public.tournaments (
    id, slug, title_en, title_hi, mode, game_mode, map, status,
    maximum_slots, registration_start, registration_end, start_at, created_by
  ) VALUES (
    v_tournament_id, 'pgtap-solo-cup', 'pgTAP Solo Cup', 'पीजीटैप सोलो कप',
    'solo', 'battle_royale', 'Bermuda', 'registration_open',
    1, now() - interval '1 hour', now() + interval '1 day', now() + interval '2 days', v_admin_id
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.teams (id, tournament_id, team_name, team_tag, captain_id)
  VALUES (v_team_id, v_tournament_id, 'SoloAlpha', 'SA', v_captain_id)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.team_members (tournament_id, team_id, user_id, role, freefire_uid_snapshot, game_nickname_snapshot)
  VALUES (v_tournament_id, v_team_id, v_captain_id, 'captain', '123456789', 'CapTest')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.matches (id, tournament_id, match_number, map, scheduled_at, room_release_at, status)
  VALUES (v_match_id, v_tournament_id, 1, 'Bermuda', now() + interval '1 hour', now() + interval '30 minutes', 'scheduled')
  ON CONFLICT (id) DO NOTHING;
END $$;

-- Test 1: RLS is enabled on profiles
SELECT is(
  (SELECT relrowsecurity FROM pg_class WHERE relname = 'profiles' AND relnamespace = 'public'::regnamespace),
  true,
  'RLS must be enabled on public.profiles'
);

-- Test 2: RLS is enabled on internal.match_room_secrets
SELECT is(
  (SELECT relrowsecurity FROM pg_class WHERE relname = 'match_room_secrets' AND relnamespace = 'internal'::regnamespace),
  true,
  'RLS must be enabled on internal.match_room_secrets'
);

-- Test 3: Captain can register solo team atomically via RPC
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);
SELECT lives_ok(
  $$ SELECT public.register_team_for_tournament('55555555-5555-5555-5555-555555555555', '66666666-6666-6666-6666-666666666666') $$,
  'Captain can submit valid solo team registration'
);

-- Test 4: Duplicate registration by same team is rejected
SELECT throws_ok(
  $$ SELECT public.register_team_for_tournament('55555555-5555-5555-5555-555555555555', '66666666-6666-6666-6666-666666666666') $$,
  'DUPLICATE_REGISTRATION: Team is already registered for this tournament',
  'Duplicate team registration is rejected'
);

-- Test 5: Player cannot assign themselves an admin role
SELECT throws_ok(
  $$ INSERT INTO public.user_roles (user_id, role) VALUES ('33333333-3333-3333-3333-333333333333', 'super_admin') $$,
  NULL,
  'Player cannot self-assign super_admin role'
);

-- Test 6: Player cannot modify site_settings
SELECT throws_ok(
  $$ UPDATE public.site_settings SET site_name = 'Hacked' WHERE singleton_key = 'default' $$,
  NULL,
  'Player cannot modify site_settings'
);

-- Test 7: Moderator cannot grant super_admin role
SELECT set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);
SELECT throws_ok(
  $$ INSERT INTO public.user_roles (user_id, role) VALUES ('44444444-4444-4444-4444-444444444444', 'super_admin') $$,
  NULL,
  'Moderator cannot grant admin roles'
);

-- Test 8: Super admin can configure private room credentials
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
SELECT lives_ok(
  $$ SELECT public.upsert_match_room_secret('77777777-7777-7777-7777-777777777777', 'ROOM999', 'PASS777', now() + interval '1 hour') $$,
  'Super admin can upsert match room credentials'
);

-- Test 9: Captain cannot view room credentials before approval & release time
SELECT set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);
SELECT throws_ok(
  $$ SELECT * FROM public.get_match_room_credentials('77777777-7777-7777-7777-777777777777') $$,
  NULL,
  'Unapproved player cannot view room credentials'
);

-- Test 10: Admin approves registration & assigns team to match, room still blocked before release_at
RESET ROLE;
UPDATE public.registrations SET status = 'approved' WHERE team_id = '66666666-6666-6666-6666-666666666666';
INSERT INTO public.match_teams (match_id, team_id) VALUES ('77777777-7777-7777-7777-777777777777', '66666666-6666-6666-6666-666666666666') ON CONFLICT DO NOTHING;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);
SELECT throws_ok(
  $$ SELECT * FROM public.get_match_room_credentials('77777777-7777-7777-7777-777777777777') $$,
  NULL,
  'Approved player cannot read room credentials before release_at'
);

-- Test 11: Once release_at passes, approved participant receives credentials
RESET ROLE;
UPDATE public.matches SET room_release_at = now() - interval '1 minute' WHERE id = '77777777-7777-7777-7777-777777777777';
UPDATE internal.match_room_secrets SET release_at = now() - interval '1 minute' WHERE match_id = '77777777-7777-7777-7777-777777777777';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);
SELECT is(
  (SELECT room_id FROM public.get_match_room_credentials('77777777-7777-7777-7777-777777777777')),
  'ROOM999',
  'Approved participant gets room credentials after release time'
);

-- Test 12: Outsider is still denied room credentials even after release time
SELECT set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', true);
SELECT throws_ok(
  $$ SELECT * FROM public.get_match_room_credentials('77777777-7777-7777-7777-777777777777') $$,
  'FORBIDDEN: You are not an approved participant in this match',
  'Non-participant outsider cannot access room credentials'
);

-- Test 13: Admin submits and corrects score, creating immutable history
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
SELECT lives_ok(
  $$ SELECT public.submit_or_correct_match_result('77777777-7777-7777-7777-777777777777', '66666666-6666-6666-6666-666666666666', 1, 5, 'Verified booyah') $$,
  'Admin can submit verified match result'
);

-- Test 14: Player cannot directly alter match_results
SELECT set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);
SELECT throws_ok(
  $$ UPDATE public.match_results SET kills = 99 WHERE team_id = '66666666-6666-6666-6666-666666666666' $$,
  NULL,
  'Player cannot directly modify verified match results'
);

SELECT * FROM finish();
ROLLBACK;
