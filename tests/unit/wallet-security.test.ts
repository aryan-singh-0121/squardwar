/**
 * File: tests/unit/wallet-security.test.ts
 * Kya Kam Hai (Job): Vitest unit & security suite testing Wallet, Payment, Match Join & Admin Security (17+ Cases).
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, Room seat booking, Team A/B selection & seat switching, Automated match reminders & Web Push delivery.
 * Additional Controls: Super-Admin & Staff-Admin RBAC access control, UPI QR top-up / withdrawal processing & proof flow.
 * Symbols: state, TOURNAMENT_ID, OFFICIAL_ENTRY_FEE, simulateRpc, makeSupabaseMock, jsonReq.
 * Dependencies: vitest, next/server, @/app/auth/callback/route, @/app/api/v1/wallet/route, @/app/api/v1/wallet/topup/route (+7 more).
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

/**
 * Comprehensive 17-case Security Test Suite covering:
 * - Wallet tampering & direct balance modification prevention
 * - Payment order & email verification replay / mismatch guards
 * - Concurrent / duplicate match joining & negative balance blocks
 * - Two-phase withdrawal reservation, double-reserve block, & single reversal
 * - Double approval & unauthorized / AAL1 rejection
 * - Admin manual adjustments with mandatory audit log & single refund guard
 */

interface SimState {
  wallet: { balance: number; reserved_balance: number; ar_balance: number; total_earned: number; total_spent: number; total_withdrawn: number };
  registrations: Map<string, { id: string; tournament_id: string; user_id: string; status: string; payment_status: string; payment_amount: number; roster_players?: unknown; seat_number?: number | null }>;
  topups: Map<string, { id: string; user_id: string; amount_inr: number; utr_number: string; status: string; webhook_event_id?: string }>;
  withdrawals: Map<string, { id: string; user_id: string; amount: number; status: string; upi_id: string; idem?: string | null }>;
  emailLogs: Map<string, Record<string, unknown>>;
  forceNextTopupRpcError: string | null;
  transactions: Array<{ idempotency_key: string | null; tx_type: string; amount: number }>;
  auditLogs: Array<{ action: string; amount: number; reason: string }>;
  authUserId: string | null;
  roles: string[];
  userProviders: string[];
  hasVerifiedMfa: boolean;
  aal: 'aal1' | 'aal2';
  ffadminValid: boolean;
}

const state: SimState = {
  wallet: { balance: 500, reserved_balance: 0, ar_balance: 50, total_earned: 500, total_spent: 0, total_withdrawn: 0 },
  registrations: new Map(),
  topups: new Map(),
  withdrawals: new Map(),
  emailLogs: new Map(),
  forceNextTopupRpcError: null,
  transactions: [],
  auditLogs: [],
  authUserId: '550e8400-e29b-41d4-a716-446655440001',
  roles: [],
  userProviders: [],
  hasVerifiedMfa: false,
  aal: 'aal1',
  ffadminValid: false,
};

const TOURNAMENT_ID = '550e8400-e29b-41d4-a716-446655440099';
const OFFICIAL_ENTRY_FEE = 100;

