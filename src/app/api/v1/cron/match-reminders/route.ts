/**
 * File: src/app/api/v1/cron/match-reminders/route.ts
 * Kya Kam Hai (Job): Backend API route (GET/POST) handling /api/v1/cron/match-reminders requests.
 * Controls Features: Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: GET, POST.
 * Dependencies: node:crypto, next/server, @/features/auth/admin-access, @/lib/notifications/match-reminders, @/lib/cache/retention.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { dispatchMatchReminders } from '@/lib/notifications/match-reminders';
import { runTenDayCacheCleanup } from '@/lib/cache/retention';

function safeBearerEquals(authHeader: string | null, expectedSecret: string): boolean {
  if (!authHeader || !expectedSecret) return false;
  const expected = `Bearer ${expectedSecret}`;
  const hashA = crypto.createHash('sha256').update(authHeader).digest();
  const hashB = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

async function runScheduledCronSweep() {
  const [res] = await Promise.all([dispatchMatchReminders(), runTenDayCacheCleanup()]);
  return NextResponse.json(res);
}

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    return NextResponse.json({ error: 'CRON_SECRET not configured' }, { status: 503 });
  }
  const authHeader = request.headers.get('authorization');
  if (!safeBearerEquals(authHeader, cronSecret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return runScheduledCronSweep();
}

export async function POST(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get('authorization');

  if (cronSecret && safeBearerEquals(authHeader, cronSecret)) {
    return runScheduledCronSweep();
  }

  // Allow explicitly authorized admins to trigger reminder sweeps from Admin Push Center
  const notifyAdmin = await getAuthorizedAdminContext('manage_announcements');
  const matchAdmin = notifyAdmin.authorized
    ? notifyAdmin
    : await getAuthorizedAdminContext('manage_matches');

  if (!matchAdmin.authorized) {
    return NextResponse.json({ error: 'Forbidden: CRON_SECRET or admin session required' }, { status: 403 });
  }

  const res = await dispatchMatchReminders();
  return NextResponse.json(res);
}
