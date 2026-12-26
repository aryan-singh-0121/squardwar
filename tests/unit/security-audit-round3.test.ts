/**
 * File: tests/unit/security-audit-round3.test.ts
 * Kya Kam Hai (Job): Regression suite for round-3 defensive security fixes (Host header allowlist, passcode rate limiting, admin privilege escalation/self-lockout guards, support chat validation, CSPRNG, and frozen-account UID lookup blocking).
 * Runtime Scope: Vitest Unit Tests | Squad War Platform.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveRequestSiteUrl } from '@/lib/seo/metadata';

describe('Round-3 defensive security hardening', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('rejects lookalike attacker subdomains containing squadwar/squardwar on multi-tenant hosts', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://squad-war-wheat.vercel.app');

    expect(resolveRequestSiteUrl('evil-squadwar.vercel.app', 'https')).toBe(
      'https://squad-war-wheat.vercel.app'
    );
    expect(resolveRequestSiteUrl('attacker-squardwar.up.railway.app', 'https')).toBe(
      'https://squad-war-wheat.vercel.app'
    );
    expect(resolveRequestSiteUrl('phish-squadwar.onrender.com', 'https')).toBe(
      'https://squad-war-wheat.vercel.app'
    );
    expect(resolveRequestSiteUrl('evil-squardwar.workers.dev', 'https')).toBe(
      'https://squad-war-wheat.vercel.app'
    );

    // Explicit legitimate aliases continue working identically
    expect(resolveRequestSiteUrl('squadwar.vercel.app', 'https')).toBe('https://squadwar.vercel.app');
    expect(resolveRequestSiteUrl('squadwar-india.vercel.app', 'https')).toBe(
      'https://squadwar-india.vercel.app'
    );
    expect(resolveRequestSiteUrl('squardwar-production.up.railway.app', 'https')).toBe(
      'https://squardwar-production.up.railway.app'
    );
    expect(resolveRequestSiteUrl('squardwar.onrender.com', 'https')).toBe(
      'https://squardwar.onrender.com'
    );
  });

  it('uses canonical getSiteUrl() for password reset email action links instead of request Host headers', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/app/api/v1/auth/password-reset/otp/route.ts'),
      'utf8'
    );
    expect(src).toContain('const siteOrigin = getSiteUrl();');
    expect(src).not.toContain('resolveRequestSiteUrl');
  });

  it('rate-limits already-declared winner edit passcode attempts fail-closed', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/app/api/v1/admin/matches/winners/route.ts'),
      'utf8'
    );
    expect(src).toContain("'result_edit_passcode'");
    expect(src).toContain('failClosed: true');
    expect(src).toContain('RESULT_EDIT_PASSCODE_RATE_LIMITED');
  });

  it('protects super_admin accounts from lower-role moderation, self-deletion, and self-demotion', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/app/api/v1/admin/players/route.ts'),
      'utf8'
    );
    expect(src).toContain('Only a Super Admin can moderate a Super Admin account.');
    expect(src).toContain('You cannot delete your own active admin account.');
    expect(src).not.toContain('Revoke Super Admin role before deleting this account.');
    expect(src).toContain('You cannot revoke your own Super Admin role.');
    expect(src).toContain('title.length > 140 || message.length < 4 || message.length > 1000');
  });

  it('enforces UUID checks, ownership check, status enum allowlist, and rate limiting on support chat API', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/app/api/v1/support/chat/route.ts'),
      'utf8'
    );
    expect(src).toContain("hashRateLimitKey('support_chat_msg', auth.user.id)");
    expect(src).toContain('if (conversationId && !isUuid(conversationId))');
    expect(src).toContain("if (!ownedConv)");
    expect(src).toContain("!['open', 'replied', 'resolved'].includes(body.status)");
  });

  it('replaces Math.random with node:crypto CSPRNG for ticket codes and user codes and sanitizes callback errors', () => {
    const roomAccessSrc = readFileSync(
      resolve(process.cwd(), 'src/features/tournaments/room-access.ts'),
      'utf8'
    );
    expect(roomAccessSrc).toContain('crypto.randomBytes');
    expect(roomAccessSrc).not.toContain('Math.random()');

    const controlsSrc = readFileSync(
      resolve(process.cwd(), 'src/features/admin/user-controls.ts'),
      'utf8'
    );
    expect(controlsSrc).toContain('crypto.randomInt(100000, 1000000)');
    expect(controlsSrc).not.toContain('Math.random()');

    const callbackSrc = readFileSync(
      resolve(process.cwd(), 'src/app/auth/callback/route.ts'),
      'utf8'
    );
    expect(callbackSrc).toContain('.slice(0, 140)');
  });

  it('blocks frozen/paused accounts from calling external Free Fire UID verification APIs', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/app/api/v1/freefire/player/route.ts'),
      'utf8'
    );
    expect(src).toContain('getUserAdminControl(user.id)');
    expect(src).toContain('Your account is frozen by Admin. UID verification is disabled.');
  });
});
