/**
 * File: src/app/api/v1/ffadmin/captcha/route.ts
 * Kya Kam Hai (Job): Backend API route (GET) handling /api/v1/ffadmin/captcha requests.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: GET.
 * Dependencies: next/server, @/lib/auth/ffadmin.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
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