function simulateRpc(name: string, args: Record<string, unknown>) {
  if (!state.authUserId && !state.ffadminValid) {
    return { data: null, error: { message: 'UNAUTHENTICATED' } };
  }

  switch (name) {
    case 'request_wallet_topup': {
      const amountInr = Number(args.p_amount_inr);
      const utr = String(args.p_utr_number || '').trim().toUpperCase();
      const idem = args.p_idempotency_key ? String(args.p_idempotency_key) : null;
      if (idem) {
        const dup = Array.from(state.topups.values()).find((t) => t.id === idem);
        if (dup) return { data: dup, error: null };
      }
      if (Array.from(state.topups.values()).some((t) => t.utr_number === utr)) {
        return { data: null, error: { message: 'DUPLICATE_UTR' } };
      }
      const id = idem || `topup-${state.topups.size + 1}`;
      const row = { id, user_id: state.authUserId!, amount_inr: amountInr, utr_number: utr, status: 'pending' };
      state.topups.set(id, row);
      return { data: row, error: null };
    }

    case 'process_wallet_topup_request': {
      if (state.forceNextTopupRpcError) {
        const msg = state.forceNextTopupRpcError;
        state.forceNextTopupRpcError = null;
        return { data: null, error: { message: msg } };
      }
      const topup = state.topups.get(String(args.p_topup_id));
      if (!topup) return { data: null, error: { message: 'TOPUP_NOT_FOUND' } };
      if (topup.status !== 'pending') return { data: null, error: { message: 'ALREADY_PROCESSED' } };
      const verifiedAmt = args.p_verified_amount_inr ? Number(args.p_verified_amount_inr) : null;
      if (args.p_status === 'approved' && verifiedAmt !== null && verifiedAmt !== topup.amount_inr) {
        return { data: null, error: { message: 'AMOUNT_MISMATCH' } };
      }
      topup.status = String(args.p_status);
      if (topup.status === 'approved') {
        state.wallet.balance += topup.amount_inr;
        state.wallet.total_earned += topup.amount_inr;
        state.transactions.push({ idempotency_key: `deposit_${topup.id}`, tx_type: 'deposit', amount: topup.amount_inr });
      }
      return { data: topup, error: null };
    }

    case 'submit_quick_tournament_entry': {
      const tId = String(args.p_tournament_id);
      const idem = args.p_idempotency_key ? `join_${String(args.p_idempotency_key)}` : null;
      if (idem && state.transactions.some((tx) => tx.idempotency_key === idem)) {
        const existing = Array.from(state.registrations.values()).find((r) => r.tournament_id === tId);
        return { data: existing, error: null };
      }
      if (Array.from(state.registrations.values()).some((r) => r.tournament_id === tId && r.user_id === state.authUserId && r.status !== 'rejected')) {
        return { data: null, error: { message: 'ALREADY_JOINED' } };
      }
      if (args.p_token_currency === 'AR') {
        if (state.wallet.ar_balance < OFFICIAL_ENTRY_FEE) {
          return { data: null, error: { message: 'INSUFFICIENT_AR_TOKENS' } };
        }
        state.wallet.ar_balance -= OFFICIAL_ENTRY_FEE;
        state.wallet.total_spent += OFFICIAL_ENTRY_FEE;
        const regId = '550e8400-e29b-41d4-a716-446655440778';
        const reg = {
          id: regId,
          tournament_id: tId,
          user_id: state.authUserId!,
          status: 'pending',
          payment_status: 'verified',
          payment_amount: OFFICIAL_ENTRY_FEE,
          roster_players: args.p_roster_players ?? [],
          seat_number: (args.p_seat_number as number | null | undefined) ?? null,
        };
        state.registrations.set(regId, reg);
        state.transactions.push({ idempotency_key: idem || `join_${regId}`, tx_type: 'ar_entry_fee_spent', amount: OFFICIAL_ENTRY_FEE });
        return { data: reg, error: null };
      }
      if (args.p_token_currency === 'A') {
        if (state.wallet.balance < OFFICIAL_ENTRY_FEE) {
          return { data: null, error: { message: 'INSUFFICIENT_A_TOKENS' } };
        }
        state.wallet.balance -= OFFICIAL_ENTRY_FEE;
        state.wallet.total_spent += OFFICIAL_ENTRY_FEE;
        const regId = '550e8400-e29b-41d4-a716-446655440777';
        const reg = {
          id: regId,
          tournament_id: tId,
          user_id: state.authUserId!,
          status: 'pending',
          payment_status: 'verified',
          payment_amount: OFFICIAL_ENTRY_FEE,
          roster_players: args.p_roster_players ?? [],
          seat_number: (args.p_seat_number as number | null | undefined) ?? null,
        };
        state.registrations.set(regId, reg);
        state.transactions.push({ idempotency_key: idem || `join_${regId}`, tx_type: 'match_entry', amount: OFFICIAL_ENTRY_FEE });
        return { data: reg, error: null };
      }
      return { data: { id: 'qr-reg', payment_status: 'pending_verification' }, error: null };
    }

    case 'request_token_withdrawal': {
      const amt = Number(args.p_amount);
      const idem = args.p_idempotency_key ? String(args.p_idempotency_key) : null;
      if (idem) {
        const dup = Array.from(state.withdrawals.values()).find((w) => w.idem === idem);
        if (dup) return { data: dup, error: null };
      }
      if (amt > state.wallet.balance) {
        return { data: null, error: { message: 'INSUFFICIENT_AVAILABLE_TOKENS' } };
      }
      state.wallet.balance -= amt;
      state.wallet.reserved_balance += amt;
      const id = '550e8400-e29b-41d4-a716-446655440888';
      const req = { id, user_id: state.authUserId!, amount: amt, status: 'pending', upi_id: String(args.p_upi_id), idem };
      state.withdrawals.set(id, req);
      state.transactions.push({ idempotency_key: `wd_res_${id}`, tx_type: 'withdrawal_reserve', amount: amt });
      return { data: req, error: null };
    }

    case 'process_withdrawal_request': {
      const req = state.withdrawals.get(String(args.p_request_id));
      if (!req) return { data: null, error: { message: 'REQUEST_NOT_FOUND' } };
      if (req.status === 'paid' || req.status === 'rejected') {
        return { data: null, error: { message: 'ALREADY_PROCESSED' } };
      }
      if (args.p_status === 'approved') {
        if (req.status !== 'pending') return { data: null, error: { message: 'ALREADY_APPROVED' } };
        req.status = 'approved';
        return { data: req, error: null };
      }
      if (args.p_status === 'paid') {
        if (req.status !== 'approved') {
          return { data: null, error: { message: 'APPROVAL_REQUIRED' } };
        }
        state.wallet.reserved_balance -= req.amount;
        state.wallet.total_withdrawn += req.amount;
        req.status = 'paid';
        state.transactions.push({ idempotency_key: `wd_paid_${req.id}`, tx_type: 'withdrawal_completed', amount: req.amount });
        return { data: req, error: null };
      }
      state.wallet.reserved_balance -= req.amount;
      state.wallet.balance += req.amount;
      req.status = 'rejected';
      state.transactions.push({ idempotency_key: `wd_rev_${req.id}`, tx_type: 'withdrawal_reversal', amount: req.amount });
      return { data: req, error: null };
    }

    case 'admin_adjust_wallet': {
      const reason = String(args.p_reason || '');
      if (reason.trim().length < 5) return { data: null, error: { message: 'REASON_REQUIRED' } };
      const amt = Number(args.p_amount);
      if (args.p_direction === 'debit' && state.wallet.balance < amt) {
        return { data: null, error: { message: 'INSUFFICIENT_BALANCE' } };
      }
      if (args.p_direction === 'credit') {
        state.wallet.balance += amt;
        state.wallet.total_earned += amt;
      } else {
        state.wallet.balance -= amt;
        state.wallet.total_spent += amt;
      }
      state.auditLogs.push({ action: `admin_manual_${args.p_direction}`, amount: amt, reason });
      return { data: state.wallet, error: null };
    }

    case 'refund_match_tokens': {
      const reg = state.registrations.get(String(args.p_registration_id));
      if (!reg) return { data: null, error: { message: 'REGISTRATION_NOT_FOUND' } };
      if (reg.payment_status === 'refunded') return { data: null, error: { message: 'ALREADY_REFUNDED' } };
      reg.payment_status = 'refunded';
      state.wallet.balance += reg.payment_amount;
      state.wallet.total_spent = Math.max(0, state.wallet.total_spent - reg.payment_amount);
      state.transactions.push({ idempotency_key: `match_refund_${reg.id}`, tx_type: 'match_refund', amount: reg.payment_amount });
      return { data: reg, error: null };
    }

    case 'approve_win_reward_tokens': {
      const tokens = Number(args.p_tokens);
      const idem = args.p_idempotency_key ? String(args.p_idempotency_key) : `win_${String(args.p_user_id)}_${String(args.p_match_id ?? 't')}`;
      if (state.transactions.some((tx) => tx.idempotency_key === idem)) {
        return { data: state.wallet, error: null };
      }
      state.wallet.balance += tokens;
      state.wallet.total_earned += tokens;
      state.transactions.push({ idempotency_key: idem, tx_type: 'win_reward_credited', amount: tokens });
      return { data: state.wallet, error: null };
    }

      case 'cancel_own_registration': {
        const reg = state.registrations.get(String(args.p_registration_id));
        if (!reg) return { data: null, error: { message: 'REGISTRATION_NOT_FOUND' } };
        if (reg.status === 'cancelled' || reg.payment_status === 'refunded') {
          return { data: null, error: { message: 'ALREADY_CLOSED' } };
        }
        reg.status = 'cancelled';
        if (reg.payment_amount > 0 && reg.payment_status === 'verified') {
          reg.payment_status = 'refunded';
          const isAr = reg.id.endsWith('778');
          if (isAr) state.wallet.ar_balance += reg.payment_amount;
          else state.wallet.balance += reg.payment_amount;
        }
        return { data: reg, error: null };
      }

      case 'claim_welcome_and_referral': {
        // Signup welcome bonus is 0 AR; referral linkage only (8% AR paid on referred 1st deposit)
        return { data: state.wallet, error: null };
      }

      case 'admin_cancel_match': {
        const matchId = String(args.p_match_id);
        let refundedCount = 0;
        for (const reg of state.registrations.values()) {
          if (reg.payment_status === 'verified' && reg.payment_amount > 0) {
            reg.payment_status = 'refunded';
            reg.status = 'cancelled';
            state.wallet.balance += reg.payment_amount;
            refundedCount += 1;
          }
        }
        return { data: { match_id: matchId, status: 'cancelled', refunded_count: refundedCount, notified_user_ids: [] }, error: null };
      }

      case 'release_due_match_rooms': {
        return {
          data: {
            released_count: 1,
            notified_user_ids: [state.authUserId],
          },
          error: null,
        };
      }

      default:
      return { data: null, error: { message: `Unknown RPC ${name}` } };
  }
}

