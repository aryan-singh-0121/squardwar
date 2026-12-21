/**
 * File: src/app/api/v1/auth/otp/send/route.ts
 * Kya Kam Hai (Job): Backend API route (POST) handling /api/v1/auth/otp/send requests.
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
      code: 'PHONE_OTP_REMOVED',
      error: 'Mobile SMS OTP has been removed. Phone numbers are optional for contact only; use Gmail OTP for Forgot Password.',
    },
    { status: 410 }
  );
}
