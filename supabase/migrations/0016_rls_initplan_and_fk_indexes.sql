-- =============================================================================
-- File: supabase/migrations/0016_rls_initplan_and_fk_indexes.sql
-- Kya Kam Hai (Job): Migration 0016: Optimize RLS initplan evaluation, security_invoker view, and covering FK indexes Fixes Supabase Performance & Security Advisor lints:
-- Features Controlled: Withdrawal rules, multiples of 50 & paid transition checks, Dual-token ledger, 10k admin pool & atomic balance updates, Private room credential storage & scheduled release, Atomic seat booking, switch-seat & cancellation refunds (+1 more)
-- Tables: Core schema helpers/seed
-- Logic: DDL constraints & policies
-- Security/Perf: Indexes: idx_match_room_secrets_updated_by, idx_admin_activity_logs_admin_id, idx_announcements_created_by, idx_announcements_target_team_id (+34 more)
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- Migration 0016: Optimize RLS initplan evaluation, security_invoker view, and covering FK indexes
-- Fixes Supabase Performance & Security Advisor lints:
--   - 0010_security_definer_view on public.tournament_slot_counts
--   - 0003_auth_rls_initplan across 26 RLS policies in public
--   - 0001_unindexed_foreign_keys on public & internal foreign keys

-- 1. Switch tournament_slot_counts view to security_invoker
ALTER VIEW public.tournament_slot_counts SET (security_invoker = true);

-- 2. Wrap auth.uid() calls in (select auth.uid()) so Postgres evaluates once per query
ALTER POLICY match_tickets_select_own_or_admin ON public.match_tickets
  USING ((user_id = (SELECT auth.uid())) OR public.is_admin());

ALTER POLICY notifications_select_own ON public.notifications
  USING (user_id = (SELECT auth.uid()));

ALTER POLICY notifications_update_own_read ON public.notifications
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

ALTER POLICY profiles_insert_self ON public.profiles
  WITH CHECK (((SELECT auth.uid()) = id) AND (account_status = 'active'::text));

ALTER POLICY profiles_update_self ON public.profiles
  USING (((SELECT auth.uid()) = id) AND (account_status = 'active'::text))
  WITH CHECK (
    ((SELECT auth.uid()) = id)
    AND (account_status = (SELECT p.account_status FROM public.profiles p WHERE p.id = (SELECT auth.uid())))
  );

ALTER POLICY push_subscriptions_own ON public.push_subscriptions
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

ALTER POLICY referrals_select_own_or_admin ON public.referrals
  USING (
    (referrer_id = (SELECT auth.uid()))
    OR (referred_user_id = (SELECT auth.uid()))
    OR public.is_admin()
  );

ALTER POLICY registrations_insert_captain_only ON public.registrations
  WITH CHECK (
    (status = 'pending'::text)
    AND (EXISTS (
      SELECT 1 FROM public.teams t
      WHERE (t.id = registrations.team_id) AND (t.captain_id = (SELECT auth.uid()))
    ))
  );

ALTER POLICY registrations_select_public_approved_or_member_or_admin ON public.registrations
  USING (
    (status = 'approved'::text)
    OR public.is_admin()
    OR (EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE (tm.team_id = registrations.team_id) AND (tm.user_id = (SELECT auth.uid()))
    ))
  );

ALTER POLICY registrations_update_admin_or_captain_cancel ON public.registrations
  USING (
    public.has_role('super_admin'::text)
    OR public.has_role('tournament_manager'::text)
    OR (EXISTS (
      SELECT 1 FROM public.teams t
      WHERE (t.id = registrations.team_id) AND (t.captain_id = (SELECT auth.uid()))
    ))
  )
  WITH CHECK (
    public.has_role('super_admin'::text)
    OR public.has_role('tournament_manager'::text)
    OR (
      (status = 'cancelled'::text)
      AND (EXISTS (
        SELECT 1 FROM public.teams t
        WHERE (t.id = registrations.team_id) AND (t.captain_id = (SELECT auth.uid()))
      ))
    )
  );

ALTER POLICY result_disputes_insert_team_member ON public.result_disputes
  WITH CHECK (
    (submitted_by = (SELECT auth.uid()))
    AND public.is_account_active()
    AND (EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE (tm.team_id = result_disputes.team_id) AND (tm.user_id = (SELECT auth.uid()))
    ))
  );

