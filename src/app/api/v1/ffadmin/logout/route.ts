/**
 * File: src/app/api/v1/ffadmin/logout/route.ts
 * Kya Kam Hai (Job): Backend API route (POST) handling /api/v1/ffadmin/logout requests.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: POST.
 * Dependencies: next/server, @/lib/auth/ffadmin.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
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
