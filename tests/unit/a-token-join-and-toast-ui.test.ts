/**
 * File: tests/unit/a-token-join-and-toast-ui.test.ts
 * Kya Kam Hai (Job): Verifies friendly match-join error formatting, A-token join balance parity (no reserved double-subtraction), and upgraded toast popup CSS/layout rules.
 * Controls Features: Dual-Token (A / AR) match entry UX, non-overlapping right-aligned toast close button, clean error titles & descriptions.
 * Runtime Scope: Vitest Unit Tests | Squad War Platform.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatJoinError } from '@/lib/utilities/error-message';

describe('A-token match join & toast popup UI', () => {
  it('formats raw RPC errors into clean title/description without leaking machine prefixes', () => {
    const aErr = formatJoinError('INSUFFICIENT_A_TOKENS: Need 50 available A Tokens (Available: 0)');
    expect(aErr.code).toBe('INSUFFICIENT_A_TOKENS');
    expect(aErr.title).toBe('Not Enough A Tokens');
    expect(aErr.description).toContain('Need 50 A Tokens to join (Available: 0).');
    expect(aErr.description).toContain('AR Tokens');
    expect(aErr.message).not.toContain('INSUFFICIENT_A_TOKENS:');

    const arErr = formatJoinError('INSUFFICIENT_AR_TOKENS: Need 100 AR Tokens (Available: 20)');
    expect(arErr.code).toBe('INSUFFICIENT_AR_TOKENS');
    expect(arErr.title).toBe('Not Enough AR Tokens');
    expect(arErr.description).toContain('Need 100 AR Tokens to join (Available: 20).');
    expect(arErr.description).toContain('A Tokens');
    expect(arErr.message).not.toContain('INSUFFICIENT_AR_TOKENS:');

    const generic = formatJoinError('SEAT_TAKEN: Seat #2 is no longer available');
    expect(generic.code).toBe('SEAT_TAKEN');
    expect(generic.title).toBe('Seat Already Taken');
    expect(generic.description).toBe('Seat #2 is no longer available');
    expect(generic.message).not.toContain('SEAT_TAKEN:');

    const fallback = formatJoinError('');
    expect(fallback.code).toBeNull();
    expect(fallback.title).toBe('Could Not Join Match');
  });

  it('keeps A-token match join free of reserved_balance double-subtraction and exposes clear A/AR options', () => {
    const migrationSql = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/20261225_player_actions_no_aal2.sql'),
      'utf8'
    );
    expect(migrationSql).toContain('v_available_a := GREATEST(0, COALESCE(v_wallet.balance, 0));');
    expect(migrationSql).not.toContain('COALESCE(v_wallet.balance, 0) - COALESCE(v_wallet.reserved_balance, 0)');

    const modalSource = readFileSync(
      resolve(process.cwd(), 'src/components/tournament/quick-enroll-modal.tsx'),
      'utf8'
    );
    expect(modalSource).toContain("fetch('/api/v1/referrals?summary=1', { cache: 'no-store' })");
    expect(modalSource).toContain('Entry Balance');
    expect(modalSource).toContain('Win / Withdraw');
    expect(modalSource).toContain('Using winning A Tokens directly — no withdraw needed.');
    expect(modalSource).toContain('toast.error(parsedErr.title');

    const walletSource = readFileSync(
      resolve(process.cwd(), 'src/components/dashboard/wallet-ledger-client.tsx'),
      'utf8'
    );
    expect(walletSource).toContain('Join matches or withdraw');
  });

  it('mounts AppToaster with right-aligned inline close button and glass styling', () => {
    const layoutSource = readFileSync(
      resolve(process.cwd(), 'src/app/[locale]/layout.tsx'),
      'utf8'
    );
    expect(layoutSource).toContain('<AppToaster />');

    const toasterSource = readFileSync(
      resolve(process.cwd(), 'src/components/ui/app-toaster.tsx'),
      'utf8'
    );
    expect(toasterSource).toContain('ax-toast-icon-error');
    expect(toasterSource).toContain('ax-toast-close');

    const cssSource = readFileSync(resolve(process.cwd(), 'src/app/globals.css'), 'utf8');
    expect(cssSource).toContain('[data-sonner-toast].ax-toast [data-close-button].ax-toast-close');
    expect(cssSource).toContain('left: auto !important;');
    expect(cssSource).toContain('right: 12px !important;');
    expect(cssSource).toContain('padding: 13px 46px 13px 14px !important;');
  });
});