ALTER POLICY result_disputes_select_member_or_admin ON public.result_disputes
  USING (
    public.is_admin()
    OR (submitted_by = (SELECT auth.uid()))
    OR (EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE (tm.team_id = result_disputes.team_id) AND (tm.user_id = (SELECT auth.uid()))
    ))
  );

ALTER POLICY support_conv_own_or_admin ON public.support_conversations
  USING ((user_id = (SELECT auth.uid())) OR public.is_admin())
  WITH CHECK ((user_id = (SELECT auth.uid())) OR public.is_admin());

ALTER POLICY support_msg_own_or_admin ON public.support_messages
  USING (
    public.is_admin()
    OR (EXISTS (
      SELECT 1 FROM public.support_conversations c
      WHERE (c.id = support_messages.conversation_id) AND (c.user_id = (SELECT auth.uid()))
    ))
  )
  WITH CHECK (
    public.is_admin()
    OR (EXISTS (
      SELECT 1 FROM public.support_conversations c
      WHERE (c.id = support_messages.conversation_id) AND (c.user_id = (SELECT auth.uid()))
    ))
  );

ALTER POLICY team_members_delete_captain_or_self_or_admin ON public.team_members
  USING (
    (user_id = (SELECT auth.uid()))
    OR (EXISTS (
      SELECT 1 FROM public.teams t
      WHERE (t.id = team_members.team_id) AND (t.captain_id = (SELECT auth.uid()))
    ))
    OR public.has_role('super_admin'::text)
    OR public.has_role('tournament_manager'::text)
  );

ALTER POLICY team_members_insert_captain_or_admin ON public.team_members
  WITH CHECK (
    (EXISTS (
      SELECT 1 FROM public.teams t
      WHERE (t.id = team_members.team_id)
        AND (t.captain_id = (SELECT auth.uid()))
        AND (t.tournament_id = team_members.tournament_id)
    ))
    OR public.has_role('super_admin'::text)
    OR public.has_role('tournament_manager'::text)
  );

ALTER POLICY team_members_update_captain_or_admin ON public.team_members
  USING (
    (EXISTS (
      SELECT 1 FROM public.teams t
      WHERE (t.id = team_members.team_id) AND (t.captain_id = (SELECT auth.uid()))
    ))
    OR public.has_role('super_admin'::text)
    OR public.has_role('tournament_manager'::text)
  );

ALTER POLICY teams_delete_captain_or_admin ON public.teams
  USING (
    (
      ((SELECT auth.uid()) = captain_id)
      AND (NOT (EXISTS (
        SELECT 1 FROM public.registrations r
        WHERE (r.team_id = teams.id) AND (r.status = ANY (ARRAY['pending'::text, 'approved'::text]))
      )))
    )
    OR public.has_role('super_admin'::text)
    OR public.has_role('tournament_manager'::text)
  );

ALTER POLICY teams_insert_captain ON public.teams
  WITH CHECK (
    ((SELECT auth.uid()) = captain_id)
    AND public.is_account_active()
    AND (roster_unlocked_by_admin = false)
  );

ALTER POLICY teams_update_captain_or_admin ON public.teams
  USING (
    (((SELECT auth.uid()) = captain_id) AND public.is_account_active())
    OR public.has_role('super_admin'::text)
    OR public.has_role('tournament_manager'::text)
  )
  WITH CHECK (
    public.has_role('super_admin'::text)
    OR public.has_role('tournament_manager'::text)
    OR (
      ((SELECT auth.uid()) = captain_id)
      AND (roster_unlocked_by_admin = (SELECT t.roster_unlocked_by_admin FROM public.teams t WHERE t.id = teams.id))
    )
  );

ALTER POLICY token_transactions_select_own_or_admin ON public.token_transactions
  USING ((user_id = (SELECT auth.uid())) OR public.is_admin());

ALTER POLICY token_wallets_select_own_or_admin ON public.token_wallets
  USING ((user_id = (SELECT auth.uid())) OR public.is_admin());

ALTER POLICY user_access_codes_select_own ON public.user_access_codes
  USING ((user_id = (SELECT auth.uid())) OR public.is_admin());

ALTER POLICY user_roles_select_self_or_admin ON public.user_roles
  USING ((user_id = (SELECT auth.uid())) OR public.is_admin());

ALTER POLICY wallet_topups_select_own_or_admin ON public.wallet_topup_requests
  USING ((user_id = (SELECT auth.uid())) OR public.is_admin());

ALTER POLICY withdrawal_requests_select_own_or_admin ON public.withdrawal_requests
  USING ((user_id = (SELECT auth.uid())) OR public.is_admin());

