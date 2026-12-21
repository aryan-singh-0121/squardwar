/**
 * File: src/app/api/v1/auth/session-summary/route.ts
 * Purpose: Next.js App Router API handler serving GET requests at /api/v1/auth/session-summary.
 * Exports: dynamic, GET.
 * Key internal imports: @/features/auth/session.
 * Security: getAuthSessionContext.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/auth/sessi...
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getAuthSessionContext } from '@/features/auth/session';

export const dynamic = 'force-dynamic';

export async function GET() {
  const cookieStore = await cookies();
  const hasAuthCookie = cookieStore
    .getAll()
    .some((c) => c.name.startsWith('sb-') || c.name === 'arenax_ffadmin_session');

  if (!hasAuthCookie) {
    return NextResponse.json(
      {
        isLoggedIn: false,
        userId: null,
        email: '',
        username: null,
        fullName: '',
        freefireUid: '',
        gameNickname: '',
        ffLevel: null,
        identityVerified: false,
        roles: [],
        unreadNotifications: 0,
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  const session = await getAuthSessionContext();
  const rawEmail = session.user?.email?.trim().toLowerCase() ?? '';
  const fixedEmail = rawEmail && !/@users\.squadwar\.local$/i.test(rawEmail) ? rawEmail : '';
  return NextResponse.json(
    {
      isLoggedIn: Boolean(session.user),
      userId: session.user?.id ?? null,
      email: fixedEmail,
      username: session.profile?.username ?? null,
      fullName: session.profile?.full_name ?? '',
      freefireUid: session.profile?.freefire_uid ?? '',
      gameNickname: session.profile?.game_nickname ?? '',
      ffLevel: session.profile?.ff_level ?? null,
      identityVerified: Boolean(session.profile?.identity_verified),
      roles: session.roles,
      unreadNotifications: session.unreadNotifications,
    },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}
