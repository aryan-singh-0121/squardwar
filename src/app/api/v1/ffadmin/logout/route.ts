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
