import { NextResponse } from 'next/server';
import { FFADMIN_COOKIE_NAME } from '@/lib/auth/ffadmin';

export async function POST() {
  const response = NextResponse.json({ loggedOut: true });
  response.cookies.delete(FFADMIN_COOKIE_NAME);
  return response;
}
