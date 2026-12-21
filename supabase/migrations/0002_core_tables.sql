-- =============================================================================
-- File: supabase/migrations/0002_core_tables.sql
-- Kya Kam Hai (Job): ArenaX Migration 0002: Core Tables, Constraints, Triggers & Indexes CREATE OR REPLACE FUNCTION public.set_updated_at()
-- Features Controlled: Free Fire UID lock & profile identity columns, Private room credential storage & scheduled release, Atomic seat booking, switch-seat & cancellation refunds
-- Tables: Creates public.profiles, public.user_roles, public.tournaments, public.teams, public.team_members (+14 more)
-- Logic: RPCs/Functions: public.set_updated_at
-- Security/Perf: Indexes: idx_profiles_freefire_uid_unique, idx_profiles_username_trgm, idx_profiles_full_name_trgm, idx_user_roles_user_id (+21 more)
-- Engine: Supabase PostgreSQL (PL/pgSQL + RLS)
-- =============================================================================

-- ArenaX Migration 0002: Core Tables, Constraints, Triggers & Indexes

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. Profiles (Auth email/phone managed strictly in auth.users)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT UNIQUE NOT NULL CHECK (char_length(username) BETWEEN 3 AND 32 AND username ~ '^[a-zA-Z0-9_]+$'),
  full_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  freefire_uid TEXT CHECK (freefire_uid IS NULL OR freefire_uid = '' OR freefire_uid ~ '^[0-9]{6,15}$'),
  game_nickname TEXT CHECK (game_nickname IS NULL OR char_length(game_nickname) <= 40),
  preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'hi')),
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'suspended', 'banned')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX idx_profiles_freefire_uid_unique
  ON public.profiles (freefire_uid)
  WHERE freefire_uid IS NOT NULL AND freefire_uid <> '';

CREATE INDEX idx_profiles_username_trgm ON public.profiles USING gin (username gin_trgm_ops);
CREATE INDEX idx_profiles_full_name_trgm ON public.profiles USING gin (full_name gin_trgm_ops);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. User Roles (never stored in editable auth user_metadata)
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('super_admin', 'tournament_manager', 'moderator')),
  granted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

CREATE INDEX idx_user_roles_user_id ON public.user_roles (user_id);

-- 3. Tournaments
CREATE TABLE public.tournaments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL CHECK (slug ~ '^[a-z0-9-]+$'),
  title_en TEXT NOT NULL CHECK (char_length(title_en) BETWEEN 3 AND 160),
  title_hi TEXT NOT NULL CHECK (char_length(title_hi) BETWEEN 3 AND 160),
  description_en TEXT NOT NULL DEFAULT '',
  description_hi TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL CHECK (mode IN ('solo', 'duo', 'squad')),
  game_mode TEXT NOT NULL CHECK (game_mode IN ('battle_royale', 'clash_squad')),
  map TEXT NOT NULL DEFAULT 'Bermuda',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'published', 'registration_open', 'registration_closed', 'live', 'completed', 'cancelled')
  ),
  maximum_slots INTEGER NOT NULL CHECK (maximum_slots > 0 AND maximum_slots <= 1000),
  registration_start TIMESTAMPTZ NOT NULL,
  registration_end TIMESTAMPTZ NOT NULL,
  roster_lock_at TIMESTAMPTZ,
  start_at TIMESTAMPTZ NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  banner_url TEXT,
  rules_en TEXT NOT NULL DEFAULT '',
  rules_hi TEXT NOT NULL DEFAULT '',
  reward_description_en TEXT NOT NULL DEFAULT '',
  reward_description_hi TEXT NOT NULL DEFAULT '',
  is_featured BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_tournament_reg_window CHECK (registration_end >= registration_start)
);

CREATE INDEX idx_tournaments_status ON public.tournaments (status);
CREATE INDEX idx_tournaments_start_at ON public.tournaments (start_at DESC);
CREATE INDEX idx_tournaments_mode_game ON public.tournaments (mode, game_mode);

CREATE TRIGGER trg_tournaments_updated_at
  BEFORE UPDATE ON public.tournaments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Teams
