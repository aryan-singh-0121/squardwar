-- =============================================================================
-- File: supabase/migrations/0004_rls_and_storage.sql
-- Kya Kam Hai (Job): ArenaX Migration 0004: Row-Level Security Policies & Storage Buckets Enable RLS on every public table
-- Features Controlled: Private room credential storage & scheduled release, Atomic seat booking, switch-seat & cancellation refunds
-- Tables: Alters public.profiles, public.user_roles, public.tournaments, public.teams, public.team_members (+14 more)
-- Logic: DDL constraints & policies
-- Security/Perf: RLS policies: profiles_select_public, profiles_insert_self, profiles_update_self, profiles_update_admin (+57 more)
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- ArenaX Migration 0004: Row-Level Security Policies & Storage Buckets

-- Enable RLS on every public table
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scoring_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_result_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.result_disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE internal.match_room_secrets ENABLE ROW LEVEL SECURITY;

-- 1. PROFILES
CREATE POLICY profiles_select_public ON public.profiles
  FOR SELECT USING (true);

CREATE POLICY profiles_insert_self ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = id AND account_status = 'active');

CREATE POLICY profiles_update_self ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id AND account_status = 'active')
  WITH CHECK (
    auth.uid() = id
    AND account_status = (SELECT p.account_status FROM public.profiles p WHERE p.id = auth.uid())
  );

CREATE POLICY profiles_update_admin ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.has_role('super_admin') OR public.has_role('moderator'))
  WITH CHECK (public.has_role('super_admin') OR public.has_role('moderator'));

-- 2. USER ROLES (Only Super Admin can manage roles; admins can view)
CREATE POLICY user_roles_select_self_or_admin ON public.user_roles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

CREATE POLICY user_roles_insert_super_admin ON public.user_roles
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role('super_admin'));

CREATE POLICY user_roles_update_super_admin ON public.user_roles
  FOR UPDATE TO authenticated
  USING (public.has_role('super_admin'))
  WITH CHECK (public.has_role('super_admin'));

CREATE POLICY user_roles_delete_super_admin ON public.user_roles
  FOR DELETE TO authenticated
  USING (public.has_role('super_admin'));

-- 3. TOURNAMENTS
CREATE POLICY tournaments_select_public_or_admin ON public.tournaments
  FOR SELECT USING (status <> 'draft' OR public.is_admin());

CREATE POLICY tournaments_insert_manager ON public.tournaments
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role('super_admin') OR public.has_role('tournament_manager'));

CREATE POLICY tournaments_update_manager ON public.tournaments
  FOR UPDATE TO authenticated
  USING (public.has_role('super_admin') OR public.has_role('tournament_manager'))
  WITH CHECK (public.has_role('super_admin') OR public.has_role('tournament_manager'));

CREATE POLICY tournaments_delete_manager_draft ON public.tournaments
  FOR DELETE TO authenticated
  USING (
    (public.has_role('super_admin') OR public.has_role('tournament_manager'))
    AND status = 'draft'
  );

-- 4. TEAMS
CREATE POLICY teams_select_public ON public.teams
  FOR SELECT USING (true);

CREATE POLICY teams_insert_captain ON public.teams
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = captain_id
    AND public.is_account_active()
    AND roster_unlocked_by_admin = false
  );

CREATE POLICY teams_update_captain_or_admin ON public.teams
  FOR UPDATE TO authenticated
  USING (
    (auth.uid() = captain_id AND public.is_account_active())
    OR public.has_role('super_admin')
    OR public.has_role('tournament_manager')
  )
  WITH CHECK (
    public.has_role('super_admin')
    OR public.has_role('tournament_manager')
    OR (auth.uid() = captain_id AND roster_unlocked_by_admin = (SELECT t.roster_unlocked_by_admin FROM public.teams t WHERE t.id = teams.id))
  );

CREATE POLICY teams_delete_captain_or_admin ON public.teams
  FOR DELETE TO authenticated
  USING (
    (auth.uid() = captain_id AND NOT EXISTS (
      SELECT 1 FROM public.registrations r WHERE r.team_id = teams.id AND r.status IN ('pending', 'approved')
    ))
    OR public.has_role('super_admin')
    OR public.has_role('tournament_manager')
  );

-- 5. TEAM MEMBERS
CREATE POLICY team_members_select_public ON public.team_members
  FOR SELECT USING (true);

