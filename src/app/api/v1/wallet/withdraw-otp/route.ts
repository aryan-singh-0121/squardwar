import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    {
      code: 'WITHDRAW_OTP_REMOVED',
      error: 'Withdrawal OTP verification has been removed. Submit withdrawals directly from your Wallet.',
    },
    { status: 410 }
  );
}
