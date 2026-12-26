/**
 * File: tests/unit/profile-identity-and-contact.test.ts
 * Kya Kam Hai (Job): Vitest unit & security suite testing Unique Name-Based Username, Phone Normalization & Contact Locking.
 * Controls Features: MFA / AAL2 step-up enforcement.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Symbols: state.
 * Dependencies: vitest, next/server, @/lib/utilities/username, @/app/api/v1/profile/contact/route, @/app/api/v1/profile/generate-username/route.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  allocateUniqueUsername,
  buildBaseUsernameFromName,
  normalizePhoneNumberInput,
} from '@/lib/utilities/username';

const state = vi.hoisted(() => ({
  authUser: {
    id: '550e8400-e29b-41d4-a716-446655440021',
    email: 'aryan@gmail.com',
    phone: '',
    app_metadata: { provider: 'email' },
    identities: [{ provider: 'email' }],
  } as {
    id: string;
    email?: string;
    phone?: string;
    app_metadata?: { provider?: string };
    identities?: Array<{ provider?: string }>;
  } | null,
  identityVerified: false,
  identityLocked: false,
  updatedUserPayload: null as Record<string, unknown> | null,
  duplicateError: false,
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(async () => ({
    auth: {
      getUser: async () => ({ data: { user: state.authUser }, error: null }),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({
          data: { currentLevel: 'aal1', nextLevel: 'aal2' },
          error: null,
        }),
        listFactors: async () => ({
          data: {
            all: [{ id: 'totp-1', status: 'verified', factor_type: 'totp', created_at: '' }],
            totp: [{ id: 'totp-1', status: 'verified', factor_type: 'totp', created_at: '' }],
          },
          error: null,
        }),
      },
    },
    from: (table: string) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  identity_verified: state.identityVerified,
                  identity_locked: state.identityLocked,
                  full_name: 'Aryan Singh',
                  username: 'aryan_singh',
                },
                error: null,
              }),
            }),
            ilike: () => ({
              limit: async () => ({
                data: [{ id: 'other-user', username: 'aryan_singh' }],
                error: null,
              }),
            }),
          }),
        };
      }
      return {};
    },
  })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createServiceRoleSupabaseClient: vi.fn(() => ({
    from: () => ({
      select: () => ({
        ilike: () => ({
          limit: async () => ({
            data: [{ id: 'other-user', username: 'aryan_singh' }],
            error: null,
          }),
        }),
      }),
    }),
    auth: {
      admin: {
        updateUserById: async (_uid: string, payload: Record<string, unknown>) => {
          if (state.duplicateError) {
            return { data: { user: null }, error: { message: 'Phone already registered' } };
          }
          state.updatedUserPayload = payload;
          return {
            data: {
              user: {
                email: (payload.email as string | undefined) ?? state.authUser?.email ?? '',
                phone: (payload.phone as string | undefined) ?? state.authUser?.phone ?? '',
              },
            },
            error: null,
          };
        },
      },
    },
  })),
}));

import { POST as postContact } from '@/app/api/v1/profile/contact/route';
import { POST as postGenerateUsername } from '@/app/api/v1/profile/generate-username/route';

describe('Unique Name-Based Username, Phone Normalization & Contact Locking', () => {
  beforeEach(() => {
    state.authUser = {
      id: '550e8400-e29b-41d4-a716-446655440021',
      email: 'aryan@gmail.com',
      phone: '',
      app_metadata: { provider: 'email' },
      identities: [{ provider: 'email' }],
    };
    state.identityVerified = false;
    state.identityLocked = false;
    state.updatedUserPayload = null;
    state.duplicateError = false;
  });

  it('derives clean unique usernames from full names and normalizes +91 phones', async () => {
    expect(buildBaseUsernameFromName('Aryan Singh!')).toBe('aryan_singh');
    expect(buildBaseUsernameFromName('  Riya   Sharma  ')).toBe('riya_sharma');
    expect(buildBaseUsernameFromName('a')).toBe('player');

    const mockDb = {
      from: () => ({
        select: () => ({
          ilike: () => ({
            limit: async () => ({
              data: [
                { id: 'u1', username: 'aryan_singh' },
                { id: 'u2', username: 'aryan_singh_1' },
              ],
            }),
          }),
        }),
      }),
    };
    const nextUsername = await allocateUniqueUsername(mockDb as never, 'Aryan Singh', 'u3');
    expect(nextUsername).toBe('aryan_singh_2');

    expect(normalizePhoneNumberInput('9876543210')).toBe('+919876543210');
    expect(normalizePhoneNumberInput('+91 98765-43210')).toBe('+919876543210');
    expect(normalizePhoneNumberInput('12345')).toBeNull();
  });

  it('allows unlocked users to save phone/email and blocks locked OTP-verified profiles', async () => {
    const res = await postContact(
      new NextRequest('http://localhost/api/v1/profile/contact', {
        method: 'POST',
        body: JSON.stringify({ email: 'aryan@gmail.com', phone: '9876543210' }),
        headers: { 'Content-Type': 'application/json' },
      })
    );
    expect(res.status).toBe(200);
    expect(state.updatedUserPayload).toEqual({ phone: '+919876543210' });

    state.identityLocked = true;
    const lockedRes = await postContact(
      new NextRequest('http://localhost/api/v1/profile/contact', {
        method: 'POST',
        body: JSON.stringify({ phone: '9876543210' }),
        headers: { 'Content-Type': 'application/json' },
      })
    );
    expect(lockedRes.status).toBe(403);
    expect((await lockedRes.json()).code).toBe('PROFILE_LOCKED');
  });

  it('allocates a unique username from the requested full name via API', async () => {
    const res = await postGenerateUsername(
      new NextRequest('http://localhost/api/v1/profile/generate-username', {
        method: 'POST',
        body: JSON.stringify({ fullName: 'Aryan Singh' }),
        headers: { 'Content-Type': 'application/json' },
      })
    );
    expect(res.status).toBe(200);
    expect((await res.json()).username).toBe('aryan_singh_1');
  });
});