CREATE TABLE public.teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  team_name TEXT NOT NULL CHECK (char_length(team_name) BETWEEN 2 AND 48),
  team_tag TEXT NOT NULL DEFAULT '' CHECK (char_length(team_tag) <= 8),
  captain_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  logo_url TEXT,
  roster_unlocked_by_admin BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tournament_id, team_name)
);

CREATE INDEX idx_teams_tournament_id ON public.teams (tournament_id);
CREATE INDEX idx_teams_captain_id ON public.teams (captain_id);

-- 5. Team Members (unique tournament_id + user_id prevents multi-team participation)
CREATE TABLE public.team_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('captain', 'member')),
  freefire_uid_snapshot TEXT NOT NULL CHECK (freefire_uid_snapshot ~ '^[0-9]{6,15}$'),
  game_nickname_snapshot TEXT NOT NULL CHECK (char_length(game_nickname_snapshot) BETWEEN 1 AND 40),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tournament_id, user_id),
  UNIQUE (team_id, user_id)
);

CREATE INDEX idx_team_members_team_id ON public.team_members (team_id);
CREATE INDEX idx_team_members_user_id ON public.team_members (user_id);

-- 6. Registrations
CREATE TABLE public.registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at TIMESTAMPTZ,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  rejection_reason TEXT,
  UNIQUE (tournament_id, team_id)
);

CREATE INDEX idx_registrations_tournament_status ON public.registrations (tournament_id, status);
CREATE INDEX idx_registrations_team_id ON public.registrations (team_id);

-- 7. Matches
CREATE TABLE public.matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  match_number INTEGER NOT NULL CHECK (match_number > 0),
  map TEXT NOT NULL DEFAULT 'Bermuda',
  scheduled_at TIMESTAMPTZ NOT NULL,
  room_release_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (
    status IN ('scheduled', 'room_released', 'live', 'completed', 'cancelled')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tournament_id, match_number)
);

CREATE INDEX idx_matches_tournament_id ON public.matches (tournament_id);
CREATE INDEX idx_matches_scheduled_at ON public.matches (scheduled_at);

-- 8. Private Match Room Secrets (strictly in internal non-exposed schema)
CREATE TABLE internal.match_room_secrets (
  match_id UUID PRIMARY KEY REFERENCES public.matches(id) ON DELETE CASCADE,
  room_id TEXT NOT NULL CHECK (char_length(room_id) BETWEEN 1 AND 64),
  room_password TEXT NOT NULL CHECK (char_length(room_password) BETWEEN 1 AND 64),
  release_at TIMESTAMPTZ NOT NULL,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_match_room_secrets_updated_at
  BEFORE UPDATE ON internal.match_room_secrets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 9. Match Teams
CREATE TABLE public.match_teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (match_id, team_id)
);

CREATE INDEX idx_match_teams_match_id ON public.match_teams (match_id);
CREATE INDEX idx_match_teams_team_id ON public.match_teams (team_id);

-- 10. Scoring Rules (configurable per tournament)
CREATE TABLE public.scoring_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID UNIQUE NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  kill_point_value NUMERIC(6,2) NOT NULL DEFAULT 1.00 CHECK (kill_point_value >= 0),
  placement_points JSONB NOT NULL DEFAULT '{"1": 12, "2": 9, "3": 8, "4": 7, "5": 6, "6": 5, "7": 4, "8": 3, "9": 2, "10": 1, "11": 0, "12": 0}'::jsonb,
  tie_break_rules JSONB NOT NULL DEFAULT '["total_points", "placement_points", "kills", "best_placement"]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_scoring_rules_updated_at
  BEFORE UPDATE ON public.scoring_rules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 11. Match Results
CREATE TABLE public.match_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  placement INTEGER NOT NULL CHECK (placement > 0 AND placement <= 100),
  kills INTEGER NOT NULL DEFAULT 0 CHECK (kills >= 0 AND kills <= 200),
  placement_points NUMERIC(8,2) NOT NULL DEFAULT 0,
  kill_points NUMERIC(8,2) NOT NULL DEFAULT 0,
  total_points NUMERIC(8,2) NOT NULL DEFAULT 0,
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (
    verification_status IN ('pending', 'verified', 'corrected')
  ),
  verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (match_id, team_id)
);

