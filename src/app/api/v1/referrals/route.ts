import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function GET(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const refParam = request.nextUrl.searchParams.get('ref')?.trim() || null;

  // Idempotently ensure new user gets their 9 Free A Tokens & referral linkage
  await supabase.rpc('claim_welcome_and_referral', {
    p_referral_code: refParam,
  });

  const [{ data: profile }, { data: wallet }, { data: referred }] = await Promise.all([
    supabase.from('profiles').select('referral_code, referred_by').eq('id', auth.user.id).maybeSingle(),
    supabase
      .from('token_wallets')
      .select('balance, reserved_balance, ar_balance, ar_total_earned, welcome_bonus_claimed')
      .eq('user_id', auth.user.id)
      .maybeSingle(),
    supabase
      .from('referrals')
      .select('id, referred_user_id, total_ar_earned, created_at, profiles:profiles!referrals_referred_user_id_fkey(username, game_nickname)')
      .eq('referrer_id', auth.user.id)
      .order('created_at', { ascending: false })
      .limit(50),
  ]);

  return NextResponse.json({
    referralCode: profile?.referral_code ?? null,
    referredBy: profile?.referred_by ?? null,
    aBalance: Math.max(0, (wallet?.balance ?? 0) - (wallet?.reserved_balance ?? 0)),
    arBalance: wallet?.ar_balance ?? 0,
    arTotalEarned: wallet?.ar_total_earned ?? 0,
    welcomeBonusClaimed: wallet?.welcome_bonus_claimed ?? false,
    referrals: referred ?? [],
  });
}

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { referralCode?: string } | null;
  const { data, error } = await supabase.rpc('claim_welcome_and_referral', {
    p_referral_code: body?.referralCode ?? null,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ wallet: data });
}
