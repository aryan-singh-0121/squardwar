-- =============================================================================
-- File: supabase/migrations/0017_security_and_rls_hardening.sql
-- Kya Kam Hai (Job): Migration 0017: Database security hardening, schema cleanup, and single-permissive RLS refactor Fixes:
-- Features Controlled: Schema objects, access policies & DB constraints
-- Tables: Core schema helpers/seed
-- Logic: DDL constraints & policies
-- Security/Perf: RLS policies: announcements_insert_admin, announcements_update_admin, announcements_delete_admin, match_results_insert_admin (+18 more)
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- Migration 0017: Database security hardening, schema cleanup, and single-permissive RLS refactor
-- Fixes:
--   - 0014_extension_in_public (moves pg_trgm out of public -> extensions)
--   - 0006_multiple_permissive_policies (splits FOR ALL write policies & merges profiles UPDATE)
--   - Revokes unnecessary public/anon/authenticated EXECUTE on trigger & vault RPCs

-- 1. Move pg_trgm extension to extensions schema
CREATE SCHEMA IF NOT EXISTS extensions;
ALTER EXTENSION pg_trgm SET SCHEMA extensions;

-- 2. Lock down SECURITY DEFINER trigger functions & internal admin vault RPC
REVOKE ALL ON FUNCTION public.enforce_roster_lock() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.grant_new_user_wallet_bonus() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_financial_ledger_mutation() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.verify_ffadmin_db_login(text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_ffadmin_db_login(text, text, text, text) TO service_role;

-- 3. Eliminate multiple permissive SELECT/UPDATE policies on public tables
-- 3a. announcements
DROP POLICY IF EXISTS announcements_write_admin ON public.announcements;
CREATE POLICY announcements_insert_admin ON public.announcements
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text) OR public.has_role('moderator'::text));
CREATE POLICY announcements_update_admin ON public.announcements
  FOR UPDATE TO authenticated
  USING (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text) OR public.has_role('moderator'::text))
  WITH CHECK (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text) OR public.has_role('moderator'::text));
CREATE POLICY announcements_delete_admin ON public.announcements
  FOR DELETE TO authenticated
  USING (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text) OR public.has_role('moderator'::text));

-- 3b. match_results
DROP POLICY IF EXISTS match_results_write_admin ON public.match_results;
CREATE POLICY match_results_insert_admin ON public.match_results
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text));
CREATE POLICY match_results_update_admin ON public.match_results
  FOR UPDATE TO authenticated
  USING (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text))
  WITH CHECK (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text));
CREATE POLICY match_results_delete_admin ON public.match_results
  FOR DELETE TO authenticated
  USING (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text));

-- 3c. match_teams
DROP POLICY IF EXISTS match_teams_write_admin ON public.match_teams;
CREATE POLICY match_teams_insert_admin ON public.match_teams
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text));
CREATE POLICY match_teams_update_admin ON public.match_teams
  FOR UPDATE TO authenticated
  USING (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text))
  WITH CHECK (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text));
CREATE POLICY match_teams_delete_admin ON public.match_teams
  FOR DELETE TO authenticated
  USING (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text));

-- 3d. match_tickets
DROP POLICY IF EXISTS match_tickets_write_admin ON public.match_tickets;
CREATE POLICY match_tickets_insert_admin ON public.match_tickets
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text));
CREATE POLICY match_tickets_update_admin ON public.match_tickets
  FOR UPDATE TO authenticated
  USING (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text))
  WITH CHECK (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text));
CREATE POLICY match_tickets_delete_admin ON public.match_tickets
  FOR DELETE TO authenticated
  USING (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text));

-- 3e. media_assets
DROP POLICY IF EXISTS media_assets_write_admin ON public.media_assets;
CREATE POLICY media_assets_insert_admin ON public.media_assets
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text));
CREATE POLICY media_assets_update_admin ON public.media_assets
  FOR UPDATE TO authenticated
  USING (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text))
  WITH CHECK (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text));
CREATE POLICY media_assets_delete_admin ON public.media_assets
  FOR DELETE TO authenticated
  USING (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text));

-- 3f. scoring_rules
DROP POLICY IF EXISTS scoring_rules_write_admin ON public.scoring_rules;
CREATE POLICY scoring_rules_insert_admin ON public.scoring_rules
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text));
CREATE POLICY scoring_rules_update_admin ON public.scoring_rules
  FOR UPDATE TO authenticated
  USING (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text))
  WITH CHECK (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text));
CREATE POLICY scoring_rules_delete_admin ON public.scoring_rules
  FOR DELETE TO authenticated
  USING (public.has_role('super_admin'::text) OR public.has_role('tournament_manager'::text));

-- 3g. site_settings
DROP POLICY IF EXISTS site_settings_write_super_admin ON public.site_settings;
CREATE POLICY site_settings_insert_super_admin ON public.site_settings
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role('super_admin'::text));
CREATE POLICY site_settings_update_super_admin ON public.site_settings
  FOR UPDATE TO authenticated
  USING (public.has_role('super_admin'::text))
  WITH CHECK (public.has_role('super_admin'::text));
CREATE POLICY site_settings_delete_super_admin ON public.site_settings
  FOR DELETE TO authenticated
  USING (public.has_role('super_admin'::text));

-- 3h. profiles (merge profiles_update_admin + profiles_update_self)
DROP POLICY IF EXISTS profiles_update_admin ON public.profiles;
DROP POLICY IF EXISTS profiles_update_self ON public.profiles;
CREATE POLICY profiles_update_self_or_admin ON public.profiles
  FOR UPDATE TO authenticated
  USING (
    public.has_role('super_admin'::text)
    OR public.has_role('moderator'::text)
    OR (((SELECT auth.uid()) = id) AND (account_status = 'active'::text))
  )
  WITH CHECK (
    public.has_role('super_admin'::text)
    OR public.has_role('moderator'::text)
    OR (
      ((SELECT auth.uid()) = id)
      AND (account_status = (SELECT p.account_status FROM public.profiles p WHERE p.id = (SELECT auth.uid())))
    )
  );