CREATE POLICY team_members_insert_captain_or_admin ON public.team_members
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.teams t
      WHERE t.id = team_members.team_id AND t.captain_id = auth.uid() AND t.tournament_id = team_members.tournament_id
    )
    OR public.has_role('super_admin')
    OR public.has_role('tournament_manager')
  );

CREATE POLICY team_members_update_captain_or_admin ON public.team_members
  FOR UPDATE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.teams t WHERE t.id = team_members.team_id AND t.captain_id = auth.uid())
    OR public.has_role('super_admin')
    OR public.has_role('tournament_manager')
  );

CREATE POLICY team_members_delete_captain_or_self_or_admin ON public.team_members
  FOR DELETE TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.teams t WHERE t.id = team_members.team_id AND t.captain_id = auth.uid())
    OR public.has_role('super_admin')
    OR public.has_role('tournament_manager')
  );

-- 6. REGISTRATIONS (inserts normally go via register_team_for_tournament RPC)
CREATE POLICY registrations_select_public_approved_or_member_or_admin ON public.registrations
  FOR SELECT USING (
    status = 'approved'
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.team_id = registrations.team_id AND tm.user_id = auth.uid()
    )
  );

CREATE POLICY registrations_insert_captain_only ON public.registrations
  FOR INSERT TO authenticated
  WITH CHECK (
    status = 'pending'
    AND EXISTS (
      SELECT 1 FROM public.teams t WHERE t.id = registrations.team_id AND t.captain_id = auth.uid()
    )
  );

CREATE POLICY registrations_update_admin_or_captain_cancel ON public.registrations
  FOR UPDATE TO authenticated
  USING (
    public.has_role('super_admin')
    OR public.has_role('tournament_manager')
    OR EXISTS (SELECT 1 FROM public.teams t WHERE t.id = registrations.team_id AND t.captain_id = auth.uid())
  )
  WITH CHECK (
    public.has_role('super_admin')
    OR public.has_role('tournament_manager')
    OR (
      status = 'cancelled'
      AND EXISTS (SELECT 1 FROM public.teams t WHERE t.id = registrations.team_id AND t.captain_id = auth.uid())
    )
  );

CREATE POLICY registrations_delete_admin ON public.registrations
  FOR DELETE TO authenticated
  USING (public.has_role('super_admin'));

-- 7. MATCHES
CREATE POLICY matches_select_public ON public.matches
  FOR SELECT USING (true);

CREATE POLICY matches_insert_admin ON public.matches
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role('super_admin') OR public.has_role('tournament_manager'));

CREATE POLICY matches_update_admin ON public.matches
  FOR UPDATE TO authenticated
  USING (public.has_role('super_admin') OR public.has_role('tournament_manager'))
  WITH CHECK (public.has_role('super_admin') OR public.has_role('tournament_manager'));

CREATE POLICY matches_delete_admin ON public.matches
  FOR DELETE TO authenticated
  USING (public.has_role('super_admin') OR public.has_role('tournament_manager'));

-- 8. MATCH TEAMS
CREATE POLICY match_teams_select_public ON public.match_teams
  FOR SELECT USING (true);

CREATE POLICY match_teams_write_admin ON public.match_teams
  FOR ALL TO authenticated
  USING (public.has_role('super_admin') OR public.has_role('tournament_manager'))
  WITH CHECK (public.has_role('super_admin') OR public.has_role('tournament_manager'));

-- 9. SCORING RULES
CREATE POLICY scoring_rules_select_public ON public.scoring_rules
  FOR SELECT USING (true);

CREATE POLICY scoring_rules_write_admin ON public.scoring_rules
  FOR ALL TO authenticated
  USING (public.has_role('super_admin') OR public.has_role('tournament_manager'))
  WITH CHECK (public.has_role('super_admin') OR public.has_role('tournament_manager'));

-- 10. MATCH RESULTS & HISTORY
CREATE POLICY match_results_select_public_verified_or_admin ON public.match_results
  FOR SELECT USING (verification_status IN ('verified', 'corrected') OR public.is_admin());

CREATE POLICY match_results_write_admin ON public.match_results
  FOR ALL TO authenticated
  USING (public.has_role('super_admin') OR public.has_role('tournament_manager'))
  WITH CHECK (public.has_role('super_admin') OR public.has_role('tournament_manager'));

CREATE POLICY match_result_history_select_public ON public.match_result_history
  FOR SELECT USING (true);

CREATE POLICY match_result_history_insert_admin ON public.match_result_history
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role('super_admin') OR public.has_role('tournament_manager'));

