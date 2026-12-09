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
