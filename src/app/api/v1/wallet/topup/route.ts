/**
 * File: src/app/api/v1/wallet/topup/route.ts
 * Kya Kam Hai (Job): Backend API route (GET/POST/PATCH) handling /api/v1/wallet/topup requests.
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, Automated match reminders & Web Push delivery, Distributed rate limiting & Cloudflare D1 tracking.
 * Additional Controls: Super-Admin & Staff-Admin RBAC access control, Player freeze, account pause & withdrawal pause toggles, UPI QR top-up / withdrawal processing & proof flow.
 * Exports: GET, POST, PATCH.
 * Tables: wallet_topup_requests, profiles | RPCs: request_wallet_topup, process_wallet_topup_request.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getFastAuthUser } from '@/lib/supabase/auth-fast';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { walletTopupProcessSchema, walletTopupRequestSchema } from '@/lib/validation/schemas';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';
import { resolveClientIp } from '@/lib/utilities/turnstile';
import { getUserAdminControl } from '@/features/admin/user-controls';
import { assertTreasuryCanIssue } from '@/features/wallet/treasury';
import { ensureFirstDepositReferralReward } from '@/features/wallet/referral-deposit-reward';
import {
  isManualArTopupRequestEnabled,
  REAL_INR_DISABLED_CODE,
  REAL_INR_DISABLED_MESSAGE,
} from '@/lib/utilities/payment-policy';

export async function GET() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const user = await getFastAuthUser(supabase);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: topups } = await supabase
    .from('wallet_topup_requests')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(50);

  return NextResponse.json({ topups: topups ?? [] });
}

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const [user, body] = await Promise.all([
    getFastAuthUser(supabase),
    request.json().catch(() => null),
  ]);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  if (!isManualArTopupRequestEnabled()) {
    return NextResponse.json(
      { error: REAL_INR_DISABLED_MESSAGE, code: REAL_INR_DISABLED_CODE },
      { status: 403 }
    );
  }

  const ip = resolveClientIp(request.headers);
  const rlKey = await hashRateLimitKey('wallet_topup', `${user.id}:${ip}`);

  const [{ data: profileRow }, userCtrl, rl] = await Promise.all([
    supabase.from('profiles').select('account_status').eq('id', user.id).maybeSingle(),
    getUserAdminControl(user.id),
    checkSharedRateLimit(rlKey, 8, 60_000),
  ]);
  if ((profileRow && profileRow.account_status !== 'active') || userCtrl.is_frozen) {
    return NextResponse.json(
      { error: 'Wallet top-ups are currently restricted for your account.' },
      { status: 403 }
    );
  }
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Retry in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  const parsed = walletTopupRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid Add Cash request' },
      { status: 400 }
    );
  }

  const treasuryCheck = await assertTreasuryCanIssue(supabase, 'AR', parsed.data.amount_inr);
  if (!treasuryCheck.allowed) {
    return NextResponse.json(
      { error: treasuryCheck.message, code: treasuryCheck.code, treasury: treasuryCheck.status },
      { status: 400 }
    );
  }

  const { data, error } = await supabase.rpc('request_wallet_topup', {
    p_amount_inr: parsed.data.amount_inr,
    p_utr_number: parsed.data.utr_number,
    p_payment_proof_path: parsed.data.payment_proof_path ?? null,
    p_idempotency_key: parsed.data.idempotency_key ?? null,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json(
    {
      topup: data,
      message: 'Add Money request submitted! Admin will confirm and credit AR Tokens to your wallet.',
    },
    { status: 201 }
  );
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_wallet_payouts', {
    inlineTotpCode: request.headers.get('x-admin-totp'),
  });
  if (!ctx.authorized) {
    return NextResponse.json(
      {
        error: ctx.mfaRequired
          ? 'Google Authenticator (AAL2) verification is required for admin payment approvals.'
          : 'Forbidden',
        code: ctx.mfaRequired ? (ctx.enrollRequired ? 'ADMIN_MFA_ENROLL_REQUIRED' : 'MFA_AAL2_REQUIRED') : undefined,
      },
      { status: 403 }
    );
  }
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = await request.json().catch(() => null);
  const parsed = walletTopupProcessSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid top-up verification payload' },
      { status: 400 }
    );
  }

  if (parsed.data.status === 'approved') {
    const { data: pendingTopup } = await ctx.client
      .from('wallet_topup_requests')
      .select('amount_inr, status')
      .eq('id', parsed.data.topup_id)
      .maybeSingle();

    if (pendingTopup && pendingTopup.status === 'pending') {
      const treasuryCheck = await assertTreasuryCanIssue(
        ctx.client,
        'AR',
        Number(pendingTopup.amount_inr ?? 0)
      );
      if (!treasuryCheck.allowed) {
        return NextResponse.json(
          { error: treasuryCheck.message, code: treasuryCheck.code, treasury: treasuryCheck.status },
          { status: 400 }
        );
      }
    }
  }

  const { data, error } = await ctx.client.rpc('process_wallet_topup_request', {
    p_topup_id: parsed.data.topup_id,
    p_status: parsed.data.status,
    p_admin_note: parsed.data.admin_note,
    p_email_verified: false,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  let referralRewardAr = 0;
  if (parsed.data.status === 'approved' && data?.user_id) {
    const refReward = await ensureFirstDepositReferralReward({
      client: ctx.client,
      topupId: data.id ?? parsed.data.topup_id,
      depositorUserId: data.user_id,
      amountInr: Number(data.amount_inr ?? 0),
      utrNumber: data.utr_number,
    });
    referralRewardAr = refReward.rewardAr;
  }

  if (data?.user_id) {
    await sendWebPushToUsers([data.user_id], {
      title:
        parsed.data.status === 'approved'
          ? `+${data.amount_inr} AR Tokens Credited!`
          : `Add Money Request Cancelled (₹${data.amount_inr})`,
      body:
        parsed.data.status === 'approved'
          ? `Your ₹${data.amount_inr} payment (UTR: ${data.utr_number}) is verified!`
          : parsed.data.admin_note || 'Payment could not be verified.',
      url: '/en/dashboard/wallet',
      tag: `topup-${data.id}`,
    });
  }

  return NextResponse.json({ topup: data, referralRewardAr });
}
