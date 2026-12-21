/**
 * File: tests/unit/validation-and-security.test.ts
 * Kya Kam Hai (Job): Vitest unit & security suite testing ArenaX Validation & Security Primitives.
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, Encrypted Custom Room ID & Password reveal, MFA / AAL2 step-up enforcement.
 * Additional Controls: Super-Admin & Staff-Admin RBAC access control, UPI QR top-up / withdrawal processing & proof flow.
 * Module script entrypoint.
 * Dependencies: vitest, @/lib/validation/schemas, @/lib/auth/mfa, @/lib/utilities/upi, @/lib/utilities/token-security (+9 more).
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { describe, expect, it, vi } from 'vitest';
import {
  matchUpsertSchema,
  adminCancelMatchSchema,
  adminWalletAdjustSchema,
  cmsSettingsSchema,
  createTeamSchema,
  emailRegisterSchema,
  freefireUidSchema,
  matchRefundSchema,
  matchResultSchema,
  quickTournamentEntrySchema,
  tournamentUpsertSchema,
  utrNumberSchema,
  walletTopupRequestSchema,
  winRewardSchema,
  withdrawalRequestSchema,
} from '@/lib/validation/schemas';
import {
  checkSensitiveOperationAal2,
  getServerMfaState,
} from '@/lib/auth/mfa';
import {
  buildUpiPaymentUri,
  SQUAD_WAR_UPI_ID,
} from '@/lib/utilities/upi';
import {
  parseUpiPaymentEmailText,
  signWalletLedgerReceipt,
} from '@/lib/utilities/token-security';
import {
  sanitizeHexColor,
  sanitizeRedirectPath,
  sanitizeSafeUrl,
  stripUnsafeHtml,
} from '@/lib/utilities/sanitize';
import { hasCapability } from '@/lib/permissions/roles';
import { checkRateLimit } from '@/lib/utilities/rate-limit';
import { teamSizeForMode, pickLocalized, slugify, formatDateTime, sortTournamentsBySoonest } from '@/lib/utilities/cn';
import { isRealInrMovementEnabled, isDirectQrMatchEntryAllowed } from '@/lib/utilities/payment-policy';
import { resolveTournamentPoster } from '@/lib/utilities/posters';
import {
  clearFfadminFailures,
  createCaptchaChallenge,
  createFfadminSessionToken,
  getFfadminLockStatus,
  recordFfadminFailure,
  verifyCaptchaChallenge,
  verifyFfadminCredentials,
  verifyFfadminSessionToken,
} from '@/lib/auth/ffadmin';
import {
  buildSafeStoragePath,
  escapeCsvCell,
  inspectImageMagicBytes,
  isUuid,
  isValidHttpsPushEndpoint,
  sanitizePostgrestFilterTerm,
  sanitizeSvgMarkup,
} from '@/lib/utilities/upload-security';
import {
  resolveClientIp,
  resolveCloudflareContext,
} from '@/lib/utilities/turnstile';

describe('ArenaX Validation & Security Primitives', () => {
  it('validates Free Fire UID format (8-15 digits only)', () => {
    expect(freefireUidSchema.safeParse('2194857321').success).toBe(true);
    expect(freefireUidSchema.safeParse('12345678').success).toBe(true);
    expect(freefireUidSchema.safeParse('1234567').success).toBe(false);
    expect(freefireUidSchema.safeParse('123456').success).toBe(false);
    expect(freefireUidSchema.safeParse('abc123456').success).toBe(false);
  });

  it('allows optional contact phone number on withdrawal requests while rejecting invalid digits', () => {
    expect(
      withdrawalRequestSchema.safeParse({
        amount: 50,
        account_holder_name: 'Aryan Singh',
        upi_id: 'player@okicici',
      }).success
    ).toBe(true);
    expect(
      withdrawalRequestSchema.safeParse({
        amount: 50,
        phone_number: '12345',
        account_holder_name: 'Aryan Singh',
        upi_id: 'player@okicici',
      }).success
    ).toBe(false);
  });

  it('validates email registration schema', () => {
    expect(
      emailRegisterSchema.safeParse({
        email: 'player@arenax.gg',
        password: 'StrongPassword123',
        username: 'arenax_cap',
        fullName: 'Aarav Sharma',
        preferredLanguage: 'hi',
      }).success
    ).toBe(true);
  });

  it('enforces team sizes per mode including custom', () => {
    expect(teamSizeForMode('solo')).toBe(1);
    expect(teamSizeForMode('duo')).toBe(2);
    expect(teamSizeForMode('squad')).toBe(4);
    expect(teamSizeForMode('custom', 6)).toBe(6);
  });

  it('strips unsafe HTML/scripts and blocks javascript: URIs in CMS inputs', () => {
    expect(stripUnsafeHtml('<script>alert(1)</script><b>ArenaX</b>')).toBe('ArenaX');
    expect(sanitizeSafeUrl('javascript:alert(1)')).toBe('');
    expect(sanitizeSafeUrl('https://arenax.gg/banner.png')).toBe('https://arenax.gg/banner.png');
    expect(sanitizeSafeUrl('/images/hero-arena.svg')).toBe('/images/hero-arena.svg');
    expect(sanitizeHexColor('#00D2FF')).toBe('#00D2FF');
    expect(sanitizeHexColor('red', '#00D2FF')).toBe('#00D2FF');
  });

  it('prevents open redirect attacks in redirect URLs', () => {
    expect(sanitizeRedirectPath('/hi/dashboard')).toBe('/hi/dashboard');
    expect(sanitizeRedirectPath('//evil.com')).toBe('/en/dashboard');
    expect(sanitizeRedirectPath('https://evil.com')).toBe('/en/dashboard');
  });

  it('enforces RBAC capability separation across admin roles', () => {
    expect(hasCapability(['super_admin'], 'manage_site_settings')).toBe(true);
    expect(hasCapability(['super_admin'], 'manage_roles')).toBe(true);
    expect(hasCapability(['tournament_manager'], 'manage_tournaments')).toBe(true);
    expect(hasCapability(['tournament_manager'], 'manage_site_settings')).toBe(false);
    expect(hasCapability(['moderator'], 'manage_disputes')).toBe(true);
    expect(hasCapability(['moderator'], 'manage_roles')).toBe(false);
    expect(hasCapability(['moderator'], 'manage_room_credentials')).toBe(false);
  });

  it('requires mandatory audit reason on match result submission/correction', () => {
    const valid = matchResultSchema.safeParse({
      match_id: '55555555-5555-4555-8555-555555555555',
      team_id: '66666666-6666-4666-8666-666666666666',
      placement: 1,
      kills: 8,
      reason: 'Dispute #42 correction verified via replay',
    });
    expect(valid.success).toBe(true);

    const missingReason = matchResultSchema.safeParse({
      match_id: '55555555-5555-4555-8555-555555555555',
      team_id: '66666666-6666-4666-8666-666666666666',
      placement: 1,
      kills: 8,
      reason: '',
    });
    expect(missingReason.success).toBe(false);
  });

  it('enforces sliding window rate limits', () => {
    const key = `test-rl-${Date.now()}`;
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(false);
  });

  it('sanitizes CMS settings payload cleanly', () => {
    const res = cmsSettingsSchema.safeParse({
      site_name: 'ArenaX<script>alert(1)</script>',
      theme_config: {
        primaryColor: '#00D2FF',
        secondaryColor: '#8B5CF6',
        accentColor: '#22D3EE',
        backgroundColor: '#060913',
        surfaceColor: '#0F172A',
        typography: 'inter-rajdhani',
        buttonStyle: 'sharp-glow',
        borderRadius: '12px',
        cardStyle: 'glass',
      },
      homepage_config: {
        hero: {
          badgeEn: 'SEASON 1',
          badgeHi: 'सीज़न 1',
          headingEn: 'Compete. Dominate.',
          headingHi: 'मुकाबला करें।',
          descriptionEn: 'ArenaX',
          descriptionHi: 'ArenaX',
          primaryCtaEn: 'Register',
          primaryCtaHi: 'पंजीकरण',
          secondaryCtaEn: 'Explore',
          secondaryCtaHi: 'देखें',
          backgroundImage: 'javascript:evil()',
        },
        sections: [{ id: 'hero', visible: true, order: 1 }],
        faqs: [],
      },
      footer_config: {
        taglineEn: 'Legend',
        taglineHi: 'लेजेंड',
        disclaimerEn: 'Independent',
        disclaimerHi: 'स्वतंत्र',
      },
      contact_config: {
        supportEmail: 'support@arenax.gg',
        grievanceOfficer: 'Desk',
        grievanceEmail: 'grievance@arenax.gg',
        responseHours: '24h',
      },
      social_config: {
        discord: 'https://discord.gg/arenax',
      },
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.site_name).toBe('ArenaX');
      expect(res.data.homepage_config.hero.backgroundImage).toBe('/images/hero-arena-bg.webp');
    }
  });

  it('handles bilingual localization fallback and slugification', () => {
    expect(pickLocalized('hi', 'Hello', 'नमस्ते')).toBe('नमस्ते');
    expect(pickLocalized('hi', 'Hello', '')).toBe('Hello');
    expect(slugify('Bermuda Squad Cup #1!')).toBe('bermuda-squad-cup-1');
    expect(
      createTeamSchema.safeParse({
        tournamentId: '55555555-5555-4555-8555-555555555555',
        teamName: 'AX Warriors',
        teamTag: 'AXW',
      }).success
    ).toBe(true);
  });

  it('resolves map-aware tournament posters and preserves custom banners', () => {
    expect(resolveTournamentPoster(null, 'clash_squad', 'Bermuda')).toBe('/images/posters/clash-squad.svg');
    expect(resolveTournamentPoster(null, 'battle_royale', 'Purgatory')).toBe('/images/posters/purgatory-showdown.svg');
    expect(resolveTournamentPoster(null, 'battle_royale', 'Kalahari')).toBe('/images/posters/kalahari-blitz.svg');
    expect(resolveTournamentPoster('https://cdn.arenax.gg/custom.png', 'battle_royale', 'Bermuda')).toBe(
      'https://cdn.arenax.gg/custom.png'
    );
  });

  it('validates extended tournament modes, entry fee QR, token rewards, and UPI withdrawals', () => {
    expect(
      tournamentUpsertSchema.safeParse({
        slug: 'cs-rank-cup-1',
        title_en: 'CS Rank Cup',
        title_hi: 'CS रैंक कप',
        description_en: '4v4 Clash Squad Rank',
        description_hi: '4v4 क्लैश स्क्वाड रैंक',
        mode: 'custom',
        game_mode: 'cs_rank',
        custom_team_size: 4,
        entry_fee: 50,
        winning_prize_tokens: 500,
        payment_qr_url: 'https://arenax.gg/qr.png',
        icon_url: '/icons/favicon.svg',
        highlights_en: 'Top fragger bonus tokens',
        highlights_hi: 'टॉप फ्रैगर बोनस टोकन',
        map: 'Bermuda',
        status: 'registration_open',
        maximum_slots: 16,
        registration_start: new Date().toISOString(),
        registration_end: new Date(Date.now() + 86400_000).toISOString(),
        start_at: new Date(Date.now() + 172800_000).toISOString(),
        rules_en: 'Fair play',
        rules_hi: 'फेयर प्ले',
        reward_description_en: '500 Tokens',
        reward_description_hi: '500 टोकन',
      }).success
    ).toBe(true);

    expect(
      winRewardSchema.safeParse({
        user_id: '55555555-5555-4555-8555-555555555555',
        tournament_id: '66666666-6666-4666-8666-666666666666',
        tokens: 250,
        note: 'Winner Booyah reward',
      }).success
    ).toBe(true);

    expect(
      withdrawalRequestSchema.safeParse({
        amount: 200,
        phone_number: '9876543210',
        account_holder_name: 'Aryan Singh',
        upi_id: 'player@okicici',
      }).success
    ).toBe(true);
    // Must be >= 50 and a multiple of 50
    expect(
      withdrawalRequestSchema.safeParse({
        amount: 50,
        phone_number: '9876543210',
        account_holder_name: 'Aryan Singh',
        upi_id: 'player@okicici',
      }).success
    ).toBe(true);
    expect(
      withdrawalRequestSchema.safeParse({
        amount: 45,
        phone_number: '9876543210',
        account_holder_name: 'Aryan Singh',
        upi_id: 'player@okicici',
      }).success
    ).toBe(false);
    expect(
      withdrawalRequestSchema.safeParse({
        amount: 75,
        phone_number: '9876543210',
        account_holder_name: 'Aryan Singh',
        upi_id: 'player@okicici',
      }).success
    ).toBe(false);
    expect(
      withdrawalRequestSchema.safeParse({
        amount: 500,
        phone_number: '9876543210',
        account_holder_name: 'Aryan Singh',
        upi_id: 'invalid-upi',
      }).success
    ).toBe(false);
  });

  it('validates quick QR tournament entry, email payment parser, and wallet HMAC receipt', () => {
    expect(
      quickTournamentEntrySchema.safeParse({
        tournamentId: '10000000-0000-4000-8000-000000000001',
        freefireIgn: 'BOOYAH_KING',
        freefireUid: '2145987612',
        paymentReference: '432198765432',
      }).success
    ).toBe(true);

    expect(
      quickTournamentEntrySchema.safeParse({
        tournamentId: '10000000-0000-4000-8000-000000000001',
        freefireIgn: 'BOT',
        freefireUid: '123',
      }).success
    ).toBe(false);

    const parsedEmail = parseUpiPaymentEmailText(
      'Rs.50.00 credited to your A/c via UPI from player@okaxis. UPI Ref No: 432198765432.'
    );
    expect(parsedEmail.amountInr).toBe(50);
    expect(parsedEmail.utrReference).toBe('432198765432');

    const seal1 = signWalletLedgerReceipt({
      userId: 'user-1',
      balance: 500,
      totalEarned: 1000,
      totalWithdrawn: 500,
    });
    const seal2 = signWalletLedgerReceipt({
      userId: 'user-1',
      balance: 5000,
      totalEarned: 1000,
      totalWithdrawn: 500,
    });
    expect(seal1).toHaveLength(16);
    expect(seal1).not.toBe(seal2);
  });

  it('verifies ffadmin credentials, signed session tokens, and 5-attempt 1-hour lockout', async () => {
    vi.stubEnv('FFADMIN_USERNAME', 'TestMasterAdmin');
    vi.stubEnv('FFADMIN_PASSWORD', 'TestMasterPass#99');
    vi.stubEnv('FFADMIN_PASSCODE', '774411');
    expect(verifyFfadminCredentials('TestMasterAdmin', 'TestMasterPass#99', '774411')).toBe(true);
    expect(verifyFfadminCredentials('TestMasterAdmin', 'wrong', '774411')).toBe(false);
    expect(verifyFfadminCredentials('TestMasterAdmin', 'TestMasterPass#99', '000000')).toBe(false);
    vi.unstubAllEnvs();

    const token = createFfadminSessionToken('Aryan Singh');
    const verified = verifyFfadminSessionToken(token);
    expect(verified.valid).toBe(true);
    expect(verified.username).toBe('Aryan Singh');
    expect(verifyFfadminSessionToken(`${token}tampered`).valid).toBe(false);

    const lockKey = `test-lock-${Date.now()}`;
    clearFfadminFailures(lockKey);
    const t0 = 1_700_000_000_000;
    for (let i = 1; i <= 4; i++) {
      const state = recordFfadminFailure(lockKey, t0);
      expect(state.blocked).toBe(false);
      expect(state.remainingAttempts).toBe(5 - i);
    }
    const fifth = recordFfadminFailure(lockKey, t0);
    expect(fifth.blocked).toBe(true);
    expect(fifth.retryAfterSeconds).toBe(3600);
    expect(getFfadminLockStatus(lockKey, t0 + 1000).blocked).toBe(true);
    expect(getFfadminLockStatus(lockKey, t0 + 3600 * 1000 + 1).blocked).toBe(false);

    const cap = createCaptchaChallenge();
    expect(cap.svgDataUrl.startsWith('data:image/svg+xml;base64,')).toBe(true);
    expect(await verifyCaptchaChallenge(cap.token, 'WRONG')).toBe(false);

    const capReplay = createCaptchaChallenge();
    const rawSvg = Buffer.from(capReplay.svgDataUrl.replace('data:image/svg+xml;base64,', ''), 'base64').toString('utf8');
    const nums = Array.from(rawSvg.matchAll(/>(\d+)</g)).map((m) => Number(m[1]));
    const opMatch = rawSvg.match(/>([+-])</);
    if (nums.length >= 2 && opMatch) {
      const expectedAns = String(opMatch[1] === '+' ? nums[0] + nums[1] : nums[0] - nums[1]);
      expect(await verifyCaptchaChallenge(capReplay.token, expectedAns)).toBe(true);
      expect(await verifyCaptchaChallenge(capReplay.token, expectedAns)).toBe(false);
    }
  });

  it('validates dynamic amarmgr229-2@okhdfcbank UPI QR URIs, Add Cash amounts, and UTR enforcement', () => {
    expect(SQUAD_WAR_UPI_ID).toBe('amarmgr229-2@okhdfcbank');
    const uri = buildUpiPaymentUri({ amountInr: 250, note: 'Squad War Topup' });
    expect(uri).toContain('pa=amarmgr229-2%40okhdfcbank');
    expect(uri).toContain('am=250');
    expect(uri).toContain('cu=INR');

    expect(utrNumberSchema.safeParse('4321-9876-5432').success).toBe(true);
    expect(utrNumberSchema.safeParse('12345678').success).toBe(false);
    expect(utrNumberSchema.safeParse('UTR123456789').success).toBe(false);
    expect(
      adminCancelMatchSchema.safeParse({
        match_id: '550e8400-e29b-41d4-a716-446655440099',
        reason: 'Custom room server reset',
        refund_registrations: true,
      }).success
    ).toBe(true);

    expect(
      walletTopupRequestSchema.safeParse({
        amount_inr: 200,
        utr_number: '432198765432',
      }).success
    ).toBe(true);
    expect(
      walletTopupRequestSchema.safeParse({
        amount_inr: 10,
        utr_number: '432198765432',
      }).success
    ).toBe(true);
    expect(
      walletTopupRequestSchema.safeParse({
        amount_inr: 15,
        utr_number: '432198765432',
      }).success
    ).toBe(false);
    expect(
      walletTopupRequestSchema.safeParse({
        amount_inr: 9,
        utr_number: '432198765432',
      }).success
    ).toBe(false);
    expect(
      walletTopupRequestSchema.safeParse({
        amount_inr: 15.5,
        utr_number: '432198765432',
      }).success
    ).toBe(false);
    expect(
      walletTopupRequestSchema.safeParse({
        amount_inr: 5,
        utr_number: '432198765432',
      }).success
    ).toBe(false);
  });

  it('verifies image magic bytes and rejects spoofed SVG/HTML/PHP/executable uploads', () => {
    const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);
    expect(inspectImageMagicBytes(validPng)).toBe('image/png');

    const validJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
    expect(inspectImageMagicBytes(validJpeg)).toBe('image/jpeg');

    const validWebp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56,
    ]);
    expect(inspectImageMagicBytes(validWebp)).toBe('image/webp');

    const spoofedSvg = new TextEncoder().encode('<svg onload="alert(1)"><script>x</script></svg>');
    expect(inspectImageMagicBytes(spoofedSvg)).toBeNull();

    const spoofedPhp = new TextEncoder().encode('<?php system($_GET["c"]); ?>            ');
    expect(inspectImageMagicBytes(spoofedPhp)).toBeNull();

    const sanitizedSvg = sanitizeSvgMarkup('<svg onload="xss()"><script>bad()</script><a href="javascript:alert(1)">ok</a></svg>');
    expect(sanitizedSvg).not.toContain('<script');
    expect(sanitizedSvg).not.toContain('onload');
    expect(sanitizedSvg).not.toContain('javascript:');
  });

  it('prevents path traversal, CSV formula injection, PostgREST filter injection, and SSRF push URLs', () => {
    const safePath = buildSafeStoragePath({
      ownerPrefix: 'user-123',
      folder: '../../etc/passwd',
      mime: 'image/png',
      allowedFolders: ['qr-codes', 'banners'],
    });
    expect(safePath.startsWith('user-123/')).toBe(true);
    expect(safePath).not.toContain('..');
    expect(safePath.endsWith('.png')).toBe(true);

    expect(escapeCsvCell('=CMD|"/C calc"!A0')).toBe('"\'=CMD|""/C calc""!A0"');
    expect(escapeCsvCell('+1+1')).toBe("'+1+1");
    expect(escapeCsvCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(escapeCsvCell('Team, Alpha')).toBe('"Team, Alpha"');

    expect(sanitizePostgrestFilterTerm('alpha,username.neq.null)')).toBe('alpha username.neq.null');
    expect(isUuid('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
    expect(isUuid('not-a-uuid')).toBe(false);

    expect(isValidHttpsPushEndpoint('https://fcm.googleapis.com/fcm/send/abc123')).toBe(true);
    expect(isValidHttpsPushEndpoint('http://127.0.0.1:8080/hook')).toBe(false);
    expect(isValidHttpsPushEndpoint('https://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isValidHttpsPushEndpoint('https://192.168.1.1/admin')).toBe(false);
  });

  it('resolves Cloudflare client IP and proxy context headers safely', () => {
    vi.stubEnv('CLOUDFLARE_ORIGIN_GUARD', 'true');
    vi.stubEnv('CLOUDFLARE_ORIGIN_SECRET', 'test-origin-secret');
    const headers = new Headers({
      'cf-connecting-ip': '203.0.113.45',
      'cf-ray': '89abc123def-BOM',
      'cf-ipcountry': 'IN',
      'x-cf-origin-secret': 'test-origin-secret',
      'x-forwarded-for': '10.0.0.1',
    });
    expect(resolveClientIp(headers)).toBe('203.0.113.45');
    const ctx = resolveCloudflareContext(headers);
    expect(ctx.isProxiedByCloudflare).toBe(true);
    expect(ctx.country).toBe('IN');
    expect(ctx.cfRay).toBe('89abc123def-BOM');
    vi.unstubAllEnvs();
  });

  it('enforces wallet withdrawal, admin adjustment, and match refund schema security', () => {
    // Withdrawal must be >= 50 and a multiple of 50 (50, 100, 150, 200...)
    expect(
      withdrawalRequestSchema.safeParse({
        amount: 40,
        phone_number: '9876543210',
        account_holder_name: 'Aryan Player',
        upi_id: 'player@okicici',
      }).success
    ).toBe(false);
    expect(
      withdrawalRequestSchema.safeParse({
        amount: 75,
        phone_number: '9876543210',
        account_holder_name: 'Aryan Player',
        upi_id: 'player@okicici',
      }).success
    ).toBe(false);
    expect(
      withdrawalRequestSchema.safeParse({
        amount: 50,
        phone_number: '9876543210',
        account_holder_name: 'Aryan Player',
        upi_id: 'player@okicici',
        idempotency_key: 'wd-50',
      }).success
    ).toBe(true);
    expect(
      withdrawalRequestSchema.safeParse({
        amount: 150,
        phone_number: '9876543210',
        account_holder_name: 'Aryan Player',
        upi_id: 'player@okicici',
        idempotency_key: 'wd-150',
      }).success
    ).toBe(true);

    // Manual admin adjustments must require valid integer > 0 and 5+ char reason
    expect(
      adminWalletAdjustSchema.safeParse({
        user_id: '550e8400-e29b-41d4-a716-446655440000',
        direction: 'credit',
        amount: 100,
        reason: 'ok',
      }).success
    ).toBe(false);
    expect(
      adminWalletAdjustSchema.safeParse({
        user_id: '550e8400-e29b-41d4-a716-446655440000',
        direction: 'debit',
        token_currency: 'A',
        amount: -50,
        reason: 'Valid reason check',
      }).success
    ).toBe(false);
    expect(
      adminWalletAdjustSchema.safeParse({
        user_id: '550e8400-e29b-41d4-a716-446655440000',
        direction: 'credit',
        token_currency: 'AR',
        amount: 50,
        reason: 'Match discrepancy verified credit',
      }).success
    ).toBe(true);

    expect(
      matchRefundSchema.safeParse({
        registration_id: '550e8400-e29b-41d4-a716-446655440000',
        reason: 'Custom room cancelled due to server issue',
      }).success
    ).toBe(true);
  });

  it('enforces compulsory TOTP MFA for admins, optional for normal users, and AAL2 for sensitive operations', async () => {
    const createMockSupabase = (opts: {
      currentLevel: 'aal1' | 'aal2';
      nextLevel: 'aal1' | 'aal2';
      totpFactors: Array<{ id: string; status: 'verified' | 'unverified'; friendly_name?: string; factor_type?: string; created_at?: string }>;
      roles?: string[];
    }) =>
      ({
        auth: {
          mfa: {
            getAuthenticatorAssuranceLevel: async () => ({
              data: { currentLevel: opts.currentLevel, nextLevel: opts.nextLevel },
              error: null,
            }),
            listFactors: async () => ({
              data: {
                all: opts.totpFactors.map((f) => ({ ...f, factor_type: f.factor_type ?? 'totp', created_at: f.created_at ?? '2026-12-01T00:00:00Z' })),
                totp: opts.totpFactors.map((f) => ({ ...f, factor_type: 'totp', created_at: f.created_at ?? '2026-12-01T00:00:00Z' })),
              },
              error: null,
            }),
          },
        },
        from: () => ({
          select: () => ({
            eq: async () => ({ data: (opts.roles ?? []).map((r) => ({ role: r })) }),
          }),
        }),
      }) as never;

    // 1. Admin without verified TOTP -> mandatory enroll + rejected from sensitive actions
    const adminNoMfa = createMockSupabase({ currentLevel: 'aal1', nextLevel: 'aal1', totpFactors: [], roles: ['super_admin'] });
    const adminNoMfaState = await getServerMfaState(adminNoMfa, true);
    expect(adminNoMfaState.requiresAdminEnrollment).toBe(true);
    expect((await checkSensitiveOperationAal2(adminNoMfa, 'admin-1')).code).toBe('ADMIN_MFA_ENROLL_REQUIRED');

    // 2. Admin with only unverified factor -> still treated as unenrolled
    const adminUnverified = createMockSupabase({
      currentLevel: 'aal1',
      nextLevel: 'aal1',
      totpFactors: [{ id: 'f1', status: 'unverified' }],
      roles: ['tournament_manager'],
    });
    expect((await getServerMfaState(adminUnverified, true)).requiresAdminEnrollment).toBe(true);

    // 3. Admin with verified TOTP at AAL1 -> OTP verify required, sensitive ops blocked
    const adminAal1 = createMockSupabase({
      currentLevel: 'aal1',
      nextLevel: 'aal2',
      totpFactors: [{ id: 'f1', status: 'verified', friendly_name: 'Google Authenticator' }],
      roles: ['super_admin'],
    });
    expect((await getServerMfaState(adminAal1, true)).requiresOtpVerification).toBe(true);
    expect((await checkSensitiveOperationAal2(adminAal1, 'admin-1')).code).toBe('MFA_AAL2_REQUIRED');

    // 4. Admin upgraded to AAL2 -> allowed
    const adminAal2 = createMockSupabase({
      currentLevel: 'aal2',
      nextLevel: 'aal2',
      totpFactors: [{ id: 'f1', status: 'verified', friendly_name: 'Google Authenticator' }],
      roles: ['super_admin'],
    });
    expect((await checkSensitiveOperationAal2(adminAal2, 'admin-1')).allowed).toBe(true);

    // 5. Normal user without MFA (skipped optional setup) -> allowed normally
    const userNoMfa = createMockSupabase({ currentLevel: 'aal1', nextLevel: 'aal1', totpFactors: [], roles: [] });
    expect((await getServerMfaState(userNoMfa, false)).requiresAdminEnrollment).toBe(false);
    expect((await checkSensitiveOperationAal2(userNoMfa, 'user-1')).allowed).toBe(true);

    // 6. Normal user with verified TOTP at AAL1 -> sensitive ops blocked with MFA_AAL2_REQUIRED
    const userAal1 = createMockSupabase({
      currentLevel: 'aal1',
      nextLevel: 'aal2',
      totpFactors: [{ id: 'f2', status: 'verified' }],
      roles: [],
    });
    expect((await checkSensitiveOperationAal2(userAal1, 'user-1')).code).toBe('MFA_AAL2_REQUIRED');
  });

  it('normalizes formatDateTime AM/PM casing and evaluates payment policy flags cleanly', () => {
    const formatted = formatDateTime('2026-12-10T20:00:00.000Z', 'en', 'Asia/Kolkata');
    expect(formatted).toMatch(/\b(AM|PM)$/);
    expect(formatted).not.toMatch(/\b(am|pm)$/);

    const prevReal = process.env.NEXT_PUBLIC_REAL_INR_ENABLED;
    const prevQr = process.env.NEXT_PUBLIC_ALLOW_DIRECT_QR_MATCH_ENTRY;
    try {
      process.env.NEXT_PUBLIC_REAL_INR_ENABLED = 'false';
      process.env.NEXT_PUBLIC_ALLOW_DIRECT_QR_MATCH_ENTRY = 'true';
      expect(isRealInrMovementEnabled()).toBe(false);
      expect(isDirectQrMatchEntryAllowed()).toBe(false);

      process.env.NEXT_PUBLIC_REAL_INR_ENABLED = 'true';
      expect(isRealInrMovementEnabled()).toBe(true);
      expect(isDirectQrMatchEntryAllowed()).toBe(true);
    } finally {
      if (prevReal === undefined) delete process.env.NEXT_PUBLIC_REAL_INR_ENABLED;
      else process.env.NEXT_PUBLIC_REAL_INR_ENABLED = prevReal;
      if (prevQr === undefined) delete process.env.NEXT_PUBLIC_ALLOW_DIRECT_QR_MATCH_ENTRY;
      else process.env.NEXT_PUBLIC_ALLOW_DIRECT_QR_MATCH_ENTRY = prevQr;
    }
  });

  it('sorts soonest-starting upcoming matches first and validates Team vs Team rosters', () => {
    const now = Date.now();
    const sorted = sortTournamentsBySoonest([
      { id: 'done', start_at: new Date(now + 2 * 60_000).toISOString(), status: 'completed' },
      { id: 'later', start_at: new Date(now + 90 * 60_000).toISOString(), status: 'open' },
      { id: 'soon5', start_at: new Date(now + 5 * 60_000).toISOString(), status: 'open' },
      { id: 'soon20', start_at: new Date(now + 20 * 60_000).toISOString(), status: 'open' },
    ]);
    expect(sorted.map((t) => t.id)).toEqual(['soon5', 'soon20', 'later', 'done']);

    const validEntry = quickTournamentEntrySchema.safeParse({
      tournamentId: '550e8400-e29b-41d4-a716-446655440099',
      freefireIgn: 'CAPTAIN_OP',
      freefireUid: '2145987612',
      teamName: 'Team Booyah',
      tokenCurrency: 'A',
      seatNumber: 3,
      rosterPlayers: [
        { ign: 'CAPTAIN_OP', uid: '2145987612' },
        { ign: 'RUSHER_2', uid: '2145987613' },
        { ign: 'SNIPER_3', uid: '2145987614' },
        { ign: 'SUPP_4', uid: '2145987615' },
      ],
    });
    expect(validEntry.success).toBe(true);
    expect(validEntry.success && validEntry.data.seatNumber).toBe(3);

    expect(
      quickTournamentEntrySchema.safeParse({
        tournamentId: '550e8400-e29b-41d4-a716-446655440099',
        freefireIgn: 'CAPTAIN_OP',
        freefireUid: '2145987612',
        seatNumber: 0,
      }).success
    ).toBe(false);

    const invalidRoster = quickTournamentEntrySchema.safeParse({
      tournamentId: '550e8400-e29b-41d4-a716-446655440099',
      freefireIgn: 'CAPTAIN_OP',
      freefireUid: '2145987612',
      rosterPlayers: [{ ign: 'BAD_UID', uid: '12' }],
    });
    expect(invalidRoster.success).toBe(false);

    expect(
      tournamentUpsertSchema.safeParse({
        slug: 'team-vs-team-4v4',
        title_en: '4v4 Team vs Team Slot',
        title_hi: '4v4 टीम बनाम टीम',
        description_en: 'Team vs Team match',
        description_hi: 'टीम बनाम टीम',
        mode: 'squad',
        game_mode: 'clash_squad',
        is_team_vs_team: true,
        entry_fee: 100,
        winning_prize_tokens: 180,
        map: 'Bermuda',
        status: 'registration_open',
        maximum_slots: 2,
        registration_start: new Date(now).toISOString(),
        registration_end: new Date(now + 45 * 60_000).toISOString(),
        start_at: new Date(now + 60 * 60_000).toISOString(),
        rules_en: 'Standard rules',
        rules_hi: 'मानक नियम',
        reward_description_en: '180 A Tokens',
        reward_description_hi: '180 ए टोकन',
      }).success
    ).toBe(true);

    expect(
      matchUpsertSchema.safeParse({
        tournament_id: '550e8400-e29b-41d4-a716-446655440099',
        match_number: 1,
        map: 'Bermuda',
        is_team_vs_team: true,
        scheduled_at: new Date(now + 60 * 60_000).toISOString(),
        room_release_at: new Date(now + 40 * 60_000).toISOString(),
      }).success
    ).toBe(true);
  });
});