function makeSupabaseMock() {
  return {
    auth: {
      getUser: async () => ({
        data: {
          user: state.authUserId
            ? {
                id: state.authUserId,
                app_metadata: {
                  provider: state.userProviders[0] ?? 'email',
                  providers: state.userProviders,
                },
                identities: state.userProviders.map((provider) => ({ provider })),
              }
            : null,
        },
      }),
      exchangeCodeForSession: async (code: string) =>
        code === 'bad-code' ? { error: { message: 'Invalid code' } } : { error: null },
      verifyOtp: async () => ({ error: null }),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({
          data: { currentLevel: state.aal, nextLevel: state.hasVerifiedMfa ? 'aal2' : 'aal1' },
        }),
        listFactors: async () => ({
          data: {
            all: state.hasVerifiedMfa ? [{ id: 'totp-1', factor_type: 'totp', status: 'verified', created_at: '' }] : [],
            totp: state.hasVerifiedMfa ? [{ id: 'totp-1', factor_type: 'totp', status: 'verified', created_at: '' }] : [],
          },
        }),
      },
    },
    from: (table: string) => ({
      select: () => ({
        in: () => ({
          gte: () => ({
            lte: async () => ({ data: [] }),
          }),
        }),
        eq: (col: string, val: unknown) => {
          if (table === 'user_roles') {
            return Promise.resolve({ data: state.roles.map((role) => ({ role })) });
          }
          if (table === 'registrations' && col === 'status') {
            return {
              order: () => ({
                limit: async () => ({ data: [] }),
              }),
            };
          }
          if (table === 'wallet_topup_requests' && col === 'status') {
            return {
              order: () => ({
                limit: async () => ({
                  data: Array.from(state.topups.values()).filter((t) => t.status === val),
                }),
              }),
            };
          }
          if (table === 'wallet_topup_requests' && col === 'webhook_event_id') {
            return {
              maybeSingle: async () => ({
                data: Array.from(state.topups.values()).find((t) => t.webhook_event_id === val) ?? null,
              }),
            };
          }
          if (table === 'wallet_topup_requests' && col === 'id') {
            return {
              maybeSingle: async () => ({
                data: state.topups.get(String(val)) ?? null,
              }),
            };
          }
          if (table === 'email_payment_logs' && col === 'webhook_event_id') {
            return {
              maybeSingle: async () => ({
                data: state.emailLogs.get(String(val)) ?? null,
              }),
            };
          }
          return {
            maybeSingle: async () => ({ data: table === 'token_wallets' ? state.wallet : null }),
            gte: () => ({ order: () => ({ limit: async () => ({ data: state.transactions }) }) }),
            order: () => ({ limit: async () => ({ data: [] }) }),
          };
        },
      }),
      insert: async (row?: Record<string, unknown>) => {
        if (table === 'email_payment_logs' && row && typeof row.webhook_event_id === 'string') {
          state.emailLogs.set(row.webhook_event_id, { id: `log-${state.emailLogs.size + 1}`, ...row });
        }
        return { error: null };
      },
      update: (patch: Record<string, unknown>) => ({
        eq: async (_col: string, val: unknown) => {
          if (table === 'wallet_topup_requests') {
            const existing = state.topups.get(String(val));
            if (existing && typeof patch.webhook_event_id === 'string') {
              existing.webhook_event_id = patch.webhook_event_id;
            }
          }
          if (table === 'email_payment_logs') {
            const existing = state.emailLogs.get(String(val));
            if (existing) {
              state.emailLogs.set(String(val), { ...existing, ...patch });
            }
          }
          return { error: null };
        },
      }),
    }),
    rpc: async (name: string, args: Record<string, unknown>) => simulateRpc(name, args),
  };
}

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: async () => makeSupabaseMock(),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createServiceRoleSupabaseClient: () => makeSupabaseMock(),
}));

vi.mock('@/lib/auth/ffadmin', async () => {
  const actual = await vi.importActual<typeof import('@/lib/auth/ffadmin')>('@/lib/auth/ffadmin');
  return {
    ...actual,
    getFfadminSessionFromCookies: async () => ({
      valid: state.ffadminValid,
      username: state.ffadminValid ? 'Aryan Singh' : undefined,
    }),
  };
});

vi.mock('@/lib/notifications/push-sender', () => ({
  sendWebPushToUsers: async () => {},
}));

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: () => undefined,
  }),
}));

import { GET as getAuthCallback } from '@/app/auth/callback/route';

import { GET as getWallet, POST as postWithdraw } from '@/app/api/v1/wallet/route';
import { POST as postTopup, PATCH as patchTopup } from '@/app/api/v1/wallet/topup/route';
import { POST as postEmailVerify } from '@/app/api/v1/payments/email-verify/route';
import { POST as postQuickEntry } from '@/app/api/v1/registrations/quick-entry/route';
import { PATCH as patchRegistration } from '@/app/api/v1/registrations/route';
import { GET as getReferrals, POST as postReferrals } from '@/app/api/v1/referrals/route';
import { POST as postAdminReward, PATCH as patchAdminWithdraw, PUT as putAdminAdjust, DELETE as deleteAdminRefund } from '@/app/api/v1/admin/tokens/route';
import { PATCH as patchAdminCancelMatch } from '@/app/api/v1/admin/matches/route';
import { POST as postMatchReminders } from '@/app/api/v1/cron/match-reminders/route';

