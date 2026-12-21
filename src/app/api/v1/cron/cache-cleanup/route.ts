/**
 * File: src/app/api/v1/cron/cache-cleanup/route.ts
 * Purpose: Next.js App Router API handler serving GET/POST requests at /api/v1/cron/cache-cleanup.
 * Exports: GET, POST.
 * Key internal imports: @/features/auth/admin-access, @/lib/cache/retention.
 * Security: getAuthorizedAdminContext.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/cron/cache...
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { getLastRetentionSummary, runTenDayCacheCleanup } from '@/lib/cache/retention';

function safeBearerEquals(authHeader: string | null, expectedSecret: string): boolean {
  if (!authHeader) return false;
  const expected = `Bearer ${expectedSecret}`;
  const hashA = crypto.createHash('sha256').update(authHeader).digest();
  const hashB = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

async function authorizeCleanup(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get('authorization');
  if (cronSecret && safeBearerEquals(authHeader, cronSecret)) {
    return { authorized: true as const, via: 'cron' as const, adminId: null };
  }

  const admin = await getAuthorizedAdminContext('manage_site_settings');
  if (admin.authorized) {
    return { authorized: true as const, via: 'admin' as const, adminId: admin.adminId };
  }

  return { authorized: false as const };
}

export async function GET(request: NextRequest) {
  const auth = await authorizeCleanup(request);
  if (!auth.authorized) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const force = request.nextUrl.searchParams.get('force') === '1';
  const summary = force ? await runTenDayCacheCleanup({ force: true }) : await getLastRetentionSummary();
  return NextResponse.json({
    ok: true,
    retentionDays: 10,
    summary,
  });
}

export async function POST(request: NextRequest) {
  const auth = await authorizeCleanup(request);
  if (!auth.authorized) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const summary = await runTenDayCacheCleanup({ force: true });
  return NextResponse.json({
    ok: true,
    retentionDays: 10,
    triggeredBy: auth.via,
    summary,
  });
}
