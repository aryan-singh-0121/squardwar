/**
 * File: src/app/api/v1/ffadmin/captcha/route.ts
 * Purpose: Next.js App Router API handler serving GET requests at /api/v1/ffadmin/captcha.
 * Exports: GET.
 * Key internal imports: @/lib/auth/ffadmin.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/ffadmin/ca...
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { NextResponse } from 'next/server';
import { createCaptchaChallenge } from '@/lib/auth/ffadmin';

export async function GET() {
  const challenge = createCaptchaChallenge();
  return NextResponse.json(challenge, {
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    },
  });
}
