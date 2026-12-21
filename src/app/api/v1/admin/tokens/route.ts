/**
 * File: src/app/api/v1/admin/tokens/route.ts
 * Kya Kam Hai (Job): Backend API route (GET/POST/PATCH/PUT/DELETE) handling /api/v1/admin/tokens requests.
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control.
 * Additional Controls: UPI QR top-up / withdrawal processing & proof flow.
 * Exports: GET, POST, PATCH, PUT, DELETE.
 * Tables: token_action_approvals, wallet_reconciliation_reports, withdrawal_requests | RPCs: reconcile_wallets_with_ledger, approve_win_reward_tokens, process_withdrawal_request, admin_adjust_wallet (+1 more).
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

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
        ? 'Google Authenticator / Vault TOTP (AAL2) verification required for admin token actions.'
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

function getActorIdentifier(ctx: { adminId: string | null; ffadminUsername?: string | null }): string {
  return ctx.adminId ?? (ctx.ffadminUsername ? `ffadmin:${ctx.ffadminUsername}` : 'super_admin');
}

type ExpectedApprovalSpec = {
  actionType: 'win_reward' | 'wallet_adjust' | 'withdrawal_payout';
  targetUserId: string;
  tokenCurrency: 'A' | 'AR';
  direction: 'credit' | 'debit' | 'payout';
  amount: number;
  tournamentId?: string;
  matchId?: string | null;
  requestId?: string;
};

async function verifyAndClaimApproval(
  client: NonNullable<Awaited<ReturnType<typeof getAuthorizedAdminContext>>['client']>,
  approvalId: string,
  actor: string,
  expected: ExpectedApprovalSpec
): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  const { data: appRow } = await client
    .from('token_action_approvals')
    .select('*')
    .eq('id', approvalId)
    .maybeSingle();

  if (!appRow || appRow.status !== 'pending') {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Approval request not found or already decided.' }, { status: 404 }),
    };
  }
  if (String(appRow.requested_by ?? '').toLowerCase() === actor.toLowerCase()) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: 'Second-person approval required: requester cannot approve their own token action.',
          code: 'DUAL_CONTROL_SELF_APPROVAL_FORBIDDEN',
        },
        { status: 403 }
      ),
    };
  }

  const payloadObj = (appRow.payload ?? {}) as Record<string, unknown>;
  const matchesParams =
    appRow.action_type === expected.actionType &&
    appRow.target_user_id === expected.targetUserId &&
    appRow.token_currency === expected.tokenCurrency &&
    appRow.direction === expected.direction &&
    Number(appRow.amount) === expected.amount &&
    (expected.tournamentId === undefined || payloadObj.tournament_id === expected.tournamentId) &&
    (expected.matchId === undefined || (payloadObj.match_id ?? null) === (expected.matchId ?? null)) &&
    (expected.requestId === undefined || payloadObj.request_id === expected.requestId);

  if (!matchesParams) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: 'Approval payload mismatch: request parameters do not match the queued dual-control approval.',
          code: 'DUAL_CONTROL_PAYLOAD_MISMATCH',
        },
        { status: 400 }
      ),
    };
  }

  const { data: claimed, error: claimErr } = await client
    .from('token_action_approvals')
    .update({ status: 'executed', approved_by: actor, decided_at: new Date().toISOString() })
    .eq('id', approvalId)
    .eq('status', 'pending')
    .select('id')
    .maybeSingle();

  if (claimErr || !claimed) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Approval already executed or claimed concurrently.', code: 'DUAL_CONTROL_CONFLICT' },
        { status: 409 }
      ),
    };
  }

  return { ok: true };
}

async function releaseApprovalClaim(
  client: NonNullable<Awaited<ReturnType<typeof getAuthorizedAdminContext>>['client']>,
  approvalId: string
) {
  await client
    .from('token_action_approvals')
    .update({ status: 'pending', approved_by: null, decided_at: null })
    .eq('id', approvalId);
}

export async function GET(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_wallet_payouts', {
    inlineTotpCode: request.headers.get('x-admin-totp'),
  });
  if (!ctx.authorized) return forbiddenAdminResponse(ctx);
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const runRecon = request.nextUrl.searchParams.get('reconcile') === '1';
  const reconResult = runRecon
    ? await ctx.client.rpc('reconcile_wallets_with_ledger').then((r) => r.data ?? null, () => null)
    : null;

  const [{ data: approvals }, { data: reports }] = await Promise.all([
    ctx.client.from('token_action_approvals').select('*').order('created_at', { ascending: false }).limit(50),
    ctx.client.from('wallet_reconciliation_reports').select('*').order('created_at', { ascending: false }).limit(10),
  ]);

  return NextResponse.json({
    approvals: approvals ?? [],
    reconciliationReports: reports ?? [],
    latestReconciliation: reconResult,
    dualApprovalRequired: process.env.REQUIRE_DUAL_TOKEN_APPROVAL === 'true',
  });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_wallet_payouts', {
    inlineTotpCode: request.headers.get('x-admin-totp'),
  });
  if (!ctx.authorized) return forbiddenAdminResponse(ctx);
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = await request.json().catch(() => null);
  const parsed = winRewardSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid token reward' }, { status: 400 });
  }

  const requireDual = process.env.REQUIRE_DUAL_TOKEN_APPROVAL === 'true' || Boolean(body?.queueForApproval);
  const actor = getActorIdentifier(ctx);
  if (requireDual && !body?.approvalId) {
    const idem = parsed.data.idempotency_key ?? `queue_win_${crypto.randomUUID()}`;
    const { data: queued, error: queueErr } = await ctx.client
      .from('token_action_approvals')
      .insert({
        action_type: 'win_reward',
        target_user_id: parsed.data.user_id,
        token_currency: 'A',
        direction: 'credit',
        amount: parsed.data.tokens,
        reason: parsed.data.note,
        payload: { tournament_id: parsed.data.tournament_id, match_id: parsed.data.match_id ?? null },
        idempotency_key: idem,
        requested_by: actor,
        status: 'pending',
      })
      .select()
      .single();
    if (queueErr) return NextResponse.json({ error: queueErr.message }, { status: 400 });
    return NextResponse.json({ queuedForSecondApproval: true, approval: queued }, { status: 202 });
  }

  if (body?.approvalId) {
    const claim = await verifyAndClaimApproval(ctx.client, String(body.approvalId), actor, {
      actionType: 'win_reward',
      targetUserId: parsed.data.user_id,
      tokenCurrency: 'A',
      direction: 'credit',
      amount: parsed.data.tokens,
      tournamentId: parsed.data.tournament_id,
      matchId: parsed.data.match_id ?? null,
    });
    if (!claim.ok) return claim.response;
  }

  const treasuryCheck = await assertTreasuryCanIssue(ctx.client, 'A', parsed.data.tokens);
  if (!treasuryCheck.allowed) {
    if (body?.approvalId) await releaseApprovalClaim(ctx.client, String(body.approvalId));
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

  if (error) {
    if (body?.approvalId) await releaseApprovalClaim(ctx.client, String(body.approvalId));
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await sendWebPushToUsers([parsed.data.user_id], {
    title: `+${parsed.data.tokens} A Tokens Won (Withdrawable)!`,
    body: parsed.data.note,
    url: '/en/dashboard/wallet',
    tag: `tokens-${parsed.data.user_id}`,
  });

  return NextResponse.json({ wallet: data });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_wallet_payouts', {
    inlineTotpCode: request.headers.get('x-admin-totp'),
  });
  if (!ctx.authorized) return forbiddenAdminResponse(ctx);
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = await request.json().catch(() => null);
  const parsed = withdrawalProcessSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid payout update' }, { status: 400 });
  }

  const requireDual =
    parsed.data.status === 'paid' &&
    (process.env.REQUIRE_DUAL_TOKEN_APPROVAL === 'true' || Boolean(body?.queueForApproval));
  const actor = getActorIdentifier(ctx);

  if ((requireDual && !body?.approvalId) || body?.approvalId) {
    const { data: wdRow } = await ctx.client
      .from('withdrawal_requests')
      .select('id, user_id, amount, status')
      .eq('id', parsed.data.request_id)
      .maybeSingle();

    if (!wdRow) {
      return NextResponse.json({ error: 'Withdrawal request not found' }, { status: 404 });
    }

    if (requireDual && !body?.approvalId) {
      const idem = `queue_wd_${parsed.data.request_id}_${Date.now()}`;
      const { data: queued, error: queueErr } = await ctx.client
        .from('token_action_approvals')
        .insert({
          action_type: 'withdrawal_payout',
          target_user_id: wdRow.user_id,
          token_currency: 'A',
          direction: 'payout',
          amount: Number(wdRow.amount),
          reason: (parsed.data.admin_note || 'Approve withdrawal payout').trim().slice(0, 300),
          payload: {
            request_id: parsed.data.request_id,
            payout_reference: parsed.data.payout_reference ?? null,
          },
          idempotency_key: idem,
          requested_by: actor,
          status: 'pending',
        })
        .select()
        .single();
      if (queueErr) return NextResponse.json({ error: queueErr.message }, { status: 400 });
      return NextResponse.json({ queuedForSecondApproval: true, approval: queued }, { status: 202 });
    }

    if (body?.approvalId) {
      const claim = await verifyAndClaimApproval(ctx.client, String(body.approvalId), actor, {
        actionType: 'withdrawal_payout',
        targetUserId: wdRow.user_id,
        tokenCurrency: 'A',
        direction: 'payout',
        amount: Number(wdRow.amount),
        requestId: parsed.data.request_id,
      });
      if (!claim.ok) return claim.response;
    }
  }

  const { data, error } = await ctx.client.rpc('process_withdrawal_request', {
    p_request_id: parsed.data.request_id,
    p_status: parsed.data.status,
    p_payout_reference: parsed.data.payout_reference ?? null,
    p_admin_note: parsed.data.admin_note,
    p_rejection_image_url: parsed.data.rejection_image_url ?? null,
    p_payout_proof_url: parsed.data.payout_proof_url ?? null,
  });

  if (error) {
    if (body?.approvalId) await releaseApprovalClaim(ctx.client, String(body.approvalId));
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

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
  const ctx = await getAuthorizedAdminContext('manage_wallet_payouts', {
    inlineTotpCode: request.headers.get('x-admin-totp'),
  });
  if (!ctx.authorized) return forbiddenAdminResponse(ctx);
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = await request.json().catch(() => null);
  const parsed = adminWalletAdjustSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid wallet adjustment' }, { status: 400 });
  }

  const requireDual = process.env.REQUIRE_DUAL_TOKEN_APPROVAL === 'true' || Boolean(body?.queueForApproval);
  const actor = getActorIdentifier(ctx);
  if (requireDual && !body?.approvalId) {
    const idem = parsed.data.idempotency_key ?? `queue_adj_${crypto.randomUUID()}`;
    const { data: queued, error: queueErr } = await ctx.client
      .from('token_action_approvals')
      .insert({
        action_type: 'wallet_adjust',
        target_user_id: parsed.data.user_id,
        token_currency: parsed.data.token_currency,
        direction: parsed.data.direction,
        amount: parsed.data.amount,
        reason: parsed.data.reason,
        payload: {},
        idempotency_key: idem,
        requested_by: actor,
        status: 'pending',
      })
      .select()
      .single();
    if (queueErr) return NextResponse.json({ error: queueErr.message }, { status: 400 });
    return NextResponse.json({ queuedForSecondApproval: true, approval: queued }, { status: 202 });
  }

  if (body?.approvalId) {
    const claim = await verifyAndClaimApproval(ctx.client, String(body.approvalId), actor, {
      actionType: 'wallet_adjust',
      targetUserId: parsed.data.user_id,
      tokenCurrency: parsed.data.token_currency,
      direction: parsed.data.direction,
      amount: parsed.data.amount,
    });
    if (!claim.ok) return claim.response;
  }

  if (parsed.data.direction === 'credit') {
    const treasuryCheck = await assertTreasuryCanIssue(
      ctx.client,
      parsed.data.token_currency,
      parsed.data.amount
    );
    if (!treasuryCheck.allowed) {
      if (body?.approvalId) await releaseApprovalClaim(ctx.client, String(body.approvalId));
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

  if (error) {
    if (body?.approvalId) await releaseApprovalClaim(ctx.client, String(body.approvalId));
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await sendWebPushToUsers([parsed.data.user_id], {
    title: `Wallet ${parsed.data.direction === 'credit' ? 'Credited' : 'Adjusted'}: ${parsed.data.amount} ${parsed.data.token_currency} Tokens`,
    body: parsed.data.reason,
    url: '/en/dashboard/wallet',
    tag: `adj-${parsed.data.user_id}`,
  });

  return NextResponse.json({ wallet: data });
}

export async function DELETE(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_wallet_payouts', {
    inlineTotpCode: request.headers.get('x-admin-totp'),
  });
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
