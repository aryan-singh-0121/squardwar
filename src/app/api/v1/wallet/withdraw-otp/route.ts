/**
 * File: src/app/api/v1/wallet/withdraw-otp/route.ts
 * Kya Kam Hai (Job): Backend API route (POST) handling /api/v1/wallet/withdraw-otp requests.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: POST.
 * Dependencies: next/server.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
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
