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
