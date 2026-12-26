/**
 * File: tests/unit/one-time-ff-uid-lock.test.ts
 * Kya Kam Hai (Job): Vitest unit & security suite testing one-time-ff-uid-lock.test.
 * Controls Features: Free Fire UID lookup & multi-key round-robin check, Room seat booking, Team A/B selection & seat switching, MFA / AAL2 step-up enforcement.
 * Additional Controls: Player freeze, account pause & withdrawal pause toggles.
 * Symbols: state.
 * Dependencies: vitest, next/server, @/app/api/v1/freefire/player/route, @/app/api/v1/profile/route, @/app/api/v1/registrations/quick-entry/route (+1 more).
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const state = vi.hoisted(() => ({
  authUserId: '550e8400-e29b-41d4-a716-446655440010',
  profile: {
    id: '550e8400-e29b-41d4-a716-446655440010',
    username: 'aryan_singh',
    full_name: 'Aryan Singh',
    freefire_uid: null as string | null,
    game_nickname: null as string | null,
    ff_level: null as number | null,
    ff_uid_updated_at: null as string | null,
    ff_uid_change_count: 0,
    preferred_language: 'en' as const,
    account_status: 'active',
    identity_verified: false,
    identity_locked: false,
  },
  otherOwnerUid: null as string | null,
  lookupResult: {
    found: true,
    uid: '2579249340',
    region: 'IND' as const,
    nickname: 'PRO_ARYAN_FF',
    level: 68,
    likes: 12000,
    brRank: 320,
    csRank: 110,
    guildName: 'SQUADWAR',
    releaseVersion: 'OB48',
    avatarId: null,
    bannerId: null,
    headPic: null,
    banStatus: 'Not Banned',
    isBanned: false,
    source: 'gameskinbo_freefire_api' as const,
    apiConfigured: true,
    message: undefined as string | undefined,
  },
  rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
  revalidatedTags: [] as string[],
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(async () => ({
    auth: {
      getUser: async () => ({
        data: { user: { id: state.authUserId } },
        error: null,
      }),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({
          data: { currentLevel: 'aal1', nextLevel: 'aal2' },
          error: null,
        }),
        listFactors: async () => ({
          data: {
            all: [{ id: 'totp-1', status: 'verified', factor_type: 'totp', created_at: '2026-12-01T00:00:00Z' }],
            totp: [{ id: 'totp-1', status: 'verified', factor_type: 'totp', created_at: '2026-12-01T00:00:00Z' }],
          },
          error: null,
        }),
      },
    },
    from: (table: string) => ({
      select: () => ({
        eq: (col: string, val: unknown) => {
          if (table === 'profiles' && col === 'freefire_uid') {
            return {
              maybeSingle: async () => ({
                data: state.otherOwnerUid === val ? { id: '550e8400-e29b-41d4-a716-446655440099' } : null,
                error: null,
              }),
            };
          }
          return {
            single: async () => ({ data: table === 'profiles' ? state.profile : null, error: null }),
            maybeSingle: async () => {
              if (table === 'profiles') return { data: state.profile, error: null };
              if (table === 'tournaments') {
                return {
                  data: {
                    id: val,
                    mode: 'duo',
                    game_mode: 'custom',
                    custom_team_size: 2,
                    is_team_vs_team: true,
                  },
                  error: null,
                };
              }
              return { data: null, error: null };
            },
          };
        },
      }),
      update: (patch: Record<string, unknown>) => ({
        eq: () => ({
          select: () => ({
            single: async () => {
              state.profile = { ...state.profile, ...patch };
              return { data: state.profile, error: null };
            },
          }),
        }),
      }),
    }),
    rpc: async (fn: string, args: Record<string, unknown>) => {
      state.rpcCalls.push({ fn, args });
      if (fn === 'submit_quick_tournament_entry') {
        if (!state.profile.freefire_uid) {
          state.profile.freefire_uid = String(args.p_ff_uid);
          state.profile.game_nickname = String(args.p_ff_ign);
          state.profile.ff_level = typeof args.p_ff_level === 'number' ? args.p_ff_level : null;
        }
        return {
          data: {
            id: '550e8400-e29b-41d4-a716-446655440777',
            team_id: '550e8400-e29b-41d4-a716-446655440555',
            seat_number: args.p_seat_number ?? 1,
            submitted_ff_uid: args.p_ff_uid,
            submitted_ff_ign: args.p_ff_ign,
          },
          error: null,
        };
      }
      return { data: null, error: null };
    },
  })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createServiceRoleSupabaseClient: vi.fn(() => null),
}));

vi.mock('@/lib/freefire/freefire-api', () => ({
  sanitizeFreeFireUid: (raw?: string | null) => String(raw ?? '').replace(/\D/g, '').slice(0, 15),
  isValidFreeFireUid: (uid: string) => /^\d{8,15}$/.test(uid),
  normalizeFreeFireRegion: (r?: string | null) => (r ? r.toUpperCase() : 'IND'),
  lookupFreeFirePlayer: vi.fn(async (uid: string) => ({
    ...state.lookupResult,
    uid,
  })),
}));

vi.mock('@/lib/cache/tags', () => ({
  CACHE_TAGS: { tournaments: 'tournaments' },
  userSessionTag: (id: string) => `user-session:${id}`,
  revalidatePublicTag: (tag: string) => {
    state.revalidatedTags.push(tag);
  },
}));

vi.mock('@/features/tournaments/room-seats', () => ({
  getAdminAssignedRoomSeats: vi.fn(async () => []),
}));

vi.mock('@/features/tournaments/room-access', () => ({
  syncRegistrationTicketAndImmediateRoom: vi.fn(async () => ({
    roomReleasedImmediately: false,
    roomId: null,
    roomPassword: null,
  })),
}));

vi.mock('@/features/admin/user-controls', () => ({
  getUserAdminControl: vi.fn(async () => ({
    is_frozen: false,
    is_paused: false,
    freeze_reason: null,
  })),
}));

import { GET as getFreeFirePlayer } from '@/app/api/v1/freefire/player/route';
import { PATCH as patchProfile } from '@/app/api/v1/profile/route';
import { POST as postQuickEntry } from '@/app/api/v1/registrations/quick-entry/route';
import { getFreeFireUidChangeWindow } from '@/lib/freefire/profile-lock';
import { lookupFreeFirePlayer } from '@/lib/freefire/freefire-api';

describe('One-Time Free Fire UID Lock, Weekly Profile Change (1x/7d) & Level Persistence', () => {
  beforeEach(() => {
    vi.mocked(lookupFreeFirePlayer).mockClear();
    state.profile = {
      id: state.authUserId,
      username: 'aryan_singh',
      full_name: 'Aryan Singh',
      freefire_uid: null,
      game_nickname: null,
      ff_level: null,
      ff_uid_updated_at: null,
      ff_uid_change_count: 0,
      preferred_language: 'en',
      account_status: 'active',
      identity_verified: false,
      identity_locked: false,
    };
    state.otherOwnerUid = null;
    state.rpcCalls = [];
    state.revalidatedTags = [];
    state.lookupResult.found = true;
    state.lookupResult.nickname = 'PRO_ARYAN_FF';
    state.lookupResult.level = 68;
    state.lookupResult.isBanned = false;
    state.lookupResult.message = undefined;
  });

  it('allows initial UID bind, blocks manual IGN/level spoofing, and enforces 1x per 7 days verified UID change in Profile Edit', async () => {
    const firstSave = await patchProfile(
      new NextRequest('http://localhost/api/v1/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'aryan_singh',
          full_name: 'Aryan Singh',
          freefire_uid: '2579249340',
          game_nickname: '',
          preferred_language: 'en',
        }),
      })
    );
    expect(firstSave.status).toBe(200);
    const firstJson = await firstSave.json();
    expect(firstJson.verifiedFromApi).toBe(true);
    expect(firstJson.profile.freefire_uid).toBe('2579249340');
    expect(firstJson.profile.game_nickname).toBe('PRO_ARYAN_FF');
    expect(firstJson.profile.ff_level).toBe(68);
    expect(firstJson.profile.ff_uid_updated_at).toBeNull();

    // Even when TOTP is verified and session is at AAL1, changing app username succeeds without MFA/AAL2 block
    const usernameChangeSave = await patchProfile(
      new NextRequest('http://localhost/api/v1/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'aryan_pro_ff',
          full_name: 'Aryan Singh',
          freefire_uid: '2579249340',
          game_nickname: 'PRO_ARYAN_FF',
          preferred_language: 'en',
        }),
      })
    );
    expect(usernameChangeSave.status).toBe(200);
    expect((await usernameChangeSave.json()).profile.username).toBe('aryan_pro_ff');

    // Without changing UID, player cannot spoof game_nickname or ff_level manually
    const nickAttempt = await patchProfile(
      new NextRequest('http://localhost/api/v1/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'aryan_singh',
          full_name: 'Aryan Singh',
          freefire_uid: '2579249340',
          game_nickname: 'OTHER_NICK',
          preferred_language: 'en',
        }),
      })
    );
    expect(nickAttempt.status).toBe(403);
    expect((await nickAttempt.json()).code).toBe('UID_ALREADY_LOCKED');

    const levelAttempt = await patchProfile(
      new NextRequest('http://localhost/api/v1/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'aryan_singh',
          full_name: 'Aryan Singh',
          freefire_uid: '2579249340',
          game_nickname: 'PRO_ARYAN_FF',
          ff_level: 99,
          preferred_language: 'en',
        }),
      })
    );
    expect(levelAttempt.status).toBe(403);
    expect((await levelAttempt.json()).code).toBe('UID_ALREADY_LOCKED');

    // Verified UID change via Profile Edit (1st change this week -> allowed)
    state.lookupResult.nickname = 'NEW_ARYAN_FF';
    state.lookupResult.level = 74;
    const weeklyChange = await patchProfile(
      new NextRequest('http://localhost/api/v1/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'aryan_singh',
          full_name: 'Aryan Singh',
          freefire_uid: '9988776655',
          game_nickname: '',
          preferred_language: 'en',
        }),
      })
    );
    expect(weeklyChange.status).toBe(200);
    const changeJson = await weeklyChange.json();
    expect(changeJson.verifiedFromApi).toBe(true);
    expect(changeJson.uidChanged).toBe(true);
    expect(changeJson.profile.freefire_uid).toBe('9988776655');
    expect(changeJson.profile.game_nickname).toBe('NEW_ARYAN_FF');
    expect(changeJson.profile.ff_level).toBe(74);
    expect(changeJson.profile.ff_uid_change_count).toBe(1);
    expect(changeJson.profile.ff_uid_updated_at).toBeTruthy();

    // Immediate 2nd change attempt within 7 days is blocked BEFORE calling Free Fire API
    vi.mocked(lookupFreeFirePlayer).mockClear();
    const secondWeeklySwap = await patchProfile(
      new NextRequest('http://localhost/api/v1/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'aryan_singh',
          full_name: 'Aryan Singh',
          freefire_uid: '1122334455',
          game_nickname: '',
          preferred_language: 'en',
        }),
      })
    );
    expect(secondWeeklySwap.status).toBe(403);
    const cooldownBody = await secondWeeklySwap.json();
    expect(cooldownBody.code).toBe('UID_CHANGE_COOLDOWN');
    expect(cooldownBody.nextChangeAt).toBeTruthy();
    expect(lookupFreeFirePlayer).not.toHaveBeenCalled();

    // After 7 days elapse, another verified UID change succeeds
    state.profile.ff_uid_updated_at = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
    state.lookupResult.nickname = 'WEEK2_ARYAN';
    state.lookupResult.level = 81;
    const week2Change = await patchProfile(
      new NextRequest('http://localhost/api/v1/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'aryan_singh',
          full_name: 'Aryan Singh',
          freefire_uid: '1122334455',
          game_nickname: '',
          preferred_language: 'en',
        }),
      })
    );
    expect(week2Change.status).toBe(200);
    const week2Json = await week2Change.json();
    expect(week2Json.profile.freefire_uid).toBe('1122334455');
    expect(week2Json.profile.game_nickname).toBe('WEEK2_ARYAN');
    expect(week2Json.profile.ff_uid_change_count).toBe(2);
  });

  it('supports profile_change preview verification without burning cooldown until Save, and enforces 7d cooldown on lookup', async () => {
    state.profile.freefire_uid = '2579249340';
    state.profile.game_nickname = 'PRO_ARYAN_FF';
    state.profile.ff_level = 68;
    state.profile.identity_locked = true;

    state.lookupResult.nickname = 'VERIFIED_NEW_IGN';
    state.lookupResult.level = 79;

    // 1. Verify preview with intent=profile_change returns verificationToken without mutating profile yet
    const previewRes = await getFreeFirePlayer(
      new NextRequest('http://localhost/api/v1/freefire/player?uid=9988776655&region=IND&intent=profile_change', {
        headers: { 'x-real-ip': '203.0.113.10' },
      })
    );
    expect(previewRes.status).toBe(200);
    const previewBody = await previewRes.json();
    expect(previewBody.pendingProfileChange).toBe(true);
    expect(previewBody.uidLocked).toBe(false);
    expect(previewBody.verificationToken).toBeTruthy();
    expect(state.profile.freefire_uid).toBe('2579249340');
    expect(lookupFreeFirePlayer).toHaveBeenCalledTimes(1);

    // 2. Saving with the signed verificationToken updates UID even when identity_locked=true, without calling external API again
    const applyRes = await patchProfile(
      new NextRequest('http://localhost/api/v1/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'aryan_singh',
          full_name: 'Aryan Singh',
          freefire_uid: '9988776655',
          freefire_verification_token: previewBody.verificationToken,
          preferred_language: 'en',
        }),
      })
    );
    expect(applyRes.status).toBe(200);
    const applyBody = await applyRes.json();
    expect(applyBody.profile.freefire_uid).toBe('9988776655');
    expect(applyBody.profile.game_nickname).toBe('VERIFIED_NEW_IGN');
    expect(applyBody.profile.ff_level).toBe(79);
    expect(lookupFreeFirePlayer).toHaveBeenCalledTimes(1);

    // 3. Subsequent profile_change lookup within 7 days is rejected 403 UID_CHANGE_COOLDOWN without external API call
    const blockedPreview = await getFreeFirePlayer(
      new NextRequest('http://localhost/api/v1/freefire/player?uid=1122334455&region=IND&intent=profile_change', {
        headers: { 'x-real-ip': '203.0.113.10' },
      })
    );
    expect(blockedPreview.status).toBe(403);
    const blockedJson = await blockedPreview.json();
    expect(blockedJson.code).toBe('UID_CHANGE_COOLDOWN');
    expect(blockedJson.remainingLabel).toBeTruthy();
    expect(lookupFreeFirePlayer).toHaveBeenCalledTimes(1);

    // 4. Rejects unverified / not-found / banned UID swaps cleanly after cooldown clears
    state.profile.ff_uid_updated_at = null;
    state.lookupResult.found = false;
    state.lookupResult.nickname = '';
    state.lookupResult.message = 'Free Fire UID was not found in this region.';
    const notFoundSwap = await patchProfile(
      new NextRequest('http://localhost/api/v1/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'aryan_singh',
          full_name: 'Aryan Singh',
          freefire_uid: '7777666655',
          preferred_language: 'en',
        }),
      })
    );
    expect(notFoundSwap.status).toBe(400);
    expect((await notFoundSwap.json()).code).toBe('UID_NOT_FOUND');
    expect(state.profile.freefire_uid).toBe('9988776655');

    // Cooldown helper calculation checks
    const now = Date.parse('2026-12-25T12:00:00Z');
    expect(getFreeFireUidChangeWindow(null, '9988776655', now).canChange).toBe(true);
    const midWeek = getFreeFireUidChangeWindow('2026-12-23T12:00:00Z', '9988776655', now);
    expect(midWeek.canChange).toBe(false);
    expect(midWeek.cooldownActive).toBe(true);
    expect(midWeek.remainingLabel).toBe('5d');
    const expiredWeek = getFreeFireUidChangeWindow('2026-12-18T11:59:59Z', '9988776655', now);
    expect(expiredWeek.canChange).toBe(true);
  });

  it('rejects duplicate UID owned by another account with 409', async () => {
    state.otherOwnerUid = '2579249340';
    const res = await patchProfile(
      new NextRequest('http://localhost/api/v1/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'aryan_singh',
          full_name: 'Aryan Singh',
          freefire_uid: '2579249340',
          game_nickname: 'PRO_ARYAN_FF',
          preferred_language: 'en',
        }),
      })
    );
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('UID_ALREADY_IN_USE');
  });

  it('binds verified UID + nickname + level on first match join and enforces fixed identity on repeat joins', async () => {
    const firstJoin = await postQuickEntry(
      new NextRequest('http://localhost/api/v1/registrations/quick-entry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournamentId: '550e8400-e29b-41d4-a716-446655440099',
          freefireIgn: 'ManualTyped',
          freefireUid: '2579249340',
          tokenCurrency: 'A',
          seatNumber: 1,
          rosterPlayers: [
            { ign: 'ManualTyped', uid: '2579249340' },
            { ign: 'TEAMMATE_2', uid: '3344556677' },
          ],
          teamName: 'Squad Alpha',
        }),
      })
    );
    expect(firstJoin.status).toBe(201);
    const firstJoinJson = await firstJoin.json();
    expect(firstJoinJson.profileIdentity).toEqual({
      freefireUid: '2579249340',
      gameNickname: 'PRO_ARYAN_FF',
      ffLevel: 68,
    });
    expect(state.profile.freefire_uid).toBe('2579249340');
    expect(state.profile.game_nickname).toBe('PRO_ARYAN_FF');
    expect(state.profile.ff_level).toBe(68);
    expect(state.revalidatedTags).toContain(`user-session:${state.authUserId}`);

    // Repeat join with spoofed UID/IGN must automatically use the permanent saved profile UID/IGN
    const repeatJoin = await postQuickEntry(
      new NextRequest('http://localhost/api/v1/registrations/quick-entry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournamentId: '550e8400-e29b-41d4-a716-446655440099',
          freefireIgn: 'SPOOFED_NAME',
          freefireUid: '9999999999',
          tokenCurrency: 'A',
          seatNumber: 2,
          rosterPlayers: [
            { ign: 'SPOOFED_NAME', uid: '9999999999' },
            { ign: 'TEAMMATE_2', uid: '3344556677' },
          ],
          teamName: 'Squad Alpha',
        }),
      })
    );
    expect(repeatJoin.status).toBe(201);
    const secondRpc = state.rpcCalls[1];
    expect(secondRpc?.args.p_ff_uid).toBe('2579249340');
    expect(secondRpc?.args.p_ff_ign).toBe('PRO_ARYAN_FF');
    expect(secondRpc?.args.p_roster_players).toEqual([
      { ign: 'PRO_ARYAN_FF', uid: '2579249340' },
      { ign: 'TEAMMATE_2', uid: '3344556677' },
    ]);
  });

  it('locks UID immediately on /api/v1/freefire/player verification and skips external API calls afterward', async () => {
    // 1. First verify hits external Free Fire API once and immediately locks UID to caller profile
    const firstLookup = await getFreeFirePlayer(
      new NextRequest('http://localhost/api/v1/freefire/player?uid=2579249340&region=IND', {
        headers: { 'x-real-ip': '203.0.113.10' },
      })
    );
    expect(firstLookup.status).toBe(200);
    const firstBody = await firstLookup.json();
    expect(firstBody.found).toBe(true);
    expect(firstBody.uidLocked).toBe(true);
    expect(firstBody.verificationToken).toBeTruthy();
    expect(state.profile.freefire_uid).toBe('2579249340');
    expect(state.profile.game_nickname).toBe('PRO_ARYAN_FF');
    expect(state.profile.ff_level).toBe(68);
    expect(lookupFreeFirePlayer).toHaveBeenCalledTimes(1);

    // 2. Re-verifying the same UID reads from DB directly without hitting external Free Fire API
    const repeatSameLookup = await getFreeFirePlayer(
      new NextRequest('http://localhost/api/v1/freefire/player?uid=2579249340&region=IND', {
        headers: { 'x-real-ip': '203.0.113.10' },
      })
    );
    expect(repeatSameLookup.status).toBe(200);
    const repeatBody = await repeatSameLookup.json();
    expect(repeatBody.source).toBe('squad_war_registry');
    expect(repeatBody.alreadyLocked).toBe(true);
    expect(repeatBody.uidLocked).toBe(true);
    expect(lookupFreeFirePlayer).toHaveBeenCalledTimes(1);

    // 3. Attempting to look up a different UID on the same account is rejected 403 without hitting external API
    const differentUidAttempt = await getFreeFirePlayer(
      new NextRequest('http://localhost/api/v1/freefire/player?uid=9988776655&region=IND', {
        headers: { 'x-real-ip': '203.0.113.10' },
      })
    );
    expect(differentUidAttempt.status).toBe(403);
    const diffBody = await differentUidAttempt.json();
    expect(diffBody.code).toBe('UID_ALREADY_LOCKED');
    expect(diffBody.lockedUid).toBe('2579249340');
    expect(lookupFreeFirePlayer).toHaveBeenCalledTimes(1);
  });

  it('rejects duplicate UIDs owned by another account before calling external Free Fire API', async () => {
    state.otherOwnerUid = '2579249340';

    const verifyDup = await getFreeFirePlayer(
      new NextRequest('http://localhost/api/v1/freefire/player?uid=2579249340&region=IND', {
        headers: { 'x-real-ip': '203.0.113.10' },
      })
    );
    expect(verifyDup.status).toBe(409);
    expect((await verifyDup.json()).code).toBe('UID_ALREADY_IN_USE');

    const joinDup = await postQuickEntry(
      new NextRequest('http://localhost/api/v1/registrations/quick-entry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournamentId: '550e8400-e29b-41d4-a716-446655440099',
          freefireIgn: 'SomeIgn',
          freefireUid: '2579249340',
          tokenCurrency: 'A',
          seatNumber: 1,
        }),
      })
    );
    expect(joinDup.status).toBe(409);
    expect((await joinDup.json()).code).toBe('UID_ALREADY_IN_USE');
    expect(lookupFreeFirePlayer).not.toHaveBeenCalled();
  });

  it('does not lock UID when Free Fire API returns not-found or banned player', async () => {
    state.lookupResult.found = false;
    state.lookupResult.nickname = '' as unknown as string;
    const notFoundRes = await getFreeFirePlayer(
      new NextRequest('http://localhost/api/v1/freefire/player?uid=7777777777&region=IND', {
        headers: { 'x-real-ip': '203.0.113.10' },
      })
    );
    expect(notFoundRes.status).toBe(200);
    expect((await notFoundRes.json()).uidLocked).toBe(false);
    expect(state.profile.freefire_uid).toBeNull();

    state.lookupResult.found = true;
    state.lookupResult.nickname = 'BANNED_ACC';
    state.lookupResult.isBanned = true;
    const bannedRes = await getFreeFirePlayer(
      new NextRequest('http://localhost/api/v1/freefire/player?uid=8888888888&region=IND', {
        headers: { 'x-real-ip': '203.0.113.10' },
      })
    );
    expect(bannedRes.status).toBe(200);
    expect((await bannedRes.json()).uidLocked).toBe(false);
    expect(state.profile.freefire_uid).toBeNull();
  });

  it('rejects Free Fire UIDs shorter than 8 digits with 400 before DB or API lookup', async () => {
    const shortRes = await getFreeFirePlayer(
      new NextRequest('http://localhost/api/v1/freefire/player?uid=1234567&region=IND', {
        headers: { 'x-real-ip': '203.0.113.10' },
      })
    );
    expect(shortRes.status).toBe(400);
    expect(lookupFreeFirePlayer).not.toHaveBeenCalled();
  });
});
