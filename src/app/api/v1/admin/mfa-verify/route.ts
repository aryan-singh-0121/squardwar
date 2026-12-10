import { NextResponse, type NextRequest } from 'next/server';
import { getFfadminSessionFromCookies } from '@/lib/auth/ffadmin';
import {
  createVaultMfaStepupToken,
  VAULT_MFA_COOKIE_NAME,
  verifyBase32TotpCode,
} from '@/lib/auth/totp';

export async function POST(request: NextRequest) {
  const ffSession = await getFfadminSessionFromCookies();
  if (!ffSession.valid || ffSession.role !== 'super_admin') {
    return NextResponse.json({ error: 'Father Admin session required' }, { status: 403 });
  }

  const totpSecret = process.env.FFADMIN_TOTP_SECRET?.trim();
  if (!totpSecret) {
    return NextResponse.json(
      { error: 'FFADMIN_TOTP_SECRET is not configured in server environment.' },
      { status: 400 }
    );
  }

  const body = (await request.json().catch(() => null)) as { code?: string } | null;
  if (!verifyBase32TotpCode(totpSecret, body?.code)) {
    return NextResponse.json({ error: 'Invalid 6-digit Authenticator code.' }, { status: 401 });
  }

  const token = createVaultMfaStepupToken(ffSession.username ?? 'Admin');
  const response = NextResponse.json({ verified: true, validMinutes: 30 });
  response.cookies.set(VAULT_MFA_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 30 * 60,
  });
  return response;
}
