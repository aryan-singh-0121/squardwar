import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getServerMfaState } from '@/lib/auth/mfa';
import { isAnyAdmin } from '@/lib/permissions/roles';
import { sanitizeRedirectPath } from '@/lib/utilities/sanitize';
import type { AdminRole } from '@/types/database';

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const typeParam = searchParams.get('type');
  const errorParam = searchParams.get('error');
  const errorCode = searchParams.get('error_code');
  const rawNext = searchParams.get('next');
  const nextLocale = rawNext?.startsWith('/hi') ? 'hi' : 'en';
  const next = sanitizeRedirectPath(rawNext, `/${nextLocale}`);
  const locale = next.startsWith('/hi') ? 'hi' : 'en';
  const isRecoveryFlow =
    typeParam === 'recovery' || next.startsWith('/en/reset-password') || next.startsWith('/hi/reset-password');

  if (errorParam || errorCode) {
    if (isRecoveryFlow) {
      return NextResponse.redirect(`${origin}/${locale}/reset-password?error=recovery_invalid`);
    }
    return NextResponse.redirect(`${origin}/${locale}/login?error=${encodeURIComponent(errorCode || errorParam || 'auth_callback_failed')}`);
  }

  const supabase = await createServerSupabaseClient();
  if (supabase && (code || (tokenHash && typeParam))) {
    const authRes = code
      ? await supabase.auth.exchangeCodeForSession(code)
      : await supabase.auth.verifyOtp({
          token_hash: tokenHash!,
          type: typeParam as 'recovery' | 'email' | 'signup' | 'magiclink',
        });

    if (!authRes.error) {
      const { data: auth } = await supabase.auth.getUser();
      if (auth.user) {
        const callbackRef =
          searchParams.get('ref')?.trim() ||
          (typeof auth.user.user_metadata?.referral_code_used === 'string'
            ? auth.user.user_metadata.referral_code_used.trim()
            : null);
        await supabase.rpc('claim_welcome_and_referral', {
          p_referral_code: callbackRef || null,
        }).then(() => undefined, () => undefined);

        const { data: roleRows } = await supabase.from('user_roles').select('role').eq('user_id', auth.user.id);
        const roles = (roleRows ?? []).map((r) => r.role as AdminRole);
        const isAdmin = isAnyAdmin(roles);
        const mfa = await getServerMfaState(supabase, isAdmin);

        const defaultDestination = isRecoveryFlow
          ? `/${locale}/reset-password?recovery=1`
          : rawNext
            ? next
            : isAdmin
              ? `/${locale}/admin`
              : `/${locale}`;

        if (mfa.requiresAdminEnrollment && !isRecoveryFlow && defaultDestination.startsWith(`/${locale}/admin`)) {
          return NextResponse.redirect(
            `${origin}/${locale}/mfa?mode=enroll&required=1&next=${encodeURIComponent(defaultDestination)}`
          );
        }
        if (mfa.requiresOtpVerification) {
          return NextResponse.redirect(
            `${origin}/${locale}/mfa?mode=verify&next=${encodeURIComponent(defaultDestination)}`
          );
        }
        return NextResponse.redirect(`${origin}${defaultDestination}`);
      }
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  if (isRecoveryFlow) {
    return NextResponse.redirect(`${origin}/${locale}/reset-password?error=recovery_invalid`);
  }
  return NextResponse.redirect(`${origin}/${locale}/login?error=auth_callback_failed`);
}
