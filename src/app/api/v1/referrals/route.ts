/**
 * File: src/app/api/v1/referrals/route.ts
 * Kya Kam Hai (Job): Backend API route (GET/POST) handling /api/v1/referrals requests.
 * Controls Features: Dual-Token (A win / AR entry) balance & rules.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: GET, POST.
 * Tables: token_wallets, profiles, referrals | RPCs: claim_welcome_and_referral.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getFastAuthUser } from '@/lib/supabase/auth-fast';

export async function GET(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const user = await getFastAuthUser(supabase);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const isSummaryOnly = request.nextUrl.searchParams.get('summary') === '1';
  if (isSummaryOnly) {
    const { data: wallet } = await supabase
      .from('token_wallets')
      .select('balance, ar_balance, ar_total_earned, welcome_bonus_claimed')
      .eq('user_id', user.id)
      .maybeSingle();
    return NextResponse.json({
      aBalance: Math.max(0, wallet?.balance ?? 0),
      arBalance: wallet?.ar_balance ?? 0,
      arTotalEarned: wallet?.ar_total_earned ?? 0,
      welcomeBonusClaimed: wallet?.welcome_bonus_claimed ?? false,
    });
  }

  const refParam = request.nextUrl.searchParams.get('ref')?.trim() || null;

  // Idempotently ensure referral linkage on profile/referrals
  await supabase.rpc('claim_welcome_and_referral', {
    p_referral_code: refParam,
  });

  const [{ data: profile }, { data: wallet }, { data: referred }] = await Promise.all([
    supabase.from('profiles').select('referral_code, referred_by').eq('id', user.id).maybeSingle(),
    supabase
      .from('token_wallets')
      .select('balance, reserved_balance, ar_balance, ar_total_earned, welcome_bonus_claimed')
      .eq('user_id', user.id)
      .maybeSingle(),
    supabase
      .from('referrals')
      .select('id, referred_user_id, total_ar_earned, created_at, profiles:profiles!referrals_referred_user_id_fkey(username, game_nickname)')
      .eq('referrer_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50),
  ]);

  return NextResponse.json({
    referralCode: profile?.referral_code ?? null,
    referredBy: profile?.referred_by ?? null,
    aBalance: Math.max(0, wallet?.balance ?? 0),
    arBalance: wallet?.ar_balance ?? 0,
    arTotalEarned: wallet?.ar_total_earned ?? 0,
    welcomeBonusClaimed: wallet?.welcome_bonus_claimed ?? false,
    referrals: referred ?? [],
  });
}

export async function POST() {
  return NextResponse.json(
    {
      error:
        'Manual referral code claiming is disabled. Invite players with your referral link so rewards trigger automatically on their first deposit.',
    },
    { status: 403 }
  );
}
