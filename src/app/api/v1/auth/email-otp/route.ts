/**
 * File: src/app/api/v1/auth/email-otp/route.ts
 * Purpose: Next.js App Router API handler serving POST requests at /api/v1/auth/email-otp.
 * Exports: POST.
 * Imports: next/server.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/auth/email...
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    {
      code: 'FORGOT_PASSWORD_ONLY',
      error: 'Email OTP is only enabled when resetting your password on Forgot Password.',
    },
    { status: 410 }
  );
}
