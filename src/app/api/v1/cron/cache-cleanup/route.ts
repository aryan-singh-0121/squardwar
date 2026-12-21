/**
 * File: src/app/api/v1/cron/cache-cleanup/route.ts
 * Kya Kam Hai (Job): Backend API route (GET/POST) handling /api/v1/cron/cache-cleanup requests.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: GET, POST.
 * Dependencies: node:crypto, next/server, @/features/auth/admin-access, @/lib/cache/retention.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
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
