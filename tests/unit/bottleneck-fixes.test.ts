/**
 * File: tests/unit/bottleneck-fixes.test.ts
 * Kya Kam Hai (Job): Vitest unit & security suite testing Squad War Bottleneck Fixes.
 * Controls Features: Encrypted Custom Room ID & Password reveal, Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control.
 * Additional Controls: Player freeze, account pause & withdrawal pause toggles.
 * Symbols: pushState.
 * Dependencies: vitest.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const pushState = vi.hoisted(() => ({
  notificationInserts: 0,
  pushCalls: 0,
  releasePushPromise: null as null | (() => void),
  ticketInserts: [] as unknown[][],
  regQueries: 0,
  matchTicketSelects: 0,
  mfaCalls: 0,
  sessionAal: 'aal2' as 'aal1' | 'aal2' | null,
  isGoogle: false,
  isAdmin: false,
}));

vi.mock('@/lib/notifications/push-sender', () => ({
  sendWebPushToUsers: vi.fn(() => {
    pushState.pushCalls += 1;
    return new Promise<void>((resolve) => {
      pushState.releasePushPromise = resolve;
    });
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createServiceRoleSupabaseClient: () => ({
    schema: () => ({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                match_id: 'match-1',
                room_id: 'RM-9988',
                room_password: 'PW-77',
                release_at: new Date(Date.now() - 60_000).toISOString(),
              },
              error: null,
            }),
          }),
          in: () => Promise.resolve({ data: [], error: null }),
        }),
      }),
    }),
    from: (table: string) => ({
      select: () => {
        if (table === 'tournaments') {
          return {
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: 'tr-1', title_en: 'Bermuda Cup', title_hi: 'बर्मूडा कप', slug: 'bermuda-cup', map: 'Bermuda' },
                error: null,
              }),
            }),
          };
        }
        if (table === 'matches') {
          return {
            eq: () => ({
              order: async () => ({
                data: [
                  {
                    id: 'match-1',
                    match_number: 1,
                    status: 'room_released',
                    scheduled_at: new Date(Date.now() + 600_000).toISOString(),
                    room_release_at: new Date(Date.now() - 60_000).toISOString(),
                  },
                ],
                error: null,
              }),
            }),
            in: () => ({
              in: () => ({
                order: async () => ({
                  data: [
                    { id: 'match-a', tournament_id: 'tr-a', status: 'scheduled', match_number: 1 },
                    { id: 'match-b', tournament_id: 'tr-b', status: 'scheduled', match_number: 1 },
                  ],
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'teams') {
          return {
            eq: async () => ({
              data: [{ id: 'team-1' }],
              error: null,
            }),
          };
        }
        if (table === 'team_members') {
          return {
            eq: async () => ({
              data: [{ team_id: 'team-2' }],
              error: null,
            }),
          };
        }
        if (table === 'registrations') {
          pushState.regQueries += 1;
          return {
            in: () => ({
              eq: async () => ({
                data: [
                  { id: 'reg-1', tournament_id: 'tr-a', team_id: 'team-1' },
                  { id: 'reg-2', tournament_id: 'tr-a', team_id: 'team-1' },
                  { id: 'reg-3', tournament_id: 'tr-b', team_id: 'team-2' },
                  { id: 'reg-4', tournament_id: 'tr-b', team_id: 'team-2' },
                  { id: 'reg-5', tournament_id: 'tr-b', team_id: 'team-2' },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === 'match_tickets') {
          pushState.matchTicketSelects += 1;
          return {
            eq: () => ({
              order: async () => ({
                data: [],
                error: null,
              }),
            }),
          };
        }
        return { eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) };
      },
      insert: async (payload: unknown) => {
        if (table === 'match_tickets') {
          pushState.ticketInserts.push(Array.isArray(payload) ? payload : [payload]);
        }
        return { error: null };
      },
      upsert: async () => {
        if (table === 'notifications') pushState.notificationInserts += 1;
        return { error: null };
      },
    }),
  }),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/dashboard',
  Link: () => null,
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(async () => ({})),
}));

vi.mock('@/features/auth/session', () => ({
  getAuthSessionContext: vi.fn(async () => ({
    configured: true,
    user: {
      id: '550e8400-e29b-41d4-a716-446655440001',
      aal: pushState.sessionAal,
      app_metadata: pushState.isGoogle ? { provider: 'google', providers: ['google'] } : { provider: 'email' },
      identities: pushState.isGoogle ? [{ provider: 'google' }] : [],
    },
    profile: { username: 'aryan_singh', identity_verified: true },
    roles: pushState.isAdmin ? ['super_admin'] : [],
    ffadminUsername: null,
    unreadNotifications: 0,
  })),
}));

vi.mock('@/lib/auth/mfa', () => ({
  getServerMfaState: vi.fn(async () => {
    pushState.mfaCalls += 1;
    return {
      currentLevel: 'aal1',
      nextLevel: 'aal1',
      hasVerifiedTotp: false,
      verifiedFactors: [],
      requiresAdminEnrollment: false,
      requiresOtpVerification: false,
    };
  }),
}));

vi.mock('@/features/admin/user-controls', async (orig) => {
  const actual = await orig<typeof import('@/features/admin/user-controls')>();
  return {
    ...actual,
    getUserAdminControl: vi.fn(async (userId: string) => ({
      user_id: userId,
      user_code: '123456',
      is_paused: false,
      withdraw_paused: false,
      is_frozen: false,
      freeze_reason: null,
      admin_notes: [],
      updated_at: new Date().toISOString(),
    })),
  };
});

beforeEach(() => {
  pushState.notificationInserts = 0;
  pushState.pushCalls = 0;
  pushState.releasePushPromise = null;
  pushState.ticketInserts = [];
  pushState.regQueries = 0;
  pushState.matchTicketSelects = 0;
  pushState.mfaCalls = 0;
  pushState.sessionAal = 'aal2';
  pushState.isGoogle = false;
  pushState.isAdmin = false;
});

describe('Squad War Bottleneck Fixes', () => {
  it('returns immediate room credentials without waiting for WebPush/notification delivery', async () => {
    const { syncRegistrationTicketAndImmediateRoom } = await import('@/features/tournaments/room-access');

    const res = await Promise.race([
      syncRegistrationTicketAndImmediateRoom({
        tournamentId: 'tr-1',
        userId: '550e8400-e29b-41d4-a716-446655440001',
        registrationId: 'reg-1',
        teamId: 'team-1',
        registrationStatus: 'approved',
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Timed out waiting on push delivery')), 200)
      ),
    ]);

    expect(res).toEqual({
      matchId: 'match-1',
      roomReleasedImmediately: true,
      roomId: 'RM-9988',
      roomPassword: 'PW-77',
    });

    // Release pending push promise after response returned cleanly
    await new Promise((r) => setTimeout(r, 10));
    expect(pushState.pushCalls).toBe(1);
    pushState.releasePushPromise?.();
  });

  it('batches missing ticket sync in getPlayerMatchTicketsWithAccess instead of looping per registration', async () => {
    const { getPlayerMatchTicketsWithAccess } = await import('@/features/tournaments/room-access');

    await getPlayerMatchTicketsWithAccess('550e8400-e29b-41d4-a716-446655440001');

    // 5 approved registrations missing tickets -> single batch insert of 5, not 5 separate inserts!
    expect(pushState.regQueries).toBe(1);
    expect(pushState.ticketInserts).toHaveLength(1);
    expect(pushState.ticketInserts[0]).toHaveLength(5);
    expect(pushState.matchTicketSelects).toBe(2);
  });

  it('skips GoTrue MFA checks on DashboardLayout for AAL2 and non-admin Google sessions', async () => {
    const { default: DashboardLayout } = await import('@/app/[locale]/dashboard/layout');

    await DashboardLayout({
      children: null,
      params: Promise.resolve({ locale: 'en' }),
    });
    expect(pushState.mfaCalls).toBe(0);

    pushState.sessionAal = 'aal1';
    pushState.isGoogle = true;
    await DashboardLayout({
      children: null,
      params: Promise.resolve({ locale: 'en' }),
    });
    expect(pushState.mfaCalls).toBe(0);

    // Even admin-role accounts authenticated via Google OAuth bypass OTP/MFA prompts on Player Dashboard
    pushState.isAdmin = true;
    await DashboardLayout({
      children: null,
      params: Promise.resolve({ locale: 'en' }),
    });
    expect(pushState.mfaCalls).toBe(0);
    pushState.isAdmin = false;

    // Non-Google AAL1 session still verifies MFA cleanly
    pushState.isGoogle = false;
    await DashboardLayout({
      children: null,
      params: Promise.resolve({ locale: 'en' }),
    });
    expect(pushState.mfaCalls).toBe(1);
  });
});
