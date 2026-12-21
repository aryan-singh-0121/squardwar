/**
 * File: tests/unit/ar-topup-and-upi.test.ts
 * Purpose: Vitest automated unit & regression test suite validating Admin-configured UPI ID & AR-Token QR Flow.
 * Declarations: state | Suites: Admin-configured UPI ID & AR-Token QR Flow.
 * Key internal imports: @/lib/utilities/upi, @/lib/utilities/payment-policy, @/app/api/v1/admin/upi/route.
 * Security: getAuthorizedAdminContext | Caching: revalidatePublicTag.
 * Scope: Executed via `npm test` / CI to verify security rules, caching, validation, and regressions.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { buildUpiPaymentUri, isValidUpiId, SQUAD_WAR_UPI_ID } from '@/lib/utilities/upi';
import {
  isDirectQrMatchEntryAllowed,
  isManualArTopupRequestEnabled,
  isRealInrMovementEnabled,
} from '@/lib/utilities/payment-policy';

const state = vi.hoisted(() => ({
  adminAuthorized: true,
  savedContactConfig: {
    supportEmail: 'squardsupport@gmail.com',
    grievanceOfficer: 'Aryan Singh',
    grievanceEmail: 'squardsupport@gmail.com',
    responseHours: 'Within 24 hours',
  } as Record<string, unknown>,
  auditInserts: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/features/auth/admin-access', () => ({
  getAuthorizedAdminContext: vi.fn(async () => ({
    configured: true,
    authorized: state.adminAuthorized,
    mfaRequired: false,
    adminId: '550e8400-e29b-41d4-a716-446655440010',
    client: {},
  })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createServiceRoleSupabaseClient: vi.fn(() => ({
    from: (table: string) => {
      if (table === 'site_settings') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: 'settings-row-1', contact_config: state.savedContactConfig },
                error: null,
              }),
            }),
          }),
          update: (payload: { contact_config: Record<string, unknown> }) => ({
            eq: async () => {
              state.savedContactConfig = payload.contact_config;
              return { error: null };
            },
          }),
        };
      }
      if (table === 'admin_activity_logs') {
        return {
          insert: async (row: Record<string, unknown>) => {
            state.auditInserts.push(row);
            return { error: null };
          },
        };
      }
      return {};
    },
  })),
}));

vi.mock('@/features/website-editor/service', () => ({
  getPublishedSiteSettings: vi.fn(async () => ({
    contact_config: state.savedContactConfig,
  })),
}));

vi.mock('@/lib/cache/tags', () => ({
  CACHE_TAGS: { siteSettings: 'site-settings', tournaments: 'public-tournaments' },
  revalidatePublicTag: vi.fn(),
}));

import { GET as getAdminUpi, POST as postAdminUpi } from '@/app/api/v1/admin/upi/route';

describe('Admin-configured UPI ID & AR-Token QR Flow', () => {
  beforeEach(() => {
    state.adminAuthorized = true;
    state.auditInserts = [];
    state.savedContactConfig = {
      supportEmail: 'squardsupport@gmail.com',
      grievanceOfficer: 'Aryan Singh',
      grievanceEmail: 'squardsupport@gmail.com',
      responseHours: 'Within 24 hours',
    };
  });

  it('validates UPI handles and generates clean UPI URIs with admin receiver UPI ID', () => {
    expect(isValidUpiId('merchant123@okhdfcbank')).toBe(true);
    expect(isValidUpiId('bad-upi-handle')).toBe(false);
    expect(isValidUpiId('')).toBe(false);

    const uri = buildUpiPaymentUri({
      amountInr: 250,
      upiId: 'squadwar.pay@ybl',
      note: 'SquadWar 250 AR',
    });
    expect(uri).toContain('pa=squadwar.pay%40ybl');
    expect(uri).toContain('am=250');
    expect(uri).toContain('cu=INR');

    const fallbackUri = buildUpiPaymentUri({
      amountInr: 100,
      upiId: 'invalid',
    });
    expect(fallbackUri).toContain(encodeURIComponent(SQUAD_WAR_UPI_ID));
  });

  it('allows authorized admins to update merchantUpiId and rejects invalid or unauthorized updates', async () => {
    const postRes = await postAdminUpi(
      new NextRequest('http://localhost/api/v1/admin/upi', {
        method: 'POST',
        body: JSON.stringify({ merchantUpiId: 'newowner@okaxis' }),
        headers: { 'Content-Type': 'application/json' },
      })
    );
    expect(postRes.status).toBe(200);
    const json = await postRes.json();
    expect(json.merchantUpiId).toBe('newowner@okaxis');
    expect(state.savedContactConfig.merchantUpiId).toBe('newowner@okaxis');
    expect(state.auditInserts.length).toBe(1);

    const getRes = await getAdminUpi();
    expect(getRes.status).toBe(200);
    expect((await getRes.json()).merchantUpiId).toBe('newowner@okaxis');

    const badRes = await postAdminUpi(
      new NextRequest('http://localhost/api/v1/admin/upi', {
        method: 'POST',
        body: JSON.stringify({ merchantUpiId: 'not-a-upi' }),
        headers: { 'Content-Type': 'application/json' },
      })
    );
    expect(badRes.status).toBe(400);

    state.adminAuthorized = false;
    const unauthRes = await postAdminUpi(
      new NextRequest('http://localhost/api/v1/admin/upi', {
        method: 'POST',
        body: JSON.stringify({ merchantUpiId: 'someone@ybl' }),
        headers: { 'Content-Type': 'application/json' },
      })
    );
    expect(unauthRes.status).toBe(403);
  });

  it('allows manual AR token UTR topup requests when NEXT_PUBLIC_MANUAL_AR_TOPUP_ENABLED=true while real INR webhook remains gated', () => {
    const prevManual = process.env.NEXT_PUBLIC_MANUAL_AR_TOPUP_ENABLED;
    const prevReal = process.env.NEXT_PUBLIC_REAL_INR_ENABLED;
    try {
      process.env.NEXT_PUBLIC_REAL_INR_ENABLED = 'false';
      process.env.NEXT_PUBLIC_MANUAL_AR_TOPUP_ENABLED = 'false';
      expect(isManualArTopupRequestEnabled()).toBe(false);
      expect(isRealInrMovementEnabled()).toBe(false);

      process.env.NEXT_PUBLIC_MANUAL_AR_TOPUP_ENABLED = 'true';
      expect(isManualArTopupRequestEnabled()).toBe(true);
      expect(isRealInrMovementEnabled()).toBe(false);
      expect(isDirectQrMatchEntryAllowed()).toBe(false);
    } finally {
      if (prevManual === undefined) delete process.env.NEXT_PUBLIC_MANUAL_AR_TOPUP_ENABLED;
      else process.env.NEXT_PUBLIC_MANUAL_AR_TOPUP_ENABLED = prevManual;
      if (prevReal === undefined) delete process.env.NEXT_PUBLIC_REAL_INR_ENABLED;
      else process.env.NEXT_PUBLIC_REAL_INR_ENABLED = prevReal;
    }
  });
});
