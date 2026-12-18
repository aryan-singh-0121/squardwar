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
