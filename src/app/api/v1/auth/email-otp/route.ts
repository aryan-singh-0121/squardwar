/**
 * File: src/app/api/v1/auth/email-otp/route.ts
 * Kya Kam Hai (Job): Backend API route (POST) handling /api/v1/auth/email-otp requests.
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
      code: 'FORGOT_PASSWORD_ONLY',
      error: 'Email OTP is only enabled when resetting your password on Forgot Password.',
    },
    { status: 410 }
  );
}