function jsonReq(url: string, method: string, body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest(url, {
    method,
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': `198.51.100.${Math.floor(Math.random() * 200)}`, ...headers },
    body: JSON.stringify(body),
  });
}

describe('Wallet, Payment, Match Join & Admin Security (17+ Cases)', () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_REAL_INR_ENABLED = 'true';
    process.env.NEXT_PUBLIC_ALLOW_DIRECT_QR_MATCH_ENTRY = 'false';
    state.wallet = { balance: 500, reserved_balance: 0, ar_balance: 50, total_earned: 500, total_spent: 0, total_withdrawn: 0 };
    state.registrations.clear();
    state.topups.clear();
    state.withdrawals.clear();
    state.emailLogs.clear();
    state.forceNextTopupRpcError = null;
    state.transactions = [];
    state.auditLogs = [];
    state.authUserId = '550e8400-e29b-41d4-a716-446655440001';
    state.roles = [];
    state.userProviders = [];
    state.hasVerifiedMfa = false;
    state.aal = 'aal1';
    state.ffadminValid = false;
  });

  it('1-4. Blocks direct balance credit, fake payment verification, amount mismatch, and duplicate payment replay', async () => {
    // 1. User creates backend topup order for ₹100
    const resOrder = await postTopup(
      jsonReq('http://localhost/api/v1/wallet/topup', 'POST', {
        amount_inr: 100,
        utr_number: '432198765432',
        idempotency_key: 'order-1',
      })
    );
    expect(resOrder.status).toBe(201);
    const { topup } = await resOrder.json();
    expect(topup.status).toBe('pending');
    expect(state.wallet.balance).toBe(500); // Never credited before verification!

    // 1b. Non-12-digit UTR rejected
    const badUtrRes = await postTopup(
      jsonReq('http://localhost/api/v1/wallet/topup', 'POST', {
        amount_inr: 100,
        utr_number: '12345678',
      })
    );
    expect(badUtrRes.status).toBe(400);

    // 2. Normal user cannot approve own topup
    const fakeApprove = await patchTopup(
      jsonReq('http://localhost/api/v1/wallet/topup', 'PATCH', { topup_id: topup.id, status: 'approved' })
    );
    expect(fakeApprove.status).toBe(403);

    // 3. Fake/wrong amount in email alert is rejected (₹500 email vs ₹100 order)
    state.ffadminValid = true;
    const mismatchVerify = await postEmailVerify(
      jsonReq('http://localhost/api/v1/payments/email-verify', 'POST', {
        senderEmail: 'alerts@hdfcbank.net',
        subject: 'UPI Alert',
        bodyText: 'Credited INR 500.00 via UPI UTR 432198765432',
      })
    );
    expect(mismatchVerify.status).toBe(422);
    expect(state.wallet.balance).toBe(500);

    // 4. Exact amount + trusted sender + UTR credits once; replay/double approval fails
    const exactVerify = await postEmailVerify(
      jsonReq('http://localhost/api/v1/payments/email-verify', 'POST', {
        senderEmail: 'alerts@hdfcbank.net',
        subject: 'UPI Alert',
        bodyText: 'Credited INR 100.00 via UPI UTR 432198765432',
      })
    );
    expect(exactVerify.status).toBe(200);
    expect(state.wallet.balance).toBe(600);

    const replayApprove = await patchTopup(
      jsonReq('http://localhost/api/v1/wallet/topup', 'PATCH', { topup_id: topup.id, status: 'approved' })
    );
    expect(replayApprove.status).toBe(400);
    expect(state.wallet.balance).toBe(600);
  });

  it('5-8. Enforces sufficient balance, single match join, idempotency, and concurrent no-negative balance', async () => {
    // 5. Insufficient tokens -> blocked
    state.wallet.balance = 50;
    const lowBalJoin = await postQuickEntry(
      jsonReq('http://localhost/api/v1/registrations/quick-entry', 'POST', {
        tournamentId: TOURNAMENT_ID,
        freefireIgn: 'AryanOP',
        freefireUid: '2194857321',
        tokenCurrency: 'A',
        idempotencyKey: 'join-low-1',
      })
    );
    expect(lowBalJoin.status).toBe(400);
    expect(state.wallet.balance).toBe(50);

    // Restore 500 tokens & test 6-8
    state.wallet.balance = 500;
    const firstJoin = await postQuickEntry(
      jsonReq('http://localhost/api/v1/registrations/quick-entry', 'POST', {
        tournamentId: TOURNAMENT_ID,
        freefireIgn: 'AryanOP',
        freefireUid: '2194857321',
        tokenCurrency: 'A',
        idempotencyKey: 'join-retry-key',
      })
    );
    expect(firstJoin.status).toBe(201);
    expect(state.wallet.balance).toBe(400); // Deducted official fee 100

    // Retry with SAME idempotencyKey -> returns existing, no second deduction
    const retryJoin = await postQuickEntry(
      jsonReq('http://localhost/api/v1/registrations/quick-entry', 'POST', {
        tournamentId: TOURNAMENT_ID,
        freefireIgn: 'AryanOP',
        freefireUid: '2194857321',
        tokenCurrency: 'A',
        idempotencyKey: 'join-retry-key',
      })
    );
    expect(retryJoin.status).toBe(201);
    expect(state.wallet.balance).toBe(400);

    // Second distinct click -> ALREADY_JOINED rejected, no negative/double balance drop
    const dupClick = await postQuickEntry(
      jsonReq('http://localhost/api/v1/registrations/quick-entry', 'POST', {
        tournamentId: TOURNAMENT_ID,
        freefireIgn: 'AryanOP',
        freefireUid: '2194857321',
        tokenCurrency: 'A',
        idempotencyKey: 'join-second-key',
      })
    );
    expect(dupClick.status).toBe(400);
    expect(state.wallet.balance).toBe(400);
  });

  it('9-12. Enforces withdrawal balance cap, reservation, single reversal, and blocks double approval (no OTP required)', async () => {
    state.wallet.balance = 300;

    // 9. Cannot withdraw more than available
    const overWd = await postWithdraw(
      jsonReq('http://localhost/api/v1/wallet', 'POST', {
        amount: 400,
        phone_number: '9876543210',
        account_holder_name: 'Aryan',
        upi_id: 'aryan@okicici',
        idempotency_key: 'wd-over',
      })
    );
    expect(overWd.status).toBe(400);

    // 10. Valid 200 withdrawal (without OTP) -> moves to reserved_balance atomically; optional phone allowed
    const validWd = await postWithdraw(
      jsonReq('http://localhost/api/v1/wallet', 'POST', {
        amount: 200,
        phone_number: '',
        account_holder_name: 'Aryan',
        upi_id: 'aryan@okicici',
        idempotency_key: 'wd-1',
      })
    );
    expect(validWd.status).toBe(201);
    const { withdrawal } = await validWd.json();
    expect(state.wallet.balance).toBe(100);
    expect(state.wallet.reserved_balance).toBe(200);

    // Repeated second 200 withdrawal cannot double-reserve beyond remaining 100
    const secondWd = await postWithdraw(
      jsonReq('http://localhost/api/v1/wallet', 'POST', {
        amount: 200,
        phone_number: '9876543210',
        account_holder_name: 'Aryan',
        upi_id: 'aryan@okicici',
        idempotency_key: 'wd-2',
      })
    );
    expect(secondWd.status).toBe(400);

    // 11. Failed / rejected withdrawal restores reserved tokens EXACTLY ONCE
    state.ffadminValid = true;
    const rejectRes = await patchAdminWithdraw(
      jsonReq('http://localhost/api/v1/admin/tokens', 'PATCH', {
        request_id: withdrawal.id,
        status: 'rejected',
        admin_note: 'UPI ID bank name mismatch',
      })
    );
    expect(rejectRes.status).toBe(200);
    expect(state.wallet.balance).toBe(300);
    expect(state.wallet.reserved_balance).toBe(0);

    // 12. Admin cannot re-approve or pay an already processed withdrawal
    const secondReject = await patchAdminWithdraw(
      jsonReq('http://localhost/api/v1/admin/tokens', 'PATCH', {
        request_id: withdrawal.id,
        status: 'paid',
        payout_reference: 'UTR999',
      })
    );
    expect(secondReject.status).toBe(400);
    expect(state.wallet.balance).toBe(300);
  });

  it('13-17. Rejects unauthorized & AAL1 admin calls, enforces audit logs, blocks double refunds, and preserves balances', async () => {
    // 13a. Normal user rejected from manual wallet adjustment
    const unauthAdj = await putAdminAdjust(
      jsonReq('http://localhost/api/v1/admin/tokens', 'PUT', {
        user_id: state.authUserId,
        direction: 'credit',
        amount: 500,
        reason: 'Sneaky credit',
      })
    );
    expect(unauthAdj.status).toBe(403);

    // 13b. Supabase admin WITH verified TOTP at AAL1 -> blocked until AAL2!
    state.roles = ['super_admin'];
    state.hasVerifiedMfa = true;
    state.aal = 'aal1';
    const aal1Adj = await putAdminAdjust(
      jsonReq('http://localhost/api/v1/admin/tokens', 'PUT', {
        user_id: state.authUserId,
        direction: 'credit',
        amount: 100,
        reason: 'Valid reason check',
      })
    );
    expect(aal1Adj.status).toBe(403);
    expect((await aal1Adj.json()).code).toBe('MFA_AAL2_REQUIRED');

    // 14. Admin at AAL2 succeeds & writes immutable audit log
    state.aal = 'aal2';
    const aal2Adj = await putAdminAdjust(
      jsonReq('http://localhost/api/v1/admin/tokens', 'PUT', {
        user_id: state.authUserId,
        direction: 'credit',
        amount: 100,
        reason: 'Compensation for server outage',
      })
    );
    expect(aal2Adj.status).toBe(200);
    expect(state.wallet.balance).toBe(600);
    expect(state.auditLogs.length).toBe(1);
    expect(state.auditLogs[0]?.reason).toBe('Compensation for server outage');

    // 15. Match refunds process exactly once
    const regJoin = await postQuickEntry(
      jsonReq('http://localhost/api/v1/registrations/quick-entry', 'POST', {
        tournamentId: TOURNAMENT_ID,
        freefireIgn: 'AryanOP',
        freefireUid: '2194857321',
        tokenCurrency: 'A',
        idempotencyKey: 'join-for-refund',
      })
    );
    const { registration } = await regJoin.json();
    expect(state.wallet.balance).toBe(500);

    const firstRefund = await deleteAdminRefund(
      jsonReq('http://localhost/api/v1/admin/tokens', 'DELETE', {
        registration_id: registration.id,
        reason: 'Match postponed',
      })
    );
    expect(firstRefund.status).toBe(200);
    expect(state.wallet.balance).toBe(600);

    const secondRefund = await deleteAdminRefund(
      jsonReq('http://localhost/api/v1/admin/tokens', 'DELETE', {
        registration_id: registration.id,
        reason: 'Duplicate refund attempt',
      })
    );
    expect(secondRefund.status).toBe(400);
    expect(state.wallet.balance).toBe(600);

    // 16-17. Backend GET /api/v1/wallet returns authoritative balance + reserved + HMAC seal
    const walletRes = await getWallet(new NextRequest('http://localhost/api/v1/wallet'));
    expect(walletRes.status).toBe(200);
    const walletPayload = await walletRes.json();
    expect(walletPayload.availableToWithdraw).toBe(600);
    expect(walletPayload.integritySeal).toHaveLength(16);
  });

  it('18-20. Keeps real INR disabled by default, blocks direct QR match bypass, supports AR->A win conversion, and allows >=50 multiple-of-50 withdrawals', async () => {
    process.env.NEXT_PUBLIC_REAL_INR_ENABLED = 'false';

    // 18a. Real INR topup & withdrawal stay blocked when NEXT_PUBLIC_REAL_INR_ENABLED !== true
    const blockedTopup = await postTopup(
      jsonReq('http://localhost/api/v1/wallet/topup', 'POST', {
        amount_inr: 100,
        utr_number: '999988887777',
      })
    );
    expect(blockedTopup.status).toBe(403);
    expect((await blockedTopup.json()).code).toBe('REAL_INR_DISABLED');

    const blockedWithdraw = await postWithdraw(
      jsonReq('http://localhost/api/v1/wallet', 'POST', {
        amount: 50,
        phone_number: '9876543210',
        account_holder_name: 'Aryan',
        upi_id: 'aryan@okicici',
      })
    );
    expect(blockedWithdraw.status).toBe(403);
    expect((await blockedWithdraw.json()).code).toBe('REAL_INR_DISABLED');

    // 18b. Direct UPI QR match entry bypass is blocked
    const blockedQrJoin = await postQuickEntry(
      jsonReq('http://localhost/api/v1/registrations/quick-entry', 'POST', {
        tournamentId: TOURNAMENT_ID,
        freefireIgn: 'AryanOP',
        freefireUid: '2194857321',
        paymentReference: '432198765432',
        tokenCurrency: null,
      })
    );
    expect(blockedQrJoin.status).toBe(400);
    expect((await blockedQrJoin.json()).code).toBe('TOKEN_ENTRY_REQUIRED');

    // 19. AR Token match entry works while real INR is off, and winning converts prize into withdrawable A Tokens (idempotent)
    state.wallet.ar_balance = 150;
    const arJoin = await postQuickEntry(
      jsonReq('http://localhost/api/v1/registrations/quick-entry', 'POST', {
        tournamentId: TOURNAMENT_ID,
        freefireIgn: 'AryanOP',
        freefireUid: '2194857321',
        tokenCurrency: 'AR',
        idempotencyKey: 'join-ar-1',
      })
    );
    expect(arJoin.status).toBe(201);
    expect(state.wallet.ar_balance).toBe(50);

    state.ffadminValid = true;
    const winReward = await postAdminReward(
      jsonReq('http://localhost/api/v1/admin/tokens', 'POST', {
        user_id: state.authUserId,
        tournament_id: TOURNAMENT_ID,
        tokens: 150,
        note: 'Booyah 1st place reward',
        idempotency_key: 'win-match-1',
      })
    );
    expect(winReward.status).toBe(200);
    expect(state.wallet.balance).toBe(650);

    // Duplicate win credit with same key does not double-credit
    await postAdminReward(
      jsonReq('http://localhost/api/v1/admin/tokens', 'POST', {
        user_id: state.authUserId,
        tournament_id: TOURNAMENT_ID,
        tokens: 150,
        note: 'Booyah 1st place reward',
        idempotency_key: 'win-match-1',
      })
    );
    expect(state.wallet.balance).toBe(650);

    // 20. When INR is enabled, >= 50 multiples of 50 (e.g. 50, 150) are accepted
    process.env.NEXT_PUBLIC_REAL_INR_ENABLED = 'true';
    const wd50 = await postWithdraw(
      jsonReq('http://localhost/api/v1/wallet', 'POST', {
        amount: 50,
        phone_number: '9876543210',
        account_holder_name: 'Aryan',
        upi_id: 'aryan@okicici',
        idempotency_key: 'wd-min-50',
      })
    );
    expect(wd50.status).toBe(201);
    expect(state.wallet.balance).toBe(600);
    expect(state.wallet.reserved_balance).toBe(50);

    // 21. Admin match cancellation refunds paid registrations cleanly
    const cancelMatchRes = await patchAdminCancelMatch(
      jsonReq('http://localhost/api/v1/admin/matches', 'PATCH', {
        match_id: '550e8400-e29b-41d4-a716-446655440055',
        reason: 'Room server issue',
        refund_registrations: true,
      })
    );
    expect(cancelMatchRes.status).toBe(200);
    const cancelPayload = await cancelMatchRes.json();
    expect(cancelPayload.cancelled.status).toBe('cancelled');
    expect(cancelPayload.cancelled.refunded_count).toBe(1);
    expect(state.wallet.balance).toBe(700);
  });

  it('22-23. Refunds AR Tokens on player self-cancellation, awards 0 signup AR, disables manual code claiming, and calculates 5% first-deposit referral bonus (max 100 AR)', async () => {
    const { calculateReferralFirstDepositReward } = await import('@/features/wallet/referral-deposit-reward');
    state.wallet.balance = 100;
    state.wallet.ar_balance = 100;

    // 22. Join using AR Tokens, then self-cancel via PATCH /api/v1/registrations
    const arJoin = await postQuickEntry(
      jsonReq('http://localhost/api/v1/registrations/quick-entry', 'POST', {
        tournamentId: TOURNAMENT_ID,
        freefireIgn: 'AryanOP',
        freefireUid: '2194857321',
        tokenCurrency: 'AR',
        idempotencyKey: 'join-ar-self-cancel',
      })
    );
    expect(arJoin.status).toBe(201);
    const { registration } = await arJoin.json();
    expect(state.wallet.ar_balance).toBe(0);

    const selfCancelRes = await patchRegistration(
      jsonReq('http://localhost/api/v1/registrations', 'PATCH', {
        registrationId: registration.id,
        status: 'cancelled',
      })
    );
    expect(selfCancelRes.status).toBe(200);
    expect(state.wallet.ar_balance).toBe(100);

    // Second self-cancel cannot double-refund
    const dupCancelRes = await patchRegistration(
      jsonReq('http://localhost/api/v1/registrations', 'PATCH', {
        registrationId: registration.id,
        status: 'cancelled',
      })
    );
    expect(dupCancelRes.status).toBe(400);
    expect(state.wallet.ar_balance).toBe(100);

    // 23. Zero signup AR bonus, manual code claim blocked (403), 5% on first deposit capped at 100 AR
    const manualClaimRes = await postReferrals();
    expect(manualClaimRes.status).toBe(403);

    const refRes = await getReferrals(new NextRequest('http://localhost/api/v1/referrals?ref=AX123456'));
    expect(refRes.status).toBe(200);
    const refPayload = await refRes.json();
    expect(refPayload.aBalance).toBe(100);
    expect(refPayload.arBalance).toBe(100);
    expect(calculateReferralFirstDepositReward(100)).toBe(5);
    expect(calculateReferralFirstDepositReward(500)).toBe(25);
    expect(calculateReferralFirstDepositReward(2500)).toBe(100);
  });

  it('24-25. Forwards full-slot Team vs Team rosterPlayers on 1-pay entry and auto-releases rooms at 20m', async () => {
    state.wallet.balance = 300;
    const rosterPlayers = [
      { ign: 'CAPTAIN_OP', uid: '2194857321' },
      { ign: 'PLAYER_2', uid: '2194857322' },
      { ign: 'PLAYER_3', uid: '2194857323' },
      { ign: 'PLAYER_4', uid: '2194857324' },
    ];

    const joinRes = await postQuickEntry(
      jsonReq('http://localhost/api/v1/registrations/quick-entry', 'POST', {
        tournamentId: TOURNAMENT_ID,
        freefireIgn: 'CAPTAIN_OP',
        freefireUid: '2194857321',
        teamName: 'Team Phoenix',
        seatNumber: 2,
        rosterPlayers,
        tokenCurrency: 'A',
        idempotencyKey: 'team-vs-team-1pay',
      })
    );
    expect(joinRes.status).toBe(201);
    const { registration } = await joinRes.json();
    expect(registration.roster_players).toEqual(rosterPlayers);
    expect(registration.seat_number).toBe(2);
    expect(state.wallet.balance).toBe(200);

    const playerReminderRes = await postMatchReminders(
      jsonReq('http://localhost/api/v1/cron/match-reminders', 'POST', {})
    );
    expect(playerReminderRes.status).toBe(403);

    const prevCronSecret = process.env.CRON_SECRET;
    process.env.CRON_SECRET = 'test-cron-secret-2026';
    try {
      const cronReminderRes = await postMatchReminders(
        jsonReq('http://localhost/api/v1/cron/match-reminders', 'POST', {}, {
          Authorization: 'Bearer test-cron-secret-2026',
        })
      );
      expect(cronReminderRes.status).toBe(200);
      const reminderPayload = await cronReminderRes.json();
      expect(reminderPayload.roomsReleased).toBe(1);
    } finally {
      if (prevCronSecret === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = prevCronSecret;
    }
  });

  it('26-28. Enforces Google OAuth admin MFA, password recovery callback safety, and webhook replay idempotency', async () => {
    // 26. Admin logging in via Google OAuth must still be forced through mandatory TOTP enrollment
    state.roles = ['super_admin'];
    state.hasVerifiedMfa = false;
    state.aal = 'aal1';
    const adminOAuthCb = await getAuthCallback(
      new NextRequest('http://localhost:3001/auth/callback?code=google-ok')
    );
    expect(adminOAuthCb.status).toBe(307);
    expect(adminOAuthCb.headers.get('location')).toBe(
      'http://localhost:3001/en/mfa?mode=enroll&required=1&next=%2Fen%2Fadmin'
    );

    // 26b. Normal Login with Google flow (?next=/en) logs straight into player arena without OTP/MFA even if verified MFA exists
    state.hasVerifiedMfa = true;
    state.userProviders = ['email', 'google'];
    const directGoogleLoginCb = await getAuthCallback(
      new NextRequest('http://localhost:3001/auth/callback?code=google-ok&next=%2Fen')
    );
    expect(directGoogleLoginCb.status).toBe(307);
    expect(directGoogleLoginCb.headers.get('location')).toBe('http://localhost:3001/en');
    state.userProviders = [];
    state.hasVerifiedMfa = false;

    // 27. Password recovery callback goes straight to reset-password?recovery=1; expired link is rejected
    state.roles = [];
    const recoveryOk = await getAuthCallback(
      new NextRequest('http://localhost:3001/auth/callback?code=recovery-ok&next=/en/reset-password')
    );
    expect(recoveryOk.headers.get('location')).toBe('http://localhost:3001/en/reset-password?recovery=1');

    const recoveryExpired = await getAuthCallback(
      new NextRequest(
        'http://localhost:3001/auth/callback?error=access_denied&error_code=otp_expired&next=/en/reset-password'
      )
    );
    expect(recoveryExpired.headers.get('location')).toBe('http://localhost:3001/en/reset-password?error=recovery_invalid');

    // 28. Duplicate webhook event ID / UTR delivery on email-verify returns idempotent duplicate response without double credit
    state.wallet.balance = 500;
    const prevSecret = process.env.EMAIL_READER_WEBHOOK_SECRET;
    process.env.EMAIL_READER_WEBHOOK_SECRET = 'test-webhook-secret-123';
    try {
      await postTopup(
        jsonReq('http://localhost/api/v1/wallet/topup', 'POST', {
          amount_inr: 150,
          utr_number: '998877665544',
          idempotency_key: 'topup-webhook-1',
        })
      );

      const firstWebhook = await postEmailVerify(
        jsonReq(
          'http://localhost/api/v1/payments/email-verify',
          'POST',
          {
            senderEmail: 'alerts@hdfcbank.net',
            subject: 'UPI Credit ₹150',
            bodyText: 'Credited Rs 150 via UPI Ref 998877665544 to amarmgr229-2@okhdfcbank',
          },
          { 'x-webhook-secret': 'test-webhook-secret-123', 'x-webhook-event-id': 'evt_998877665544' }
        )
      );
      expect(firstWebhook.status).toBe(200);
      expect((await firstWebhook.json()).matched).toBe(true);
      expect(state.wallet.balance).toBe(650);

      const replayWebhook = await postEmailVerify(
        jsonReq(
          'http://localhost/api/v1/payments/email-verify',
          'POST',
          {
            senderEmail: 'alerts@hdfcbank.net',
            subject: 'UPI Credit ₹150',
            bodyText: 'Credited Rs 150 via UPI Ref 998877665544 to amarmgr229-2@okhdfcbank',
          },
          { 'x-webhook-secret': 'test-webhook-secret-123', 'x-webhook-event-id': 'evt_998877665544' }
        )
      );
      expect(replayWebhook.status).toBe(200);
      expect((await replayWebhook.json()).duplicate).toBe(true);
      expect(state.wallet.balance).toBe(650);

      // 29. email-verify fails closed when NEXT_PUBLIC_REAL_INR_ENABLED is false
      process.env.NEXT_PUBLIC_REAL_INR_ENABLED = 'false';
      const disabledWebhook = await postEmailVerify(
        jsonReq(
          'http://localhost/api/v1/payments/email-verify',
          'POST',
          {
            senderEmail: 'alerts@hdfcbank.net',
            subject: 'UPI Credit ₹150',
            bodyText: 'Credited Rs 150 via UPI Ref 998877665544 to amarmgr229-2@okhdfcbank',
          },
          { 'x-webhook-secret': 'test-webhook-secret-123', 'x-webhook-event-id': 'evt_blocked_99' }
        )
      );
      expect(disabledWebhook.status).toBe(403);
      expect((await disabledWebhook.json()).code).toBe('REAL_INR_DISABLED');
      expect(state.wallet.balance).toBe(650);
    } finally {
      if (prevSecret === undefined) delete process.env.EMAIL_READER_WEBHOOK_SECRET;
      else process.env.EMAIL_READER_WEBHOOK_SECRET = prevSecret;
    }
  });

  it('30. Enforces pending -> approved -> paid withdrawal transitions and blocks direct pending -> paid bypass', async () => {
    const wdRes = await postWithdraw(
      jsonReq('http://localhost/api/v1/wallet', 'POST', {
        amount: 100,
        phone_number: '',
        account_holder_name: 'Aryan',
        upi_id: 'aryan@okicici',
        idempotency_key: 'wd-state-machine-1',
      })
    );
    expect(wdRes.status).toBe(201);
    const { withdrawal } = await wdRes.json();
    expect(state.wallet.balance).toBe(400);
    expect(state.wallet.reserved_balance).toBe(100);

    state.ffadminValid = true;
    // Direct pending -> paid bypass must fail with APPROVAL_REQUIRED
    const directPaidRes = await patchAdminWithdraw(
      jsonReq('http://localhost/api/v1/admin/tokens', 'PATCH', {
        request_id: withdrawal.id,
        status: 'paid',
        payout_reference: 'UTR_SKIP_123',
      })
    );
    expect(directPaidRes.status).toBe(400);
    expect((await directPaidRes.json()).error).toContain('APPROVAL_REQUIRED');
    expect(state.wallet.reserved_balance).toBe(100);

    // Approve first, then mark paid succeeds atomically
    const approveRes = await patchAdminWithdraw(
      jsonReq('http://localhost/api/v1/admin/tokens', 'PATCH', {
        request_id: withdrawal.id,
        status: 'approved',
      })
    );
    expect(approveRes.status).toBe(200);
    expect(state.wallet.reserved_balance).toBe(100);

    const paidRes = await patchAdminWithdraw(
      jsonReq('http://localhost/api/v1/admin/tokens', 'PATCH', {
        request_id: withdrawal.id,
        status: 'paid',
        payout_reference: 'UTR_PAID_456',
      })
    );
    expect(paidRes.status).toBe(200);
    expect(state.wallet.reserved_balance).toBe(0);
    expect(state.wallet.total_withdrawn).toBe(100);
  });

  it('31. Allows payment webhook retry after transient RPC failure without false duplicate blocking', async () => {
    const prevSecret = process.env.EMAIL_READER_WEBHOOK_SECRET;
    process.env.EMAIL_READER_WEBHOOK_SECRET = 'test-webhook-secret-123';
    try {
      await postTopup(
        jsonReq('http://localhost/api/v1/wallet/topup', 'POST', {
          amount_inr: 150,
          utr_number: '112233445566',
          idempotency_key: 'topup-retry-1',
        })
      );

      state.forceNextTopupRpcError = 'TRANSIENT_DB_ERROR';
      const failedAttempt = await postEmailVerify(
        jsonReq(
          'http://localhost/api/v1/payments/email-verify',
          'POST',
          {
            senderEmail: 'alerts@hdfcbank.net',
            subject: 'UPI Credit ₹150',
            bodyText: 'Credited Rs 150 via UPI Ref 112233445566 to amarmgr229-2@okhdfcbank',
          },
          { 'x-webhook-secret': 'test-webhook-secret-123', 'x-webhook-event-id': 'evt_retry_112233445566' }
        )
      );
      expect(failedAttempt.status).toBe(503);
      expect((await failedAttempt.json()).retryable).toBe(true);
      expect(state.wallet.balance).toBe(500);
      expect(state.emailLogs.get('evt_retry_112233445566')?.match_status).toBe('failed');

      // Retry SAME webhook event must now process cleanly and credit wallet
      const retryAttempt = await postEmailVerify(
        jsonReq(
          'http://localhost/api/v1/payments/email-verify',
          'POST',
          {
            senderEmail: 'alerts@hdfcbank.net',
            subject: 'UPI Credit ₹150',
            bodyText: 'Credited Rs 150 via UPI Ref 112233445566 to amarmgr229-2@okhdfcbank',
          },
          { 'x-webhook-secret': 'test-webhook-secret-123', 'x-webhook-event-id': 'evt_retry_112233445566' }
        )
      );
      expect(retryAttempt.status).toBe(200);
      const retryJson = await retryAttempt.json();
      expect(retryJson.matched).toBe(true);
      expect(retryJson.duplicate).not.toBe(true);
      expect(state.wallet.balance).toBe(650);
    } finally {
      if (prevSecret === undefined) delete process.env.EMAIL_READER_WEBHOOK_SECRET;
      else process.env.EMAIL_READER_WEBHOOK_SECRET = prevSecret;
    }
  });

  it('32. Allows player match join and withdrawal with TOTP enabled at AAL1 while preserving Admin AAL2 enforcement', async () => {
    state.roles = ['super_admin'];
    state.hasVerifiedMfa = true;
    state.aal = 'aal1';
    state.userProviders = ['email', 'google'];

    const prevRealInr = process.env.NEXT_PUBLIC_REAL_INR_ENABLED;
    process.env.NEXT_PUBLIC_REAL_INR_ENABLED = 'true';
    try {
      const aal1Join = await postQuickEntry(
        jsonReq('http://localhost/api/v1/registrations/quick-entry', 'POST', {
          tournamentId: TOURNAMENT_ID,
          freefireIgn: 'AryanOP',
          freefireUid: '2194857321',
          tokenCurrency: 'A',
          idempotencyKey: 'join-aal1-player-ok',
        })
      );
      expect(aal1Join.status).toBe(201);
      expect(state.wallet.balance).toBe(400);

      const aal1Withdraw = await postWithdraw(
        jsonReq('http://localhost/api/v1/wallet', 'POST', {
          amount: 100,
          phone_number: '9876543210',
          account_holder_name: 'Aryan',
          upi_id: 'aryan@okicici',
          idempotency_key: 'wd-aal1-player-ok',
        })
      );
      expect(aal1Withdraw.status).toBe(201);
      expect(state.wallet.balance).toBe(300);

      // Admin token operations at AAL1 remain blocked until AAL2 verification
      const adminAal1Blocked = await putAdminAdjust(
        jsonReq('http://localhost/api/v1/admin/tokens', 'PUT', {
          user_id: state.authUserId,
          direction: 'credit',
          amount: 50,
          reason: 'Admin balance tweak',
        })
      );
      expect(adminAal1Blocked.status).toBe(403);
      expect((await adminAal1Blocked.json()).code).toBe('MFA_AAL2_REQUIRED');
    } finally {
      if (prevRealInr === undefined) delete process.env.NEXT_PUBLIC_REAL_INR_ENABLED;
      else process.env.NEXT_PUBLIC_REAL_INR_ENABLED = prevRealInr;
    }
  });
});
