/**
 * File: tests/unit/staff-admin-and-freefire-api.test.ts
 * Purpose: Vitest automated unit & regression test suite validating Staff Admin & Father Admin Session RBAC, sia...
 * Directives: module entrypoint | Suites: Staff Admin & Father Admin Session RBAC, siambhau/FreeFireApi...
 * Key internal imports: @/lib/auth/ffadmin, @/lib/permissions/roles, @/features/admin/staff-quotas, @/l...
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Executed via `npm test` / CI to verify security rules, caching, validation, and regressions.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createFfadminSessionToken,
  verifyFfadminSessionToken,
} from '@/lib/auth/ffadmin';
import {
  hasCapability,
  isStaffAllowedAdminPath,
} from '@/lib/permissions/roles';
import { setStaffQuotaLimits, validateStaffTournamentBudget } from '@/features/admin/staff-quotas';
import {
  isValidFreeFireUid,
  lookupFreeFirePlayer,
  normalizeFreeFireRegion,
  normalizeGamesKinboPlayerPayload,
  normalizeSiamBhauPlayerPayload,
  parseFreeFireApiKeys,
  resetFreeFireKeyPoolForTests,
  resetFreeFireMemoryCacheOnlyForTests,
  sanitizeFreeFireUid,
  selectRoundRobinApiKeyOrder,
} from '@/lib/freefire/freefire-api';
import { getFreeFireUidCacheFilePath } from '@/lib/freefire/uid-lookup-cache';

afterEach(() => {
  resetFreeFireKeyPoolForTests();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('Staff Admin & Father Admin Session RBAC', () => {
  it('distinguishes super_admin (Father Admin) and staff_admin cookie tokens cleanly', () => {
    const fatherToken = createFfadminSessionToken('Aryan Singh', { role: 'super_admin' });
    const fatherParsed = verifyFfadminSessionToken(fatherToken);
    expect(fatherParsed.valid).toBe(true);
    expect(fatherParsed.role).toBe('super_admin');
    expect(fatherParsed.username).toBe('Aryan Singh');

    const staffToken = createFfadminSessionToken('match_host_1', {
      role: 'staff_admin',
      staffId: '11111111-1111-4111-8111-111111111111',
      fixedEmail: 'staff1@gmail.com',
    });
    const staffParsed = verifyFfadminSessionToken(staffToken);
    expect(staffParsed.valid).toBe(true);
    expect(staffParsed.role).toBe('staff_admin');
    expect(staffParsed.fixedEmail).toBe('staff1@gmail.com');
    expect(staffParsed.staffId).toBe('11111111-1111-4111-8111-111111111111');
  });

  it('strictly limits staff_admin capabilities to match operations only', () => {
    expect(hasCapability(['staff_admin'], 'manage_tournaments')).toBe(true);
    expect(hasCapability(['staff_admin'], 'manage_registrations')).toBe(true);
    expect(hasCapability(['staff_admin'], 'manage_matches')).toBe(true);
    expect(hasCapability(['staff_admin'], 'manage_room_credentials')).toBe(true);
    expect(hasCapability(['staff_admin'], 'manage_results')).toBe(true);
    expect(hasCapability(['staff_admin'], 'manage_disputes')).toBe(true);
    expect(hasCapability(['staff_admin'], 'manage_media')).toBe(true);

    // Strictly denied Father Admin capabilities:
    expect(hasCapability(['staff_admin'], 'manage_staff_admins')).toBe(false);
    expect(hasCapability(['staff_admin'], 'manage_wallet_payouts')).toBe(false);
    expect(hasCapability(['staff_admin'], 'manage_players_moderate')).toBe(false);
    expect(hasCapability(['staff_admin'], 'manage_roles')).toBe(false);
    expect(hasCapability(['staff_admin'], 'manage_site_settings')).toBe(false);
    expect(hasCapability(['staff_admin'], 'manage_announcements')).toBe(false);

    // Father Admin retains everything:
    expect(hasCapability(['super_admin'], 'manage_staff_admins')).toBe(true);
    expect(hasCapability(['super_admin'], 'manage_wallet_payouts')).toBe(true);
    expect(hasCapability(['super_admin'], 'manage_site_settings')).toBe(true);
  });

  it('restricts staff_admin admin subpaths at Edge and layout level', () => {
    expect(isStaffAllowedAdminPath('')).toBe(true);
    expect(isStaffAllowedAdminPath('/tournaments')).toBe(true);
    expect(isStaffAllowedAdminPath('/matches')).toBe(true);
    expect(isStaffAllowedAdminPath('/registrations')).toBe(true);
    expect(isStaffAllowedAdminPath('/results')).toBe(true);
    expect(isStaffAllowedAdminPath('/disputes')).toBe(true);
    expect(isStaffAllowedAdminPath('/media')).toBe(true);

    expect(isStaffAllowedAdminPath('/staff')).toBe(false);
    expect(isStaffAllowedAdminPath('/payouts')).toBe(false);
    expect(isStaffAllowedAdminPath('/payments')).toBe(false);
    expect(isStaffAllowedAdminPath('/tokens')).toBe(false);
    expect(isStaffAllowedAdminPath('/ledger')).toBe(false);
    expect(isStaffAllowedAdminPath('/controls')).toBe(false);
    expect(isStaffAllowedAdminPath('/players')).toBe(false);
    expect(isStaffAllowedAdminPath('/cms')).toBe(false);
    expect(isStaffAllowedAdminPath('/logs')).toBe(false);
    expect(isStaffAllowedAdminPath('/notifications')).toBe(false);
    expect(isStaffAllowedAdminPath('/announcements')).toBe(false);
    expect(isStaffAllowedAdminPath('/support')).toBe(false);
  });

  it('validates fixed staff match creation limits and assigned token budgets cleanly', async () => {
    const preview = await setStaffQuotaLimits({
      staffId: '11111111-1111-4111-8111-111111111111',
      maxMatchesLimit: 5,
      assignedTokensLimit: 500,
    });
    expect(preview.max_matches_limit).toBe(5);
    expect(preview.assigned_tokens_limit).toBe(500);

    const overBudget = await validateStaffTournamentBudget({
      staffId: '11111111-1111-4111-8111-111111111111',
      plannedPrizeTokens: 1500,
      isNewTournament: true,
    });
    expect(overBudget.ok).toBe(false);

    const withinBudget = await validateStaffTournamentBudget({
      staffId: '11111111-1111-4111-8111-111111111111',
      plannedPrizeTokens: 400,
      isNewTournament: true,
    });
    expect(withinBudget.ok).toBe(true);
  });
});

describe('siambhau/FreeFireApi Plugin Integration', () => {
  it('sanitizes and validates numeric Free Fire UIDs and regions', () => {
    expect(sanitizeFreeFireUid(' UID 2579-249340 ')).toBe('2579249340');
    expect(isValidFreeFireUid('2579249340')).toBe(true);
    expect(isValidFreeFireUid('12345678')).toBe(true);
    expect(isValidFreeFireUid('1234567')).toBe(false);
    expect(isValidFreeFireUid('12345')).toBe(false);
    expect(normalizeFreeFireRegion('bd')).toBe('BD');
    expect(normalizeFreeFireRegion('unknown')).toBe('IND');
  });

  it('normalizes SiamBhau FreeFireInfo and BanCheck payloads cleanly', () => {
    const normalized = normalizeSiamBhauPlayerPayload(
      '2579249340',
      'IND',
      {
        basicInfo: {
          accountId: '2579249340',
          nickname: 'SiamBhauPro',
          level: 72,
          liked: 61695,
          rankingPoints: 3400,
          csRankingPoints: 140,
          releaseVersion: 'OB53',
          bannerId: 901000011,
          headPic: 902028017,
        },
        clanBasicInfo: { clanName: 'SquadWarEsports' },
        profileInfo: { avatarId: 102000022 },
      },
      {
        nickname: 'SiamBhauPro',
        ban_status: 'Not banned',
      }
    );

    expect(normalized.found).toBe(true);
    expect(normalized.nickname).toBe('SiamBhauPro');
    expect(normalized.level).toBe(72);
    expect(normalized.guildName).toBe('SquadWarEsports');
    expect(normalized.isBanned).toBe(false);
    expect(normalized.source).toBe('siambhau_freefire_api');
  });

  it('normalizes GamesKinbo /ff-info/get payloads cleanly', () => {
    const normalized = normalizeGamesKinboPlayerPayload('5153327464', 'IND', {
      AccountInfo: {
        AccountName: 'KinboChamp',
        AccountLevel: 82,
        AccountLikes: 39696,
        AccountRegion: 'IND',
        AccountSeasonId: 48,
      },
      AccountProfileInfo: {
        BrRankPoint: 5943,
        CsRankPoint: 79,
      },
      GuildInfo: {
        GuildName: 'SquadWarIND',
      },
    });

    expect(normalized.found).toBe(true);
    expect(normalized.uid).toBe('5153327464');
    expect(normalized.region).toBe('IND');
    expect(normalized.nickname).toBe('KinboChamp');
    expect(normalized.level).toBe(82);
    expect(normalized.likes).toBe(39696);
    expect(normalized.brRank).toBe(5943);
    expect(normalized.csRank).toBe(79);
    expect(normalized.guildName).toBe('SquadWarIND');
    expect(normalized.releaseVersion).toBe('S48');
    expect(normalized.source).toBe('gameskinbo_freefire_api');
  });

  it('parses multi-key lists without duplicates and rotates keys strictly round-robin with 429 failover', async () => {
    const keys = parseFreeFireApiKeys('key_a, key_b\nkey_c, key_a', 'key_d');
    expect(keys).toEqual(['key_a', 'key_b', 'key_c', 'key_d']);

    resetFreeFireKeyPoolForTests();
    expect(selectRoundRobinApiKeyOrder(keys)[0]).toBe('key_a');
    expect(selectRoundRobinApiKeyOrder(keys)[0]).toBe('key_b');
    expect(selectRoundRobinApiKeyOrder(keys)[0]).toBe('key_c');
    expect(selectRoundRobinApiKeyOrder(keys)[0]).toBe('key_d');
    expect(selectRoundRobinApiKeyOrder(keys)[0]).toBe('key_a');

    resetFreeFireKeyPoolForTests();
    vi.stubEnv('FREEFIRE_API_BASE_URL', 'https://api.gameskinbo.com');
    vi.stubEnv('FREEFIRE_API_KEYS', 'pool_k1,pool_k2,pool_k3');
    vi.stubEnv('FREEFIRE_API_KEY', '');

    const usedHeaders: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string | URL, init?: RequestInit) => {
        const hdrs = (init?.headers ?? {}) as Record<string, string>;
        const sentKey = hdrs['x-api-key'];
        usedHeaders.push(sentKey);
        if (sentKey === 'pool_k1') {
          return new Response(JSON.stringify({ error: 'Rate limit exceeded' }), {
            status: 429,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            AccountInfo: {
              AccountName: `PlayerFrom_${sentKey}`,
              AccountLevel: 65,
              AccountRegion: 'IND',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );

    // Call 1: pool_k1 hits 429 -> immediately fails over to pool_k2 within same request!
    const first = await lookupFreeFirePlayer('1234567890', 'IND');
    expect(first.found).toBe(true);
    expect(first.nickname).toBe('PlayerFrom_pool_k2');
    expect(usedHeaders).toEqual(['pool_k1', 'pool_k2']);

    // Call 2: different UID rotates round-robin cleanly to pool_k3 (and pool_k1 remains in cooldown)
    const second = await lookupFreeFirePlayer('2345678901', 'IND');
    expect(second.found).toBe(true);
    expect(second.nickname).toBe('PlayerFrom_pool_k3');
    expect(usedHeaders).toEqual(['pool_k1', 'pool_k2', 'pool_k3']);

    // Call 3: wraps to pool_k2 directly because pool_k1 is still cooling down
    const third = await lookupFreeFirePlayer('3456789012', 'IND');
    expect(third.found).toBe(true);
    expect(third.nickname).toBe('PlayerFrom_pool_k2');
  });

  it('proactively enforces 5 requests/minute cap per key without failing lookup when other keys are available', async () => {
    resetFreeFireKeyPoolForTests();
    vi.stubEnv('FREEFIRE_API_BASE_URL', 'https://api.gameskinbo.com');
    vi.stubEnv('FREEFIRE_API_KEYS', 'cap_k1,cap_k2');
    vi.stubEnv('FREEFIRE_API_KEY', '');

    let k1Calls = 0;
    let k2Calls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string | URL, init?: RequestInit) => {
        const sentKey = ((init?.headers ?? {}) as Record<string, string>)['x-api-key'];
        if (sentKey === 'cap_k1') k1Calls += 1;
        if (sentKey === 'cap_k2') k2Calls += 1;
        return new Response(
          JSON.stringify({
            AccountInfo: {
              AccountName: `Ok_${sentKey}`,
              AccountLevel: 50,
              AccountRegion: 'IND',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );

    // Run 10 unique lookups across 2 keys -> max 5 per key!
    for (let i = 0; i < 10; i += 1) {
      const uid = `900000000${i}`;
      const res = await lookupFreeFirePlayer(uid, 'IND');
      expect(res.found).toBe(true);
    }
    expect(k1Calls).toBe(5);
    expect(k2Calls).toBe(5);

    // 11th unique lookup within the same 60s window stops cleanly without burning upstream
    const capped = await lookupFreeFirePlayer('9000000099', 'IND');
    expect(capped.found).toBe(false);
    expect(capped.message).toMatch(/5 req\/min/i);
  });

  it('deduplicates concurrent identical UID lookups and caches 402 not-found responses', async () => {
    resetFreeFireKeyPoolForTests();
    vi.stubEnv('FREEFIRE_API_BASE_URL', 'https://api.gameskinbo.com');
    vi.stubEnv('FREEFIRE_API_KEYS', 'dedup_k1');
    vi.stubEnv('FREEFIRE_API_KEY', '');

    let fetchCount = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        fetchCount += 1;
        await new Promise((r) => setTimeout(r, 15));
        return new Response(JSON.stringify({ error: 'Account not found' }), {
          status: 402,
          headers: { 'Content-Type': 'application/json' },
        });
      })
    );

    const [a, b] = await Promise.all([
      lookupFreeFirePlayer('7766554433', 'IND'),
      lookupFreeFirePlayer('7766554433', 'IND'),
    ]);
    expect(a.found).toBe(false);
    expect(b.found).toBe(false);
    expect(fetchCount).toBe(1);

    const c = await lookupFreeFirePlayer('7766554433', 'IND');
    expect(c.found).toBe(false);
    expect(c.cached).toBe(true);
    expect(fetchCount).toBe(1);
  });

  it('persists checked valid and invalid UIDs to disk cache file so cold restarts never repeat API calls', async () => {
    resetFreeFireKeyPoolForTests();
    vi.stubEnv('FREEFIRE_API_BASE_URL', 'https://api.gameskinbo.com');
    vi.stubEnv('FREEFIRE_API_KEYS', 'persist_k1');
    vi.stubEnv('FREEFIRE_API_KEY', '');

    let fetchCount = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        fetchCount += 1;
        if (String(url).includes('6655443322')) {
          return new Response(JSON.stringify({ error: 'Account not found' }), {
            status: 402,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            AccountInfo: {
              AccountName: 'CachedWinner',
              AccountLevel: 71,
              AccountRegion: 'IND',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );

    const invalidFirst = await lookupFreeFirePlayer('6655443322', 'IND');
    expect(invalidFirst.found).toBe(false);
    expect(fetchCount).toBe(1);

    const validFirst = await lookupFreeFirePlayer('6655443399', 'IND');
    expect(validFirst.found).toBe(true);
    expect(validFirst.nickname).toBe('CachedWinner');
    expect(fetchCount).toBe(2);

    const cacheFilePath = getFreeFireUidCacheFilePath();
    expect(fs.existsSync(cacheFilePath)).toBe(true);

    // Simulate process cold-start (clear L1 memory cache while preserving disk file)
    resetFreeFireMemoryCacheOnlyForTests();

    const invalidReplay = await lookupFreeFirePlayer('6655443322', 'IND');
    expect(invalidReplay.found).toBe(false);
    expect(invalidReplay.cached).toBe(true);

    const validReplay = await lookupFreeFirePlayer('6655443399', 'IND');
    expect(validReplay.found).toBe(true);
    expect(validReplay.nickname).toBe('CachedWinner');
    expect(validReplay.cached).toBe(true);
    expect(fetchCount).toBe(2);
  });
});
