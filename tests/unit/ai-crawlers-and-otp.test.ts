/**
 * File: tests/unit/ai-crawlers-and-otp.test.ts
 * Kya Kam Hai (Job): Vitest unit & security suite testing AI Crawler Permissions & Agentic Markdown Negotiation, OTP & Mail Transport Validation Guards.
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, Fixed-email 6-digit OTP emails (SMTP/Resend), SEO/SXO canonical metadata, JSON-LD & AI crawler headers.
 * Additional Controls: UPI QR top-up / withdrawal processing & proof flow.
 * Module script entrypoint.
 * Endpoints: /api/v1/tournaments, /api/v1/public-markdown.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import robots from '@/app/robots';
import {
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildMarkdownForPublicPath,
} from '@/lib/seo/markdown-content';
import { withdrawalRequestSchema } from '@/lib/validation/schemas';
import { OTP_SENDER_EMAIL, hasCustomMailTransportConfigured } from '@/lib/auth/mail-otp';
import { enforceEmailOtpTargetLimits } from '@/lib/auth/otp-limits';

vi.mock('@/features/tournaments/service', () => ({
  listPublicTournaments: vi.fn().mockResolvedValue({
    items: [
      {
        id: 't-1',
        slug: 'lone-wolf-1v1-test',
        title_en: 'Lone Wolf 1v1 Test Cup',
        title_hi: 'लोन वुल्फ 1v1',
        description_en: 'Competitive 1v1 Lone Wolf match',
        description_hi: '1v1 मैच',
        mode: 'solo',
        game_mode: 'custom',
        map: 'Lone Wolf',
        status: 'registration_open',
        maximum_slots: 2,
        reserved_slots: 1,
        remaining_slots: 1,
        entry_fee: 50,
        winning_prize_tokens: 96,
        registration_start: '2026-12-14T10:00:00.000Z',
        registration_end: '2026-12-15T10:00:00.000Z',
        roster_lock_at: null,
        start_at: '2026-12-15T12:00:00.000Z',
        timezone: 'Asia/Kolkata',
        banner_url: null,
        rules_en: 'Verified UID required.',
        rules_hi: 'UID अनिवार्य है।',
        reward_description_en: '96 A Tokens',
        reward_description_hi: '96 A टोकन',
        is_featured: true,
        created_by: null,
        created_at: '2026-12-14T09:00:00.000Z',
        updated_at: '2026-12-14T09:00:00.000Z',
      },
    ],
    total: 1,
  }),
  getTournamentDetailBySlug: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/features/website-editor/service', () => ({
  getPublishedSiteSettings: vi.fn().mockResolvedValue({
    site_name: 'Squad War',
    contact_config: {
      supportEmail: 'squardsupport@gmail.com',
      grievanceOfficer: 'Aryan Singh',
      grievanceEmail: 'squardsupport@gmail.com',
      responseHours: '24-48h',
    },
    homepage_config: {
      faqs: [
        {
          questionEn: 'What are AR and A Tokens?',
          questionHi: 'AR और A टोकन क्या हैं?',
          answerEn: 'AR is for match play; A Tokens are withdrawable winnings.',
          answerHi: 'AR खेलने के लिए और A टोकन निकासी के लिए हैं।',
        },
      ],
    },
  }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('AI Crawler Permissions & Agentic Markdown Negotiation', () => {
  it('explicitly allows major AI search & assistant bots in robots.txt while protecting private admin routes', async () => {
    const config = await robots();
    const rules = Array.isArray(config.rules) ? config.rules : [config.rules];
    expect(rules[0].userAgent).toBe('*');
    expect(rules[0].allow).toContain('/llms.txt');
    expect(rules[0].allow).toContain('/api/v1/tournaments');

    for (const bot of [
      'GPTBot',
      'OAI-SearchBot',
      'ChatGPT-User',
      'ClaudeBot',
      'PerplexityBot',
      'Google-Extended',
      'Applebot-Extended',
      'Meta-ExternalAgent',
    ]) {
      const rule = rules.find((r) => r.userAgent === bot);
      expect(rule, `Missing robots rule for ${bot}`).toBeDefined();
      expect(rule?.allow).toContain('/en');
      expect(rule?.allow).toContain('/llms.txt');
      expect(rule?.disallow).toContain('/en/admin');
    }
  });

  it('generates llms.txt and llms-full.txt with clear "When to Use This" guidance and live matches', async () => {
    const llms = await buildLlmsTxt('https://squad-war-wheat.vercel.app');
    expect(llms).toContain('## When to Use This');
    expect(llms).toContain('Lone Wolf 1v1 Test Cup');
    expect(llms).toContain('https://squad-war-wheat.vercel.app/api/v1/tournaments');
    expect(llms).toContain('squardsupport@gmail.com');

    const full = await buildLlmsFullTxt('https://squad-war-wheat.vercel.app');
    expect(full).toContain('What are AR and A Tokens?');
    expect(full).toContain('Detailed Tournament Breakdown (1 Active Lobbies)');
  });

  it('returns Markdown 200 for known public paths and Markdown 404 with helpful links for nonexistent paths', async () => {
    const home = await buildMarkdownForPublicPath('/', 'https://squad-war-wheat.vercel.app');
    expect(home.status).toBe(200);
    expect(home.markdown).toContain('# Squad War');

    const winnersMd = await buildMarkdownForPublicPath('/en/winners', 'https://squad-war-wheat.vercel.app');
    expect(winnersMd.status).toBe(200);
    expect(winnersMd.markdown).toContain('7-Day');
    expect(winnersMd.markdown).toContain('https://squad-war-wheat.vercel.app/en/winners');

    const missing = await buildMarkdownForPublicPath(
      '/__ora-404-probe-test',
      'https://squad-war-wheat.vercel.app'
    );
    expect(missing.status).toBe(404);
    expect(missing.markdown.length).toBeGreaterThan(20);
    expect(missing.markdown).toContain('/llms.txt');
    expect(missing.markdown).toContain('/sitemap.xml');
  });

  it('grants explicit robots.txt & /.well-known/llms.txt access to AI search & research assistants', async () => {
    const robotsConfig = await robots();
    const rules = Array.isArray(robotsConfig.rules) ? robotsConfig.rules : [robotsConfig.rules];
    const agents = new Set(
      rules.flatMap((r) => (Array.isArray(r.userAgent) ? r.userAgent : [r.userAgent]))
    );
    for (const bot of [
      'GPTBot',
      'OAI-SearchBot',
      'ChatGPT-User',
      'ClaudeBot',
      'Claude-User',
      'Claude-SearchBot',
      'PerplexityBot',
      'Perplexity-User',
      'Google-Extended',
      'Gemini-Deep-Research',
      'Grok',
      'xAI-Bot',
      'MistralAI-User',
      'DuckAssistBot',
      'Diffbot',
      'AI2Bot',
    ]) {
      expect(agents.has(bot)).toBe(true);
    }

    const aiRule = rules.find((r) => r.userAgent === 'Grok');
    expect(aiRule?.allow).toContain('/.well-known/llms.txt');
    expect(aiRule?.allow).toContain('/api/v1/public-markdown');

    const { NextRequest } = await import('next/server');
    const wellKnownRoute = await import('@/app/.well-known/llms.txt/route');
    const res = await wellKnownRoute.GET(
      new NextRequest('https://squad-war-wheat.vercel.app/.well-known/llms.txt')
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/markdown');
    expect(res.headers.get('cdn-cache-control')).toContain('s-maxage=120');
    expect(res.headers.get('vercel-cdn-cache-control')).toContain('s-maxage=120');
  });
});

describe('OTP & Mail Transport Validation Guards', () => {
  it('treats contact phone number as optional on withdrawal requests while validating entered digits', () => {
    expect(
      withdrawalRequestSchema.safeParse({
        amount: 100,
        phone_number: '',
        account_holder_name: 'Aryan Singh',
        upi_id: 'player@okicici',
      }).success
    ).toBe(true);
    expect(
      withdrawalRequestSchema.safeParse({
        amount: 100,
        phone_number: '9876543210',
        account_holder_name: 'Aryan Singh',
        upi_id: 'player@okicici',
      }).success
    ).toBe(true);
    expect(
      withdrawalRequestSchema.safeParse({
        amount: 100,
        phone_number: '12345',
        account_holder_name: 'Aryan Singh',
        upi_id: 'player@okicici',
      }).success
    ).toBe(false);
  });

  it('detects when custom mail transport (Resend, SMTP, or Gmail App Password) is configured', () => {
    vi.stubEnv('RESEND_API_KEY', '');
    vi.stubEnv('SMTP_HOST', '');
    vi.stubEnv('SMTP_USER', '');
    vi.stubEnv('SMTP_PASS', '');
    vi.stubEnv('GMAIL_SMTP_USER', '');
    vi.stubEnv('GMAIL_APP_PASSWORD', '');
    expect(hasCustomMailTransportConfigured()).toBe(false);

    vi.stubEnv('RESEND_API_KEY', 're_test_123');
    expect(hasCustomMailTransportConfigured()).toBe(true);
    expect(OTP_SENDER_EMAIL).toBe('aryanrajppm@gmail.com');
  });

  it('enforces per-email OTP rate limits for Forgot Password requests', async () => {
    const firstEmail = await enforceEmailOtpTargetLimits('otp-limit-test@gmail.com', false);
    expect(firstEmail.allowed).toBe(true);
    const cooldownEmail = await enforceEmailOtpTargetLimits('otp-limit-test@gmail.com', false);
    expect(cooldownEmail.allowed).toBe(false);
    if (!cooldownEmail.allowed) {
      expect(cooldownEmail.retryAfterSeconds).toBeGreaterThan(0);
    }
  });
});
