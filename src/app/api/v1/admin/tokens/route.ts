import { NextResponse, type NextRequest } from 'next/server';
import {
  adminWalletAdjustSchema,
  matchRefundSchema,
  winRewardSchema,
  withdrawalProcessSchema,
} from '@/lib/validation/schemas';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { assertTreasuryCanIssue } from '@/features/wallet/treasury';

function forbiddenAdminResponse(ctx: { mfaRequired?: boolean; enrollRequired?: boolean }) {
  return NextResponse.json(
    {
      error: ctx.mfaRequired
        ? 'Google Authenticator (AAL2) verification required for admin token actions.'
        : 'Forbidden',
      code: ctx.mfaRequired
        ? ctx.enrollRequired
          ? 'ADMIN_MFA_ENROLL_REQUIRED'
          : 'MFA_AAL2_REQUIRED'
        : undefined,
    },
    { status: 403 }
  );
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_wallet_payouts');
  if (!ctx.authorized) return forbiddenAdminResponse(ctx);
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = await request.json().catch(() => null);
  const parsed = winRewardSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid token reward' }, { status: 400 });
  }

  const treasuryCheck = await assertTreasuryCanIssue(ctx.client, 'A', parsed.data.tokens);
  if (!treasuryCheck.allowed) {
    return NextResponse.json(
      { error: treasuryCheck.message, code: treasuryCheck.code, treasury: treasuryCheck.status },
      { status: 400 }
    );
  }

  const { data, error } = await ctx.client.rpc('approve_win_reward_tokens', {
    p_user_id: parsed.data.user_id,
    p_tournament_id: parsed.data.tournament_id,
    p_match_id: parsed.data.match_id ?? null,
    p_tokens: parsed.data.tokens,
    p_note: parsed.data.note,
    p_idempotency_key: parsed.data.idempotency_key ?? null,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await sendWebPushToUsers([parsed.data.user_id], {
    title: `+${parsed.data.tokens} A Tokens Won (Withdrawable)!`,
    body: parsed.data.note,
    url: '/en/dashboard/wallet',
    tag: `tokens-${parsed.data.user_id}`,
  });

  return NextResponse.json({ wallet: data });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_wallet_payouts');
  if (!ctx.authorized) return forbiddenAdminResponse(ctx);
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = await request.json().catch(() => null);
  const parsed = withdrawalProcessSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid payout update' }, { status: 400 });
  }

  const { data, error } = await ctx.client.rpc('process_withdrawal_request', {
    p_request_id: parsed.data.request_id,
    p_status: parsed.data.status,
    p_payout_reference: parsed.data.payout_reference ?? null,
    p_admin_note: parsed.data.admin_note,
    p_rejection_image_url: parsed.data.rejection_image_url ?? null,
    p_payout_proof_url: parsed.data.payout_proof_url ?? null,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  if (data?.user_id && parsed.data.status === 'paid') {
    await sendWebPushToUsers([data.user_id], {
      title: `Withdrawal Paid: ${data.amount} Tokens`,
      body: `Paid to ${data.account_holder_name || data.upi_id} (${data.upi_id}). Ref: ${data.payout_reference || 'Completed'}`,
      url: '/en/dashboard/wallet',
      tag: `wd-${data.id}`,
    });
  } else if (data?.user_id && parsed.data.status === 'rejected') {
    await sendWebPushToUsers([data.user_id], {
      title: `Withdrawal Cancelled: ${data.amount} Tokens`,
      body: parsed.data.admin_note || 'Cancelled by administrator. Open Wallet to view reason.',
      url: '/en/dashboard/wallet',
      tag: `wd-cancel-${data.id}`,
    });
  }

  return NextResponse.json({ withdrawal: data });
}

export async function PUT(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_wallet_payouts');
  if (!ctx.authorized) return forbiddenAdminResponse(ctx);
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = await request.json().catch(() => null);
  const parsed = adminWalletAdjustSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid wallet adjustment' }, { status: 400 });
  }

  if (parsed.data.direction === 'credit') {
    const treasuryCheck = await assertTreasuryCanIssue(
      ctx.client,
      parsed.data.token_currency,
      parsed.data.amount
    );
    if (!treasuryCheck.allowed) {
      return NextResponse.json(
        { error: treasuryCheck.message, code: treasuryCheck.code, treasury: treasuryCheck.status },
        { status: 400 }
      );
    }
  }

  const { data, error } = await ctx.client.rpc('admin_adjust_wallet', {
    p_user_id: parsed.data.user_id,
    p_direction: parsed.data.direction,
    p_amount: parsed.data.amount,
    p_reason: parsed.data.reason,
    p_token_currency: parsed.data.token_currency,
    p_idempotency_key: parsed.data.idempotency_key ?? null,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await sendWebPushToUsers([parsed.data.user_id], {
    title: `Wallet ${parsed.data.direction === 'credit' ? 'Credited' : 'Adjusted'}: ${parsed.data.amount} ${parsed.data.token_currency} Tokens`,
    body: parsed.data.reason,
    url: '/en/dashboard/wallet',
    tag: `adj-${parsed.data.user_id}`,
  });

  return NextResponse.json({ wallet: data });
}

export async function DELETE(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_wallet_payouts');
  if (!ctx.authorized) return forbiddenAdminResponse(ctx);
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = await request.json().catch(() => null);
  const parsed = matchRefundSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid refund request' }, { status: 400 });
  }

  const { data, error } = await ctx.client.rpc('refund_match_tokens', {
    p_registration_id: parsed.data.registration_id,
    p_reason: parsed.data.reason,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ registration: data });
}