-- 3. Add covering indexes for unindexed foreign keys
CREATE INDEX IF NOT EXISTS idx_match_room_secrets_updated_by ON internal.match_room_secrets (updated_by);
CREATE INDEX IF NOT EXISTS idx_admin_activity_logs_admin_id ON public.admin_activity_logs (admin_id);
CREATE INDEX IF NOT EXISTS idx_announcements_created_by ON public.announcements (created_by);
CREATE INDEX IF NOT EXISTS idx_announcements_target_team_id ON public.announcements (target_team_id);
CREATE INDEX IF NOT EXISTS idx_announcements_tournament_id ON public.announcements (tournament_id);
CREATE INDEX IF NOT EXISTS idx_email_payment_logs_reg_id ON public.email_payment_logs (matched_registration_id);
CREATE INDEX IF NOT EXISTS idx_email_payment_logs_topup_id ON public.email_payment_logs (matched_topup_id);
CREATE INDEX IF NOT EXISTS idx_email_payment_logs_processed_by ON public.email_payment_logs (processed_by);
CREATE INDEX IF NOT EXISTS idx_match_result_history_changed_by ON public.match_result_history (changed_by);
CREATE INDEX IF NOT EXISTS idx_match_result_history_match_id ON public.match_result_history (match_id);
CREATE INDEX IF NOT EXISTS idx_match_result_history_team_id ON public.match_result_history (team_id);
CREATE INDEX IF NOT EXISTS idx_match_results_verified_by ON public.match_results (verified_by);
CREATE INDEX IF NOT EXISTS idx_match_tickets_match_id ON public.match_tickets (match_id);
CREATE INDEX IF NOT EXISTS idx_match_tickets_team_id ON public.match_tickets (team_id);
CREATE INDEX IF NOT EXISTS idx_match_tickets_tournament_id ON public.match_tickets (tournament_id);
CREATE INDEX IF NOT EXISTS idx_media_assets_uploaded_by ON public.media_assets (uploaded_by);
CREATE INDEX IF NOT EXISTS idx_profiles_referred_by ON public.profiles (referred_by);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_id ON public.push_subscriptions (user_id);
CREATE INDEX IF NOT EXISTS idx_registrations_approved_by ON public.registrations (approved_by);
CREATE INDEX IF NOT EXISTS idx_registrations_payment_verified_by ON public.registrations (payment_verified_by);
CREATE INDEX IF NOT EXISTS idx_result_disputes_assigned_admin ON public.result_disputes (assigned_admin);
CREATE INDEX IF NOT EXISTS idx_result_disputes_match_id ON public.result_disputes (match_id);
CREATE INDEX IF NOT EXISTS idx_result_disputes_submitted_by ON public.result_disputes (submitted_by);
CREATE INDEX IF NOT EXISTS idx_site_settings_updated_by ON public.site_settings (updated_by);
CREATE INDEX IF NOT EXISTS idx_support_messages_sender_id ON public.support_messages (sender_id);
CREATE INDEX IF NOT EXISTS idx_token_transactions_created_by ON public.token_transactions (created_by);
CREATE INDEX IF NOT EXISTS idx_token_transactions_match_id ON public.token_transactions (match_id);
CREATE INDEX IF NOT EXISTS idx_token_transactions_payment_order_id ON public.token_transactions (payment_order_id);
CREATE INDEX IF NOT EXISTS idx_token_transactions_registration_id ON public.token_transactions (registration_id);
CREATE INDEX IF NOT EXISTS idx_token_transactions_tournament_id ON public.token_transactions (tournament_id);
CREATE INDEX IF NOT EXISTS idx_token_transactions_withdrawal_id ON public.token_transactions (withdrawal_request_id);
CREATE INDEX IF NOT EXISTS idx_tournaments_created_by ON public.tournaments (created_by);
CREATE INDEX IF NOT EXISTS idx_user_access_codes_user_id ON public.user_access_codes (user_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_granted_by ON public.user_roles (granted_by);
CREATE INDEX IF NOT EXISTS idx_wallet_audit_logs_actor_id ON public.wallet_audit_logs (actor_id);
CREATE INDEX IF NOT EXISTS idx_wallet_topup_requests_processed_by ON public.wallet_topup_requests (processed_by);
CREATE INDEX IF NOT EXISTS idx_withdrawal_requests_approval_actor ON public.withdrawal_requests (approval_actor_id);
CREATE INDEX IF NOT EXISTS idx_withdrawal_requests_processed_by ON public.withdrawal_requests (processed_by);
