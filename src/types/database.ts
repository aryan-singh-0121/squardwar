/**
 * File: src/types/database.ts
 * Kya Kam Hai (Job): TypeScript schema types & strict interfaces mirroring Supabase & API payloads.
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, Encrypted Custom Room ID & Password reveal, Super-Admin & Staff-Admin RBAC access control.
 * Additional Controls: UPI QR top-up / withdrawal processing & proof flow.
 * Exports: Locale, AccountStatus, AdminRole, StaffAdminAccount, TournamentMode, GameMode (+17 more).
 * Dependencies: Node/Web standard APIs.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

export type Locale = 'en' | 'hi';

export type AccountStatus = 'active' | 'suspended' | 'banned';
export type AdminRole = 'super_admin' | 'tournament_manager' | 'moderator' | 'staff_admin';

export interface StaffAdminAccount {
  id: string;
  username: string;
  fixed_email: string;
  display_name: string | null;
  is_active: boolean;
  created_by: string;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
  max_matches_limit?: number;
  matches_created_count?: number;
  assigned_tokens_limit?: number;
  tokens_used_count?: number;
}

export type TournamentMode = 'solo' | 'duo' | 'squad' | 'custom';
export type GameMode = 'battle_royale' | 'clash_squad' | 'custom' | 'cs_rank' | 'br_rank';
export type TournamentStatus =
  | 'draft'
  | 'published'
  | 'registration_open'
  | 'registration_closed'
  | 'live'
  | 'completed'
  | 'cancelled';

type RegistrationStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
type MatchStatus = 'scheduled' | 'room_released' | 'live' | 'completed' | 'cancelled';
type DisputeStatus = 'submitted' | 'under_review' | 'accepted' | 'rejected' | 'resolved';

export interface Profile {
  id: string;
  username: string;
  full_name: string;
  avatar_url: string | null;
  freefire_uid: string | null;
  game_nickname: string | null;
  ff_level?: number | null;
  preferred_language: Locale;
  account_status: AccountStatus;
  referral_code?: string | null;
  identity_verified?: boolean;
  identity_locked?: boolean;
  identity_verified_via?: string | null;
  identity_verified_at?: string | null;
  created_at: string;
  updated_at: string;
}

interface UserRole {
  id: string;
  user_id: string;
  role: AdminRole;
  granted_by: string | null;
  created_at: string;
}

export interface Tournament {
  id: string;
  slug: string;
  title_en: string;
  title_hi: string;
  description_en: string;
  description_hi: string;
  mode: TournamentMode;
  game_mode: GameMode;
  map: string;
  status: TournamentStatus;
  maximum_slots: number;
  registration_start: string;
  registration_end: string;
  roster_lock_at: string | null;
  start_at: string;
  timezone: string;
  banner_url: string | null;
  icon_url?: string | null;
  payment_qr_url?: string | null;
  custom_team_size?: number;
  is_team_vs_team?: boolean;
  entry_fee?: number;
  winning_prize_tokens?: number;
  per_kill_tokens?: number;
  highlights_en?: string;
  highlights_hi?: string;
  rules_en: string;
  rules_hi: string;
  reward_description_en: string;
  reward_description_hi: string;
  is_featured: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

interface MatchTicket {
  id: string;
  ticket_code: string;
  tournament_id: string;
  match_id: string | null;
  team_id: string;
  registration_id: string;
  user_id: string;
  status: 'active' | 'checked_in' | 'used' | 'cancelled';
  issued_at: string;
}

export interface TokenWallet {
  user_id: string;
  balance: number;
  reserved_balance?: number;
  total_earned: number;
  total_spent?: number;
  total_withdrawn: number;
  total_paid_inr: number;
  ar_balance?: number;
  ar_total_earned?: number;
  welcome_bonus_claimed?: boolean;
  updated_at: string;
}

export interface TokenTransaction {
  id: string;
  user_id: string;
  tx_type:
    | 'entry_fee_paid'
    | 'win_reward_credited'
    | 'withdrawal_requested'
    | 'withdrawal_completed'
    | 'withdrawal_refunded'
    | 'admin_adjustment'
    | 'welcome_bonus_credited'
    | 'referral_ar_credited'
    | 'ar_entry_fee_spent'
    | 'add_cash_credited'
    | 'deposit'
    | 'match_entry'
    | 'match_refund'
    | 'withdrawal_reserve'
    | 'withdrawal_reversal'
    | 'admin_credit'
    | 'admin_debit';
  token_currency?: 'A' | 'AR';
  direction: 'credit' | 'debit' | 'info';
  amount: number;
  balance_after: number;
  status?: 'pending' | 'completed' | 'failed' | 'rejected' | 'refunded';
  idempotency_key?: string | null;
  reference_code: string | null;
  upi_id: string | null;
  match_id: string | null;
  tournament_id: string | null;
  registration_id?: string | null;
  withdrawal_request_id?: string | null;
  note: string;
  created_at: string;
}

export interface WalletTopupRequest {
  id: string;
  user_id: string;
  order_code?: string | null;
  amount_inr: number;
  upi_id: string;
  utr_number: string;
  payment_proof_path: string | null;
  status: 'pending' | 'approved' | 'rejected';
  email_verified: boolean;
  admin_note: string | null;
  created_at: string;
  processed_at: string | null;
}

export interface WalletAuditLog {
  id: string;
  user_id: string;
  actor_id: string | null;
  actor_label: string;
  action: string;
  token_currency: 'A' | 'AR';
  amount: number;
  balance_before: number;
  balance_after: number;
  reserved_before: number;
  reserved_after: number;
  reference_id: string | null;
  reason: string;
  created_at: string;
}

export interface WithdrawalRequest {
  id: string;
  user_id: string;
  amount: number;
  upi_id: string;
  phone_number?: string;
  account_holder_name?: string;
  status: 'pending' | 'approved' | 'paid' | 'rejected';
  payout_reference: string | null;
  payout_proof_url?: string | null;
  rejection_reason?: string | null;
  rejection_image_url?: string | null;
  admin_note: string | null;
  created_at: string;
  processed_at: string | null;
}

export interface TournamentWithSlots extends Tournament {
  reserved_slots: number;
  remaining_slots: number;
}

interface Team {
  id: string;
  tournament_id: string;
  team_name: string;
  team_tag: string;
  captain_id: string;
  logo_url: string | null;
  roster_unlocked_by_admin: boolean;
  created_at: string;
}

interface TeamMember {
  id: string;
  tournament_id: string;
  team_id: string;
  user_id: string;
  role: 'captain' | 'member';
  freefire_uid_snapshot: string;
  game_nickname_snapshot: string;
  joined_at: string;
  profile?: Pick<Profile, 'id' | 'username' | 'full_name' | 'avatar_url'>;
}

interface Registration {
  id: string;
  tournament_id: string;
  team_id: string;
  status: RegistrationStatus;
  submitted_at: string;
  approved_at: string | null;
  approved_by: string | null;
  rejection_reason: string | null;
}

export interface Match {
  id: string;
  tournament_id: string;
  title?: string | null;
  mode?: TournamentMode | null;
  game_mode?: GameMode | null;
  custom_team_size?: number | null;
  is_team_vs_team?: boolean;
  entry_fee?: number;
  winning_prize_tokens?: number;
  per_kill_tokens?: number;
  payment_qr_url?: string | null;
  poster_url?: string | null;
  icon_url?: string | null;
  rules_en?: string;
  rules_hi?: string;
  highlights_en?: string;
  highlights_hi?: string;
  match_number: number;
  map: string;
  scheduled_at: string;
  room_release_at: string;
  status: MatchStatus;
  created_at: string;
}

export interface ScoringRules {
  id: string;
  tournament_id: string;
  kill_point_value: number;
  placement_points: Record<string, number>;
  tie_break_rules: string[];
  created_at: string;
  updated_at: string;
}

interface MatchResult {
  id: string;
  match_id: string;
  team_id: string;
  placement: number;
  kills: number;
  placement_points: number;
  kill_points: number;
  total_points: number;
  verification_status: 'pending' | 'verified' | 'corrected';
  verified_by: string | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Announcement {
  id: string;
  title_en: string;
  title_hi: string;
  content_en: string;
  content_hi: string;
  tournament_id: string | null;
  target_team_id: string | null;
  target_type: 'global' | 'tournament' | 'team';
  is_published: boolean;
  publish_at: string;
  published_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  type:
    | 'registration_received'
    | 'registration_approved'
    | 'registration_rejected'
    | 'schedule_changed'
    | 'match_reminder'
    | 'room_released'
    | 'result_published'
    | 'dispute_updated'
    | 'tournament_cancelled'
    | 'announcement';
  title_en: string;
  title_hi: string;
  message_en: string;
  message_hi: string;
  reference_id: string | null;
  read_at: string | null;
  created_at: string;
}

export interface ResultDispute {
  id: string;
  match_id: string;
  team_id: string;
  submitted_by: string;
  category: 'score_mismatch' | 'wrong_placement' | 'wrong_kills' | 'rule_violation' | 'technical_issue' | 'other';
  description: string;
  evidence_path: string | null;
  status: DisputeStatus;
  assigned_admin: string | null;
  resolution: string | null;
  created_at: string;
  resolved_at: string | null;
}

interface HomepageSectionConfig {
  id:
    | 'hero'
    | 'stats'
    | 'registration_open'
    | 'live_matches'
    | 'upcoming'
    | 'featured'
    | 'top_players'
    | 'champions'
    | 'how_it_works'
    | 'announcements'
    | 'faq'
    | 'contact';
  visible: boolean;
  order: number;
  titleEn?: string;
  titleHi?: string;
  subtitleEn?: string;
  subtitleHi?: string;
}

interface HowItWorksStep {
  titleEn: string;
  titleHi: string;
  descEn: string;
  descHi: string;
}

interface FaqItem {
  questionEn: string;
  questionHi: string;
  answerEn: string;
  answerHi: string;
}

export interface SiteThemeConfig {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor?: string;
  mutedColor?: string;
  typography: 'inter-rajdhani' | 'space-grotesk' | 'system-esports';
  fontScale?: 'compact' | 'standard' | 'large';
  buttonStyle: 'sharp-glow' | 'rounded-pill' | 'tactical-border';
  borderRadius: string;
  cardStyle: 'glass' | 'solid' | 'bordered';
  glowIntensity?: 'none' | 'subtle' | 'esports';
  showGridPattern?: boolean;
}

export interface SiteMaintenanceConfig {
  enabled: boolean;
  titleEn: string;
  titleHi: string;
  messageEn: string;
  messageHi: string;
  etaText: string;
}

interface SiteHomepageConfig {
  showTicker?: boolean;
  tickerTextEn?: string;
  tickerTextHi?: string;
  heroLayout?: 'split-spotlight' | 'centered-arena';
  featuredTournamentSlug?: string;
  maintenance?: SiteMaintenanceConfig;
  hero: {
    badgeEn: string;
    badgeHi: string;
    headingEn: string;
    headingHi: string;
    descriptionEn: string;
    descriptionHi: string;
    primaryCtaEn: string;
    primaryCtaHi: string;
    primaryCtaHref?: string;
    secondaryCtaEn: string;
    secondaryCtaHi: string;
    secondaryCtaHref?: string;
    backgroundImage: string;
  };
  sections: HomepageSectionConfig[];
  steps?: HowItWorksStep[];
  faqs: FaqItem[];
}

export interface SiteSettings {
  id?: string;
  site_name: string;
  logo_url: string | null;
  favicon_url: string | null;
  theme_config: SiteThemeConfig;
  homepage_config: SiteHomepageConfig;
  footer_config: {
    taglineEn: string;
    taglineHi: string;
    disclaimerEn: string;
    disclaimerHi: string;
    freeNoticeEn?: string;
    freeNoticeHi?: string;
  };
  contact_config: {
    supportEmail: string;
    grievanceOfficer: string;
    grievanceEmail: string;
    responseHours: string;
    merchantUpiId?: string;
  };
  social_config: {
    discord?: string;
    youtube?: string;
    instagram?: string;
    x?: string;
    telegram?: string;
  };
  draft_config?: Partial<Omit<SiteSettings, 'draft_config'>> | null;
  updated_at?: string;
}