CREATE INDEX idx_match_results_match_id ON public.match_results (match_id);
CREATE INDEX idx_match_results_team_id ON public.match_results (team_id);

CREATE TRIGGER trg_match_results_updated_at
  BEFORE UPDATE ON public.match_results
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 12. Immutable Match Result History
CREATE TABLE public.match_result_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_result_id UUID NOT NULL REFERENCES public.match_results(id) ON DELETE CASCADE,
  match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  previous_placement INTEGER,
  previous_kills INTEGER,
  previous_total_points NUMERIC(8,2),
  new_placement INTEGER NOT NULL,
  new_kills INTEGER NOT NULL,
  new_total_points NUMERIC(8,2) NOT NULL,
  changed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reason TEXT NOT NULL CHECK (char_length(trim(reason)) >= 3),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_match_result_history_result_id ON public.match_result_history (match_result_id);

-- 13. Announcements
CREATE TABLE public.announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title_en TEXT NOT NULL CHECK (char_length(title_en) BETWEEN 2 AND 160),
  title_hi TEXT NOT NULL CHECK (char_length(title_hi) BETWEEN 2 AND 160),
  content_en TEXT NOT NULL,
  content_hi TEXT NOT NULL,
  tournament_id UUID REFERENCES public.tournaments(id) ON DELETE CASCADE,
  target_team_id UUID REFERENCES public.teams(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL DEFAULT 'global' CHECK (target_type IN ('global', 'tournament', 'team')),
  is_published BOOLEAN NOT NULL DEFAULT false,
  publish_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_announcements_published ON public.announcements (is_published, publish_at DESC);

CREATE TRIGGER trg_announcements_updated_at
  BEFORE UPDATE ON public.announcements
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 14. Notifications
CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (
    type IN (
      'registration_received',
      'registration_approved',
      'registration_rejected',
      'schedule_changed',
      'match_reminder',
      'room_released',
      'result_published',
      'dispute_updated',
      'tournament_cancelled',
      'announcement'
    )
  ),
  title_en TEXT NOT NULL,
  title_hi TEXT NOT NULL,
  message_en TEXT NOT NULL,
  message_hi TEXT NOT NULL,
  reference_id UUID,
  dedupe_key TEXT UNIQUE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_notifications_user_unread ON public.notifications (user_id, read_at, created_at DESC);

-- 15. Result Disputes
CREATE TABLE public.result_disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  submitted_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (
    category IN ('score_mismatch', 'wrong_placement', 'wrong_kills', 'rule_violation', 'technical_issue', 'other')
  ),
  description TEXT NOT NULL CHECK (char_length(trim(description)) >= 10),
  evidence_path TEXT,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (
    status IN ('submitted', 'under_review', 'accepted', 'rejected', 'resolved')
  ),
  assigned_admin UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolution TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX idx_result_disputes_status ON public.result_disputes (status, created_at DESC);
CREATE INDEX idx_result_disputes_team_id ON public.result_disputes (team_id);

-- 16. Site Settings (CMS with draft & published configs)
CREATE TABLE public.site_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  singleton_key TEXT UNIQUE NOT NULL DEFAULT 'default' CHECK (singleton_key = 'default'),
  site_name TEXT NOT NULL DEFAULT 'ArenaX',
  logo_url TEXT,
  favicon_url TEXT,
  theme_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  homepage_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  footer_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  contact_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  social_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  draft_config JSONB,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_site_settings_updated_at
  BEFORE UPDATE ON public.site_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 17. Media Assets
CREATE TABLE public.media_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_path TEXT NOT NULL,
  bucket_name TEXT NOT NULL DEFAULT 'homepage-media',
  file_name TEXT NOT NULL,
  media_type TEXT NOT NULL,
  file_size BIGINT,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 18. Admin Activity Logs (Immutable Audit Log)
CREATE TABLE public.admin_activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reason TEXT,
  previous_data JSONB,
  new_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_admin_activity_logs_created_at ON public.admin_activity_logs (created_at DESC);

-- 19. Web Push Subscriptions
CREATE TABLE public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  subscription_keys JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_push_subscriptions_updated_at
  BEFORE UPDATE ON public.push_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
