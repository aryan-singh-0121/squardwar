/**
 * File: src/app/api/v1/auth/otp/verify/route.ts
 * Purpose: Next.js App Router API handler serving POST requests at /api/v1/auth/otp/verify.
 * Exports: POST.
 * Imports: next/server.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/auth/otp/v...
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    {
      code: 'PHONE_OTP_REMOVED',
      error: 'Mobile SMS OTP has been removed. Use Gmail 6-Digit OTP on Forgot Password.',
    },
    { status: 410 }
  );
}
