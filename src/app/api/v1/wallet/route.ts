/**
 * File: src/app/api/v1/wallet/route.ts
 * Kya Kam Hai (Job): Backend API route (GET/POST) handling /api/v1/wallet requests.
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, Distributed rate limiting & Cloudflare D1 tracking, MFA / AAL2 step-up enforcement.
 * Additional Controls: Player freeze, account pause & withdrawal pause toggles, UPI QR top-up / withdrawal processing & proof flow.
 * Exports: GET, POST.
 * Tables: token_wallets, token_transactions, withdrawal_requests, wallet_topup_requests, profiles | RPCs: request_token_withdrawal.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getFastAuthUser } from '@/lib/supabase/auth-fast';
import { withdrawalRequestSchema } from '@/lib/validation/schemas';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import { signWalletLedgerReceipt } from '@/lib/utilities/token-security';
import { resolveClientIp } from '@/lib/utilities/turnstile';
import { checkSensitiveOperationAal2 } from '@/lib/auth/mfa';
import { getUserAdminControl } from '@/features/admin/user-controls';
import {
  isWithdrawalRequestEnabled,
  REAL_INR_DISABLED_CODE,
  REAL_INR_DISABLED_MESSAGE,
} from '@/lib/utilities/payment-policy';

export async function GET(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const user = await getFastAuthUser(supabase);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const days = Math.min(365, Math.max(1, Number(request.nextUrl.searchParams.get('days') ?? '30') || 30));
  const sinceIso = new Date(Date.now() - days * 86_400_000).toISOString();

  const [{ data: wallet }, { data: transactions }, { data: withdrawals }, { data: topups }] = await Promise.all([
    supabase.from('token_wallets').select('*').eq('user_id', user.id).maybeSingle(),
    supabase
      .from('token_transactions')
      .select('*')
      .eq('user_id', user.id)
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('withdrawal_requests')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50),
    supabase
      .from('wallet_topup_requests')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50),
  ]);

  const resolvedWallet = wallet ?? {
    user_id: user.id,
    balance: 0,
    reserved_balance: 0,
    total_earned: 0,
    total_spent: 0,
    total_withdrawn: 0,
    total_paid_inr: 0,
    updated_at: new Date().toISOString(),
  };

  const hasExplicitReserved = typeof resolvedWallet.reserved_balance === 'number';
  const legacyPendingHold = (withdrawals ?? [])
    .filter((w) => w.status === 'pending' || w.status === 'approved')
    .reduce((sum, w) => sum + (Number(w.amount) || 0), 0);

  const pendingHold = hasExplicitReserved ? resolvedWallet.reserved_balance : legacyPendingHold;
  const availableToWithdraw = hasExplicitReserved
    ? Math.max(0, resolvedWallet.balance ?? 0)
    : Math.max(0, (resolvedWallet.balance ?? 0) - legacyPendingHold);

  return NextResponse.json({
    wallet: resolvedWallet,
    availableToWithdraw,
    pendingHold,
    integritySeal: signWalletLedgerReceipt({
      userId: user.id,
      balance: resolvedWallet.balance ?? 0,
      totalEarned: resolvedWallet.total_earned ?? 0,
      totalWithdrawn: resolvedWallet.total_withdrawn ?? 0,
    }),
    transactions: transactions ?? [],
    withdrawals: withdrawals ?? [],
    topups: topups ?? [],
  });
}

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const [user, body] = await Promise.all([
    getFastAuthUser(supabase),
    request.json().catch(() => null),
  ]);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  if (!isWithdrawalRequestEnabled()) {
    return NextResponse.json(
      { error: REAL_INR_DISABLED_MESSAGE, code: REAL_INR_DISABLED_CODE },
      { status: 403 }
    );
  }

  const ip = resolveClientIp(request.headers);
  const rlKey = await hashRateLimitKey('wallet_withdraw', `${user.id}:${ip}`);

  const [{ data: profileRow }, userCtrl, rl, aalCheck] = await Promise.all([
    supabase.from('profiles').select('account_status').eq('id', user.id).maybeSingle(),
    getUserAdminControl(user.id),
    checkSharedRateLimit(rlKey, 5, 60_000),
    checkSensitiveOperationAal2(supabase, user.id),
  ]);
  if (profileRow && profileRow.account_status !== 'active') {
    return NextResponse.json(
      { error: `Withdrawals blocked: account is ${profileRow.account_status}.` },
      { status: 403 }
    );
  }
  if (userCtrl.is_frozen || userCtrl.withdraw_paused || userCtrl.is_paused) {
    return NextResponse.json(
      {
        error: userCtrl.is_frozen
          ? `Account is frozen by Admin${userCtrl.freeze_reason ? `: ${userCtrl.freeze_reason}` : ''}.`
          : userCtrl.withdraw_paused
            ? 'Withdrawals are paused for your account by Admin.'
            : 'Your account is temporarily paused by Admin.',
      },
      { status: 403 }
    );
  }
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many withdrawal attempts. Retry in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }
  if (!aalCheck.allowed) {
    return NextResponse.json({ error: aalCheck.message, code: aalCheck.code }, { status: 403 });
  }

  const parsed = withdrawalRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid withdrawal request' },
      { status: 400 }
    );
  }

  const { data, error } = await supabase.rpc('request_token_withdrawal', {
    p_amount: parsed.data.amount,
    p_upi_id: parsed.data.upi_id,
    p_phone_number: parsed.data.phone_number ?? '',
    p_account_holder_name: parsed.data.account_holder_name,
    p_idempotency_key: parsed.data.idempotency_key ?? null,
  });

  if (error) {
    const msg = error.message || 'Could not submit withdrawal request';
    if (msg.includes('withdrawal_requests_amount_multiple_check')) {
      return NextResponse.json(
        { error: 'Withdrawal amount must be at least 50 A Tokens and a multiple of 50 (e.g. 50, 100, 150, 200).' },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
  return NextResponse.json({ withdrawal: data }, { status: 201 });
}
