/**
 * File: src/app/api/v1/auth/otp/send/route.ts
 * Purpose: Next.js App Router API handler serving POST requests at /api/v1/auth/otp/send.
 * Exports: POST.
 * Imports: next/server.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/auth/otp/s...
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    {
      code: 'PHONE_OTP_REMOVED',
      error: 'Mobile SMS OTP has been removed. Phone numbers are optional for contact only; use Gmail OTP for Forgot Password.',
    },
    { status: 410 }
  );
}
