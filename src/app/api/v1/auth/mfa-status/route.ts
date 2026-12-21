/**
 * File: src/app/api/v1/auth/mfa-status/route.ts
 * Purpose: Next.js App Router API handler serving GET/POST requests at /api/v1/auth/mfa-status.
 * Exports: GET, POST.
 * DB tables: user_roles.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/auth/mfa-s...
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { cookies } from 'next/headers';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getServerMfaState, MFA_SKIP_COOKIE_NAME } from '@/lib/auth/mfa';
import { isAnyAdmin } from '@/lib/permissions/roles';
import type { AdminRole } from '@/types/database';

export async function GET() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });
  }

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  const { data: roleRows } = await supabase.from('user_roles').select('role').eq('user_id', auth.user.id);
  const roles = (roleRows ?? []).map((r) => r.role as AdminRole);
  const isAdmin = isAnyAdmin(roles);

  const mfa = await getServerMfaState(supabase, isAdmin);
  const cookieStore = await cookies();
  const promptSkipped = cookieStore.get(MFA_SKIP_COOKIE_NAME)?.value === auth.user.id;

  return NextResponse.json({
    authenticated: true,
    userId: auth.user.id,
    isAdmin,
    roles,
    currentLevel: mfa.currentLevel,
    nextLevel: mfa.nextLevel,
    hasVerifiedTotp: mfa.hasVerifiedTotp,
    verifiedFactors: mfa.verifiedFactors,
    requiresAdminEnrollment: mfa.requiresAdminEnrollment,
    requiresOtpVerification: mfa.requiresOtpVerification,
    promptSkipped,
  });
}

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });
  }

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as { action?: string } | null;
  if (body?.action !== 'skip_prompt') {
    return NextResponse.json({ error: 'Unsupported MFA status action' }, { status: 400 });
  }

  const { data: roleRows } = await supabase.from('user_roles').select('role').eq('user_id', auth.user.id);
  const roles = (roleRows ?? []).map((r) => r.role as AdminRole);
  if (isAnyAdmin(roles)) {
    return NextResponse.json(
      { error: 'Admin accounts cannot skip mandatory Google Authenticator setup.' },
      { status: 403 }
    );
  }

  const res = NextResponse.json({ skipped: true });
  res.cookies.set(MFA_SKIP_COOKIE_NAME, auth.user.id, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 30 * 24 * 60 * 60,
  });
  return res;
}
