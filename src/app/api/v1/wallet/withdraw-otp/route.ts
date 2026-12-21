/**
 * File: src/app/api/v1/wallet/withdraw-otp/route.ts
 * Purpose: Next.js App Router API handler serving POST requests at /api/v1/wallet/withdraw-otp.
 * Exports: POST.
 * Imports: next/server.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/wallet/wit...
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    {
      code: 'WITHDRAW_OTP_REMOVED',
      error: 'Withdrawal OTP verification has been removed. Submit withdrawals directly from your Wallet.',
    },
    { status: 410 }
  );
}
