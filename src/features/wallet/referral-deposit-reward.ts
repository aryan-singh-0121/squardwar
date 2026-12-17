import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { assertTreasuryCanIssue } from '@/features/wallet/treasury';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';

export const REFERRAL_FIRST_DEPOSIT_PERCENT = 0.08;
export const REFERRAL_FIRST_DEPOSIT_MAX_AR = 100;

export function calculateReferralFirstDepositReward(amountInr: number): number {
  if (!Number.isFinite(amountInr) || amountInr <= 0) return 0;
  return Math.min(
    REFERRAL_FIRST_DEPOSIT_MAX_AR,
    Math.max(0, Math.floor(amountInr * REFERRAL_FIRST_DEPOSIT_PERCENT))
  );
}

/**
 * Ensures a referrer receives 8% AR Tokens (max 100 AR) once upon the referred player's
 * FIRST approved deposit. Strictly idempotent via `ref_1st_dep_<referredUserId>` so it works
 * cleanly both with and without SQL migration 0033 applied yet.
 */
export async function ensureFirstDepositReferralReward(params: {
  client?: SupabaseClient | null;
  topupId: string;
  depositorUserId: string;
  amountInr: number;
  utrNumber?: string | null;
}): Promise<{ rewarded: boolean; rewardAr: number; referrerId: string | null }> {
  if (process.env.VITEST) {
    return { rewarded: false, rewardAr: 0, referrerId: null };
  }

  const db = createServiceRoleSupabaseClient() ?? params.client;
  if (!db) {
    return { rewarded: false, rewardAr: 0, referrerId: null };
  }

  const idempotencyKey = `ref_1st_dep_${params.depositorUserId}`;

  // 1. Check if already rewarded (e.g. inside SQL process_wallet_topup_request 0033)
  const { data: existingTx } = await db
    .from('token_transactions')
    .select('id, user_id, amount')
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle();

  if (existingTx) {
    return {
      rewarded: false,
      rewardAr: Number(existingTx.amount ?? 0),
      referrerId: existingTx.user_id ? String(existingTx.user_id) : null,
    };
  }

  // 2. Verify this is genuinely the depositor's FIRST approved topup
  const { count: priorCount } = await db
    .from('wallet_topup_requests')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', params.depositorUserId)
    .eq('status', 'approved')
    .neq('id', params.topupId);

  if ((priorCount ?? 0) > 0) {
    return { rewarded: false, rewardAr: 0, referrerId: null };
  }

  // 3. Resolve referrer from referrals table or profile.referred_by
  const [{ data: referralRow }, { data: depositorProfile }] = await Promise.all([
    db
      .from('referrals')
      .select('id, referrer_id, total_ar_earned')
      .eq('referred_user_id', params.depositorUserId)
      .maybeSingle(),
    db
      .from('profiles')
      .select('referred_by')
      .eq('id', params.depositorUserId)
      .maybeSingle(),
  ]);

  const referrerId =
    (referralRow?.referrer_id as string | undefined) ??
    (depositorProfile?.referred_by as string | undefined) ??
    null;

  if (!referrerId || referrerId === params.depositorUserId) {
    return { rewarded: false, rewardAr: 0, referrerId: null };
  }

  let rewardAr = calculateReferralFirstDepositReward(params.amountInr);
  if (rewardAr <= 0) {
    return { rewarded: false, rewardAr: 0, referrerId };
  }

  const treasuryCheck = await assertTreasuryCanIssue(db, 'AR', rewardAr);
  if (!treasuryCheck.allowed) {
    rewardAr = Math.min(rewardAr, treasuryCheck.status.availableVaultAR);
    if (rewardAr <= 0) {
      return { rewarded: false, rewardAr: 0, referrerId };
    }
  }

  const reason = `Referral 1st Deposit Reward (8% of ₹${params.amountInr}, max 100 AR): +${rewardAr} AR`;
  const { error: adjErr } = await db.rpc('admin_adjust_wallet', {
    p_user_id: referrerId,
    p_direction: 'credit',
    p_amount: rewardAr,
    p_reason: reason,
    p_token_currency: 'AR',
    p_idempotency_key: idempotencyKey,
  });

  if (adjErr) {
    return { rewarded: false, rewardAr: 0, referrerId };
  }

  await db
    .from('referrals')
    .upsert(
      {
        referrer_id: referrerId,
        referred_user_id: params.depositorUserId,
        referral_code: 'REF',
        total_ar_earned: Number(referralRow?.total_ar_earned ?? 0) + rewardAr,
      },
      { onConflict: 'referred_user_id' }
    )
    .then(() => undefined, () => undefined);

  await db
    .from('notifications')
    .upsert(
      {
        user_id: referrerId,
        type: 'announcement',
        title_en: `+${rewardAr} AR Referral Deposit Bonus!`,
        title_hi: `+${rewardAr} AR रेफरल जमा बोनस!`,
        message_en: `Your referred friend completed their 1st ₹${params.amountInr} deposit! You earned 8% = +${rewardAr} AR Tokens.`,
        message_hi: `आपके रेफरल ने पहला ₹${params.amountInr} ऐड मनी किया! आपको 8% = +${rewardAr} AR टोकन मिले।`,
        reference_id: params.topupId,
        dedupe_key: idempotencyKey,
      },
      { onConflict: 'dedupe_key', ignoreDuplicates: true }
    )
    .then(() => undefined, () => undefined);

  await sendWebPushToUsers([referrerId], {
    title: `+${rewardAr} AR Referral Reward (8% Bonus)!`,
    body: `Your referred friend made their 1st ₹${params.amountInr} deposit. +${rewardAr} AR credited!`,
    url: '/en/dashboard/wallet',
    tag: `ref-dep-${params.topupId}`,
  }).catch(() => undefined);

  return { rewarded: true, rewardAr, referrerId };
}
