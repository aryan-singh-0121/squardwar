import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    {
      code: 'PHONE_OTP_REMOVED',
      error: 'Mobile SMS OTP has been removed. Use Gmail 6-Digit OTP on Forgot Password.',
    },
    { status: 410 }
  );
}
