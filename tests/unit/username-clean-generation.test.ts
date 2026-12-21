/**
 * File: tests/unit/username-clean-generation.test.ts
 * Purpose: Vitest automated unit & regression test suite validating Clean & Easy Username Assignment.
 * Directives: module entrypoint | Suites: Clean & Easy Username Assignment.
 * Key internal imports: @/lib/utilities/username.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Executed via `npm test` / CI to verify security rules, caching, validation, and regressions.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { describe, expect, it } from 'vitest';
import {
  allocateUniqueUsername,
  buildBaseUsernameFromName,
  isLegacyAutoUsername,
  pickPreferredUsernameSource,
} from '@/lib/utilities/username';

describe('Clean & Easy Username Assignment', () => {
  it('strips legacy _hex UUID tails and email noise to build readable handles', () => {
    expect(buildBaseUsernameFromName('Aryan Singh')).toBe('aryan_singh');
    expect(buildBaseUsernameFromName('aryan_raj_5e30a2')).toBe('aryan_raj');
    expect(buildBaseUsernameFromName('akash_kumar_3710df')).toBe('akash_kumar');
    expect(buildBaseUsernameFromName('amar_199d7c')).toBe('amar');
    expect(buildBaseUsernameFromName('alfejmansuri99_135a0b')).toBe('alfejmansuri99');
    expect(buildBaseUsernameFromName('ag7829496_f116b9')).toBe('ag78');
    expect(buildBaseUsernameFromName('322323')).toBe('player');
    expect(buildBaseUsernameFromName('', 'rahul.verma@gmail.com')).toBe('rahul_verma');
    expect(buildBaseUsernameFromName('Ajay Gupta', 'ag7829496@gmail.com')).toBe('ajay_gupta');
  });

  it('detects ugly legacy auto-generated usernames accurately without flagging normal words', () => {
    expect(isLegacyAutoUsername('ag7829496_f116b9')).toBe(true);
    expect(isLegacyAutoUsername('aryan_raj_5e30a2')).toBe(true);
    expect(isLegacyAutoUsername('amar_199d7c')).toBe(true);
    expect(isLegacyAutoUsername('322323')).toBe(true);
    expect(isLegacyAutoUsername('')).toBe(true);

    expect(isLegacyAutoUsername('aryan_singh')).toBe(false);
    expect(isLegacyAutoUsername('aryan_singh_1')).toBe(false);
    expect(isLegacyAutoUsername('john_decade')).toBe(false);
    expect(isLegacyAutoUsername('alfejmansuri99')).toBe(false);
  });

  it('prefers real full names or IGNs over raw digit-heavy handles', () => {
    expect(
      pickPreferredUsernameSource(['', 'TR AMAR', 'amar998_e84661'])
    ).toBe('TR AMAR');

    expect(
      pickPreferredUsernameSource(['322323', null, 'rohit@gmail.com', 'aryan_singh_a58aff'])
    ).toBe('rohit@gmail.com');

    expect(
      pickPreferredUsernameSource([null, undefined, '322323'])
    ).toBe('player');
  });

  it('assigns clean sequential numeric suffixes on collision with no hex hashes', async () => {
    const existingRows = [
      { id: 'u1', username: 'aryan_raj' },
      { id: 'u2', username: 'aryan_raj_1' },
      { id: 'u3', username: 'aryan_raj_2' },
    ];
    const mockDb = {
      from: () => ({
        select: () => ({
          ilike: () => ({
            limit: async () => ({ data: existingRows }),
          }),
        }),
      }),
    };

    const nextHandle = await allocateUniqueUsername(mockDb as never, 'aryan_raj_5e30a2', 'u4');
    expect(nextHandle).toBe('aryan_raj_3');

    const freshHandle = await allocateUniqueUsername(
      {
        from: () => ({
          select: () => ({
            ilike: () => ({
              limit: async () => ({ data: [] }),
            }),
          }),
        }),
      } as never,
      'Amar',
      'u5'
    );
    expect(freshHandle).toBe('amar');
  });
});
