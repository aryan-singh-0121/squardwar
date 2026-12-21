/**
 * File: src/lib/validation/schemas.ts
 * Kya Kam Hai (Job): Infrastructure library (validation/schemas) shared across middleware, APIs & SSR.
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, Encrypted Custom Room ID & Password reveal, UPI QR top-up / withdrawal processing & proof flow.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: freefireUidSchema, emailRegisterSchema, profileUpdateSchema, createTeamSchema, addTeamMemberSchema, utrNumberSchema (+22 more).
 * Dependencies: zod, @/lib/utilities/sanitize.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { z } from 'zod';
import { stripUnsafeHtml, sanitizeHexColor, sanitizeSafeUrl } from '@/lib/utilities/sanitize';

const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Username must be at least 3 characters')
  .max(32, 'Username cannot exceed 32 characters')
  .regex(/^[a-zA-Z0-9_]+$/, 'Username may contain only letters, numbers, and underscores');

export const freefireUidSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{8,15}$/, 'Free Fire UID must be 8 to 15 digits');

export const emailRegisterSchema = z.object({
  email: z.string().trim().email('Invalid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password too long'),
  username: usernameSchema,
  fullName: z.string().trim().min(2).max(80),
  preferredLanguage: z.enum(['en', 'hi']).default('en'),
  captchaToken: z.string().optional(),
});

const emailLoginSchema = z.object({
  email: z.string().trim().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const profileUpdateSchema = z.object({
  username: usernameSchema,
  full_name: z.string().trim().min(2).max(80),
  freefire_uid: freefireUidSchema,
  game_nickname: z.string().trim().max(40).optional().default(''),
  ff_level: z.coerce.number().int().min(1).max(200).nullable().optional(),
  freefire_region: z.string().trim().max(8).optional().default('IND'),
  freefire_verification_token: z.string().trim().max(1024).optional(),
  preferred_language: z.enum(['en', 'hi']),
});

export const createTeamSchema = z.object({
  tournamentId: z.string().uuid('Invalid tournament ID'),
  teamName: z.string().trim().min(2, 'Team name must be at least 2 characters').max(48),
  teamTag: z.string().trim().max(8).default(''),
  logoUrl: z.string().optional().transform((v) => (v ? sanitizeSafeUrl(v) || null : null)),
});

export const addTeamMemberSchema = z.object({
  teamId: z.string().uuid(),
  tournamentId: z.string().uuid(),
  memberUsernameOrUid: z.string().trim().min(3).max(40),
});

export const utrNumberSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/\D/g, ''))
  .refine((v) => /^[0-9]{12}$/.test(v), {
    message: 'Enter a valid exact 12-digit UPI UTR / Transaction Reference Number',
  });

export const walletTopupRequestSchema = z.object({
  amount_inr: z.coerce
    .number()
    .int('Enter a whole rupee amount')
    .min(10, 'Minimum Add Cash amount is ₹10')
    .max(10000, 'Maximum Add Cash amount is ₹10,000 (Fixed 10,000 Token Pool cap)')
    .refine((v) => v % 10 === 0, {
      message: 'Add Money amount must be a multiple of ₹10 (₹10, ₹20, ₹50, ₹100...)',
    }),
  utr_number: utrNumberSchema,
  payment_proof_path: z.string().trim().max(300).optional(),
  idempotency_key: z.string().trim().max(80).optional(),
});

export const walletTopupProcessSchema = z.object({
  topup_id: z.string().uuid(),
  status: z.enum(['approved', 'rejected']),
  admin_note: z.string().trim().max(300).optional().default(''),
});

export const submitRegistrationSchema = z.object({
  tournamentId: z.string().uuid(),
  teamId: z.string().uuid(),
  paymentReference: z.string().trim().max(80).optional(),
  paymentProofPath: z.string().trim().max(300).optional(),
});

export const quickTournamentEntrySchema = z.object({
  tournamentId: z.string().uuid('Invalid tournament ID'),
  freefireIgn: z
    .string()
    .trim()
    .min(2, 'Free Fire IGN must be at least 2 characters')
    .max(40, 'Free Fire IGN cannot exceed 40 characters')
    .transform(stripUnsafeHtml),
  freefireUid: freefireUidSchema,
  freefireRegion: z.string().trim().max(8).optional().default('IND'),
  freefireVerificationToken: z.string().trim().max(1024).optional(),
  paymentReference: z.string().trim().max(80).optional().default(''),
  paymentProofPath: z.string().trim().max(300).optional(),
  teamName: z.string().trim().max(48).optional().transform((v) => (v ? stripUnsafeHtml(v) : '')),
  tokenCurrency: z.enum(['AR', 'A']).nullable().optional().default(null),
  seatNumber: z.coerce.number().int().min(1).max(1000).optional(),
  idempotencyKey: z.string().trim().max(80).optional(),
  rosterPlayers: z
    .array(
      z.object({
        ign: z.string().trim().min(2).max(40).transform(stripUnsafeHtml),
        uid: freefireUidSchema,
      })
    )
    .max(12)
    .optional()
    .default([]),
});

export const switchRoomSeatSchema = z.object({
  tournamentId: z.string().uuid('Invalid tournament ID'),
  seatNumber: z.coerce.number().int().min(1).max(64),
});

export const supportMessageSchema = z.object({
  conversationId: z.string().uuid().optional(),
  subject: z.string().trim().min(2).max(120).optional().default('Player Support').transform(stripUnsafeHtml),
  category: z.enum(['general', 'payment', 'withdrawal', 'room_id', 'report']).optional().default('general'),
  body: z.string().trim().min(1, 'Message cannot be empty').max(2000).transform(stripUnsafeHtml),
  status: z.enum(['open', 'replied', 'resolved']).optional(),
});

export const emailPaymentVerifySchema = z.object({
  senderEmail: z.string().trim().max(120).optional().default(''),
  subject: z.string().trim().max(200).optional().default(''),
  bodyText: z.string().trim().min(8, 'Email payment text is too short').max(6000),
});

export const tournamentUpsertSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z.string().trim().min(3).max(80).regex(/^[a-z0-9-]+$/),
  title_en: z.string().trim().min(3).max(160).transform(stripUnsafeHtml),
  title_hi: z.string().trim().min(3).max(160).transform(stripUnsafeHtml),
  description_en: z.string().trim().max(4000).transform(stripUnsafeHtml),
  description_hi: z.string().trim().max(4000).transform(stripUnsafeHtml),
  mode: z.enum(['solo', 'duo', 'squad', 'custom']),
  game_mode: z.enum(['battle_royale', 'clash_squad', 'custom', 'cs_rank', 'br_rank']),
  custom_team_size: z.coerce.number().int().min(1).max(12).default(4),
  is_team_vs_team: z.boolean().optional().default(false),
  entry_fee: z.coerce.number().int().min(0).max(10000).default(0),
  winning_prize_tokens: z.coerce.number().int().min(0).max(10000).default(0),
  per_kill_tokens: z.coerce.number().int().min(0).max(1000).optional().default(0),
  payment_qr_url: z.string().nullable().optional().transform((v) => (v ? sanitizeSafeUrl(v) || null : null)),
  icon_url: z.string().nullable().optional().transform((v) => (v ? sanitizeSafeUrl(v) || null : null)),
  highlights_en: z.string().trim().max(2000).optional().default('').transform(stripUnsafeHtml),
  highlights_hi: z.string().trim().max(2000).optional().default('').transform(stripUnsafeHtml),
  map: z.string().trim().min(2).max(50).transform(stripUnsafeHtml),
  status: z.enum(['draft', 'published', 'registration_open', 'registration_closed', 'live', 'completed', 'cancelled']),
  maximum_slots: z.coerce.number().int().min(1).max(1000),
  registration_start: z.string().min(1),
  registration_end: z.string().min(1),
  roster_lock_at: z.string().nullable().optional(),
  start_at: z.string().min(1),
  timezone: z.string().trim().default('Asia/Kolkata'),
  banner_url: z.string().nullable().optional().transform((v) => (v ? sanitizeSafeUrl(v) || null : null)),
  rules_en: z.string().trim().max(8000).transform(stripUnsafeHtml),
  rules_hi: z.string().trim().max(8000).transform(stripUnsafeHtml),
  reward_description_en: z.string().trim().max(1000).transform(stripUnsafeHtml),
  reward_description_hi: z.string().trim().max(1000).transform(stripUnsafeHtml),
  is_featured: z.boolean().default(false),
});

export const matchUpsertSchema = z.object({
  id: z.string().uuid().optional(),
  tournament_id: z.string().uuid(),
  title: z.string().trim().max(160).optional().transform((v) => (v ? stripUnsafeHtml(v) : undefined)),
  mode: z.enum(['solo', 'duo', 'squad', 'custom']).nullable().optional(),
  game_mode: z.enum(['battle_royale', 'clash_squad', 'custom', 'cs_rank', 'br_rank']).nullable().optional(),
  custom_team_size: z.coerce.number().int().min(1).max(12).nullable().optional(),
  is_team_vs_team: z.boolean().optional().default(false),
  entry_fee: z.coerce.number().int().min(0).max(10000).optional().default(0),
  winning_prize_tokens: z.coerce.number().int().min(0).max(10000).optional().default(0),
  payment_qr_url: z.string().nullable().optional().transform((v) => (v ? sanitizeSafeUrl(v) || null : null)),
  poster_url: z.string().nullable().optional().transform((v) => (v ? sanitizeSafeUrl(v) || null : null)),
  icon_url: z.string().nullable().optional().transform((v) => (v ? sanitizeSafeUrl(v) || null : null)),
  rules_en: z.string().trim().max(8000).optional().default('').transform(stripUnsafeHtml),
  rules_hi: z.string().trim().max(8000).optional().default('').transform(stripUnsafeHtml),
  highlights_en: z.string().trim().max(2000).optional().default('').transform(stripUnsafeHtml),
  highlights_hi: z.string().trim().max(2000).optional().default('').transform(stripUnsafeHtml),
  match_number: z.coerce.number().int().min(1).max(100),
  map: z.string().trim().min(2).max(50).transform(stripUnsafeHtml),
  scheduled_at: z.string().min(1),
  room_release_at: z.string().min(1),
  status: z.enum(['scheduled', 'room_released', 'live', 'completed', 'cancelled']).default('scheduled'),
});

export const winRewardSchema = z.object({
  user_id: z.string().uuid(),
  tournament_id: z.string().uuid(),
  match_id: z.string().uuid().nullable().optional(),
  tokens: z.coerce.number().int().min(1).max(10000, 'Single win reward cannot exceed fixed 10,000 Token pool'),
  note: z.string().trim().min(3).max(300).transform(stripUnsafeHtml),
  idempotency_key: z.string().trim().max(80).optional(),
});

export const withdrawalRequestSchema = z.object({
  amount: z.coerce
    .number()
    .int('Withdrawal amount must be a whole number')
    .min(50, 'Minimum withdrawal is 50 A Tokens')
    .max(10000, 'Maximum withdrawal is 10,000 A Tokens per request')
    .refine((val) => val >= 50 && val % 50 === 0, {
      message: 'Amount must be at least 50 and a multiple of 50 (e.g. 50, 100, 150, 200)',
    }),
  phone_number: z
    .string()
    .trim()
    .refine((v) => !v || /^(\+?[0-9]{10,14})$/.test(v), {
      message: 'Enter a valid 10-digit phone number (e.g. 9876543210 or +919876543210)',
    })
    .optional()
    .default(''),
  account_holder_name: z
    .string()
    .trim()
    .min(2, 'Account holder name is required')
    .max(80, 'Account holder name is too long')
    .transform(stripUnsafeHtml),
  upi_id: z.string().trim().min(5).max(80).regex(/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/, 'Enter a valid UPI ID (e.g. player@upi)'),
  idempotency_key: z.string().trim().max(80).optional(),
});

export const adminWalletAdjustSchema = z.object({
  user_id: z.string().uuid(),
  direction: z.enum(['credit', 'debit']),
  token_currency: z.enum(['A', 'AR']).default('A'),
  amount: z.coerce.number().int().min(1).max(10000),
  reason: z.string().trim().min(5, 'Audit reason must be at least 5 characters').max(300).transform(stripUnsafeHtml),
  idempotency_key: z.string().trim().max(80).optional(),
});

export const matchRefundSchema = z.object({
  registration_id: z.string().uuid(),
  reason: z.string().trim().min(3, 'Refund reason is required').max(300).transform(stripUnsafeHtml),
});

export const adminCancelMatchSchema = z.object({
  match_id: z.string().uuid(),
  reason: z.string().trim().min(3, 'Cancellation reason is required').max(300).transform(stripUnsafeHtml),
  refund_registrations: z.boolean().optional().default(true),
});

export const withdrawalProcessSchema = z.object({
  request_id: z.string().uuid(),
  status: z.enum(['approved', 'paid', 'rejected']),
  payout_reference: z.string().trim().max(100).optional(),
  payout_proof_url: z.string().nullable().optional().transform((v) => (v ? sanitizeSafeUrl(v) || null : null)),
  rejection_image_url: z.string().nullable().optional().transform((v) => (v ? sanitizeSafeUrl(v) || null : null)),
  admin_note: z.string().trim().max(300).optional().default(''),
});

export const roomCredentialsSchema = z.object({
  match_id: z.string().uuid(),
  room_id: z.string().trim().min(1).max(64),
  room_password: z.string().trim().min(1).max(64),
  release_at: z.string().min(1),
});

export const matchResultSchema = z.object({
  match_id: z.string().uuid(),
  team_id: z.string().uuid(),
  placement: z.coerce.number().int().min(1).max(100),
  kills: z.coerce.number().int().min(0).max(200),
  reason: z.string().trim().min(3, 'Audit reason is required').max(300).transform(stripUnsafeHtml),
});

export const scoringRuleSchema = z.object({
  tournament_id: z.string().uuid(),
  kill_point_value: z.coerce.number().min(0).max(100),
  placement_points: z.record(z.string(), z.coerce.number().min(0).max(500)),
  tie_break_rules: z.array(z.string()).min(1),
});

export const disputeCreateSchema = z.object({
  match_id: z.string().uuid(),
  team_id: z.string().uuid(),
  category: z.enum(['score_mismatch', 'wrong_placement', 'wrong_kills', 'rule_violation', 'technical_issue', 'other']),
  description: z.string().trim().min(10, 'Describe the dispute in at least 10 characters').max(2000).transform(stripUnsafeHtml),
  evidence_path: z.string().trim().nullable().optional(),
});

export const disputeReviewSchema = z.object({
  dispute_id: z.string().uuid(),
  status: z.enum(['under_review', 'accepted', 'rejected', 'resolved']),
  resolution: z.string().trim().min(3).max(2000).transform(stripUnsafeHtml),
});

export const announcementSchema = z.object({
  id: z.string().uuid().optional(),
  title_en: z.string().trim().min(2).max(160).transform(stripUnsafeHtml),
  title_hi: z.string().trim().min(2).max(160).transform(stripUnsafeHtml),
  content_en: z.string().trim().min(4).max(4000).transform(stripUnsafeHtml),
  content_hi: z.string().trim().min(4).max(4000).transform(stripUnsafeHtml),
  target_type: z.enum(['global', 'tournament', 'team']),
  tournament_id: z.string().uuid().nullable().optional(),
  target_team_id: z.string().uuid().nullable().optional(),
  is_published: z.boolean().default(false),
  publish_at: z.string().optional(),
});

export const cmsSettingsSchema = z.object({
  site_name: z.string().trim().min(2).max(60).transform(stripUnsafeHtml),
  logo_url: z.string().nullable().optional().transform((v) => (v ? sanitizeSafeUrl(v) || null : null)),
  favicon_url: z.string().nullable().optional().transform((v) => (v ? sanitizeSafeUrl(v) || null : null)),
  theme_config: z.object({
    primaryColor: z.string().transform((v) => sanitizeHexColor(v, '#00D2FF')),
    secondaryColor: z.string().transform((v) => sanitizeHexColor(v, '#8B5CF6')),
    accentColor: z.string().transform((v) => sanitizeHexColor(v, '#22D3EE')),
    backgroundColor: z.string().transform((v) => sanitizeHexColor(v, '#060913')),
    surfaceColor: z.string().transform((v) => sanitizeHexColor(v, '#0F172A')),
    textColor: z.string().optional().transform((v) => (v ? sanitizeHexColor(v, '#F8FAFC') : '#F8FAFC')),
    mutedColor: z.string().optional().transform((v) => (v ? sanitizeHexColor(v, '#94A3B8') : '#94A3B8')),
    typography: z.enum(['inter-rajdhani', 'space-grotesk', 'system-esports']),
    fontScale: z.enum(['compact', 'standard', 'large']).optional().default('standard'),
    buttonStyle: z.enum(['sharp-glow', 'rounded-pill', 'tactical-border']),
    borderRadius: z.string().trim().max(16),
    cardStyle: z.enum(['glass', 'solid', 'bordered']),
    glowIntensity: z.enum(['none', 'subtle', 'esports']).optional().default('esports'),
    showGridPattern: z.boolean().optional().default(false),
  }),
  homepage_config: z.object({
    showTicker: z.boolean().optional().default(true),
    tickerTextEn: z.string().trim().max(240).optional().default('').transform(stripUnsafeHtml),
    tickerTextHi: z.string().trim().max(240).optional().default('').transform(stripUnsafeHtml),
    heroLayout: z.enum(['split-spotlight', 'centered-arena']).optional().default('split-spotlight'),
    featuredTournamentSlug: z.string().trim().max(100).optional().default('').transform(stripUnsafeHtml),
    maintenance: z
      .object({
        enabled: z.boolean().default(false),
        titleEn: z.string().trim().min(3).max(140).transform(stripUnsafeHtml),
        titleHi: z.string().trim().min(3).max(140).transform(stripUnsafeHtml),
        messageEn: z.string().trim().min(5).max(600).transform(stripUnsafeHtml),
        messageHi: z.string().trim().min(5).max(600).transform(stripUnsafeHtml),
        etaText: z.string().trim().max(100).optional().default('').transform(stripUnsafeHtml),
      })
      .optional(),
    hero: z.object({
      badgeEn: z.string().trim().max(120).transform(stripUnsafeHtml),
      badgeHi: z.string().trim().max(120).transform(stripUnsafeHtml),
      headingEn: z.string().trim().min(3).max(160).transform(stripUnsafeHtml),
      headingHi: z.string().trim().min(3).max(160).transform(stripUnsafeHtml),
      descriptionEn: z.string().trim().max(600).transform(stripUnsafeHtml),
      descriptionHi: z.string().trim().max(600).transform(stripUnsafeHtml),
      primaryCtaEn: z.string().trim().min(1).max(40).transform(stripUnsafeHtml),
      primaryCtaHi: z.string().trim().min(1).max(40).transform(stripUnsafeHtml),
      primaryCtaHref: z.string().optional().transform((v) => sanitizeSafeUrl(v) || '/register'),
      secondaryCtaEn: z.string().trim().min(1).max(40).transform(stripUnsafeHtml),
      secondaryCtaHi: z.string().trim().min(1).max(40).transform(stripUnsafeHtml),
      secondaryCtaHref: z.string().optional().transform((v) => sanitizeSafeUrl(v) || '/tournaments'),
      backgroundImage: z.string().transform((v) => sanitizeSafeUrl(v) || '/images/hero-arena-bg.webp'),
    }),
    sections: z.array(
      z.object({
        id: z.enum([
          'hero',
          'stats',
          'registration_open',
          'live_matches',
          'upcoming',
          'featured',
          'top_players',
          'champions',
          'how_it_works',
          'announcements',
          'faq',
          'contact',
        ]),
        visible: z.boolean(),
        order: z.number().int().min(1).max(20),
        titleEn: z.string().trim().max(140).optional().transform((v) => (v ? stripUnsafeHtml(v) : undefined)),
        titleHi: z.string().trim().max(140).optional().transform((v) => (v ? stripUnsafeHtml(v) : undefined)),
        subtitleEn: z.string().trim().max(240).optional().transform((v) => (v ? stripUnsafeHtml(v) : undefined)),
        subtitleHi: z.string().trim().max(240).optional().transform((v) => (v ? stripUnsafeHtml(v) : undefined)),
      })
    ),
    steps: z
      .array(
        z.object({
          titleEn: z.string().trim().min(2).max(120).transform(stripUnsafeHtml),
          titleHi: z.string().trim().min(2).max(120).transform(stripUnsafeHtml),
          descEn: z.string().trim().min(4).max(320).transform(stripUnsafeHtml),
          descHi: z.string().trim().min(4).max(320).transform(stripUnsafeHtml),
        })
      )
      .optional(),
    faqs: z.array(
      z.object({
        questionEn: z.string().trim().min(3).max(240).transform(stripUnsafeHtml),
        questionHi: z.string().trim().min(3).max(240).transform(stripUnsafeHtml),
        answerEn: z.string().trim().min(3).max(1000).transform(stripUnsafeHtml),
        answerHi: z.string().trim().min(3).max(1000).transform(stripUnsafeHtml),
      })
    ),
  }),
  footer_config: z.object({
    taglineEn: z.string().trim().max(200).transform(stripUnsafeHtml),
    taglineHi: z.string().trim().max(200).transform(stripUnsafeHtml),
    disclaimerEn: z.string().trim().max(400).transform(stripUnsafeHtml),
    disclaimerHi: z.string().trim().max(400).transform(stripUnsafeHtml),
    freeNoticeEn: z.string().trim().max(400).optional().transform((v) => (v ? stripUnsafeHtml(v) : undefined)),
    freeNoticeHi: z.string().trim().max(400).optional().transform((v) => (v ? stripUnsafeHtml(v) : undefined)),
  }),
  contact_config: z.object({
    supportEmail: z.string().trim().email(),
    grievanceOfficer: z.string().trim().max(100).transform(stripUnsafeHtml),
    grievanceEmail: z.string().trim().email(),
    responseHours: z.string().trim().max(60).transform(stripUnsafeHtml),
    merchantUpiId: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/, 'Enter a valid UPI ID (e.g. name@bank)')
      .optional(),
  }),
  social_config: z.object({
    discord: z.string().optional().transform((v) => sanitizeSafeUrl(v)),
    youtube: z.string().optional().transform((v) => sanitizeSafeUrl(v)),
    instagram: z.string().optional().transform((v) => sanitizeSafeUrl(v)),
    x: z.string().optional().transform((v) => sanitizeSafeUrl(v)),
    telegram: z.string().optional().transform((v) => sanitizeSafeUrl(v)),
  }),
});
