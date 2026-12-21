/**
 * File: src/app/api/v1/ffadmin/logout/route.ts
 * Purpose: Next.js App Router API handler serving POST requests at /api/v1/ffadmin/logout.
 * Exports: POST.
 * Key internal imports: @/lib/auth/ffadmin.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/ffadmin/lo...
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  FFADMIN_COOKIE_NAME,
  FFADMIN_STEPUP_COOKIE,
  revokeFfadminSession,
} from '@/lib/auth/ffadmin';

export async function POST(request: NextRequest) {
  await revokeFfadminSession(request.cookies.get(FFADMIN_COOKIE_NAME)?.value);
  const response = NextResponse.json({ loggedOut: true });
  response.cookies.delete(FFADMIN_COOKIE_NAME);
  response.cookies.delete(FFADMIN_STEPUP_COOKIE);
  return response;
}