-- 11. ANNOUNCEMENTS
CREATE POLICY announcements_select_published_or_admin ON public.announcements
  FOR SELECT USING (
    (is_published = true AND publish_at <= now())
    OR public.is_admin()
  );

CREATE POLICY announcements_write_admin ON public.announcements
  FOR ALL TO authenticated
  USING (public.has_role('super_admin') OR public.has_role('tournament_manager') OR public.has_role('moderator'))
  WITH CHECK (public.has_role('super_admin') OR public.has_role('tournament_manager') OR public.has_role('moderator'));

-- 12. NOTIFICATIONS
CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY notifications_update_own_read ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY notifications_insert_admin ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

-- 13. RESULT DISPUTES (private to team members & admins)
CREATE POLICY result_disputes_select_member_or_admin ON public.result_disputes
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR submitted_by = auth.uid()
    OR EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.team_id = result_disputes.team_id AND tm.user_id = auth.uid())
  );

CREATE POLICY result_disputes_insert_team_member ON public.result_disputes
  FOR INSERT TO authenticated
  WITH CHECK (
    submitted_by = auth.uid()
    AND public.is_account_active()
    AND EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.team_id = result_disputes.team_id AND tm.user_id = auth.uid())
  );

CREATE POLICY result_disputes_update_admin ON public.result_disputes
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 14. SITE SETTINGS (Public read, Super Admin write only)
CREATE POLICY site_settings_select_public ON public.site_settings
  FOR SELECT USING (true);

CREATE POLICY site_settings_write_super_admin ON public.site_settings
  FOR ALL TO authenticated
  USING (public.has_role('super_admin'))
  WITH CHECK (public.has_role('super_admin'));

-- 15. MEDIA ASSETS
CREATE POLICY media_assets_select_public ON public.media_assets
  FOR SELECT USING (true);

CREATE POLICY media_assets_write_admin ON public.media_assets
  FOR ALL TO authenticated
  USING (public.has_role('super_admin') OR public.has_role('tournament_manager'))
  WITH CHECK (public.has_role('super_admin') OR public.has_role('tournament_manager'));

-- 16. ADMIN ACTIVITY LOGS
CREATE POLICY admin_activity_logs_select_admin ON public.admin_activity_logs
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY admin_activity_logs_insert_admin ON public.admin_activity_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

-- 17. PUSH SUBSCRIPTIONS
CREATE POLICY push_subscriptions_own ON public.push_subscriptions
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- =========================================================
-- STORAGE BUCKETS & POLICIES
-- =========================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('avatars', 'avatars', true, 2097152, ARRAY['image/png', 'image/jpeg', 'image/webp']),
  ('tournament-banners', 'tournament-banners', true, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp']),
  ('team-logos', 'team-logos', true, 2097152, ARRAY['image/png', 'image/jpeg', 'image/webp']),
  ('homepage-media', 'homepage-media', true, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']),
  ('dispute-evidence', 'dispute-evidence', false, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

-- Avatars: public read, user owns folder `{user_id}/*`
CREATE POLICY storage_avatars_select ON storage.objects
  FOR SELECT USING (bucket_id = 'avatars');

CREATE POLICY storage_avatars_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY storage_avatars_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY storage_avatars_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

-- Team logos: public read, authenticated upload into `{user_id}/*`
CREATE POLICY storage_team_logos_select ON storage.objects
  FOR SELECT USING (bucket_id = 'team-logos');

CREATE POLICY storage_team_logos_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'team-logos' AND (storage.foldername(name))[1] = auth.uid()::text);

-- Tournament banners & homepage media: public read, admin write
CREATE POLICY storage_public_media_select ON storage.objects
  FOR SELECT USING (bucket_id IN ('tournament-banners', 'homepage-media'));

CREATE POLICY storage_public_media_admin_write ON storage.objects
  FOR ALL TO authenticated
  USING (
    bucket_id IN ('tournament-banners', 'homepage-media')
    AND (public.has_role('super_admin') OR public.has_role('tournament_manager'))
  )
  WITH CHECK (
    bucket_id IN ('tournament-banners', 'homepage-media')
    AND (public.has_role('super_admin') OR public.has_role('tournament_manager'))
  );

-- Dispute evidence: PRIVATE bucket — only uploader/team members or admins can read; uploader writes to `{user_id}/*`
CREATE POLICY storage_dispute_evidence_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'dispute-evidence'
    AND (
      public.is_admin()
      OR (storage.foldername(name))[1] = auth.uid()::text
    )
  );

CREATE POLICY storage_dispute_evidence_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'dispute-evidence'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
