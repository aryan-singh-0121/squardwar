/**
 * File: src/app/auth/callback/route.ts
 * Kya Kam Hai (Job): App Router metadata/PWA/auth route handler (route).
 * Controls Features: @/lib/supabase/server, @/lib/supabase/admin, @/features/admin/user-controls.
 * Additional Controls: @/lib/utilities/username, @/lib/auth/mfa, @/lib/permissions/roles.
 * Exports: GET.
 * Tables: profiles, user_roles | RPCs: claim_welcome_and_referral.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { ensureUniqueUserCode } from '@/features/admin/user-controls';
import {
  allocateUniqueUsername,
  isLegacyAutoUsername,
  pickPreferredUsernameSource,
} from '@/lib/utilities/username';
import { getServerMfaState } from '@/lib/auth/mfa';
import { isAnyAdmin } from '@/lib/permissions/roles';
import { resolvePostLoginDestination, sanitizeRedirectPath } from '@/lib/utilities/sanitize';
import type { AdminRole } from '@/types/database';

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const typeParam = searchParams.get('type');
  const errorParam = searchParams.get('error');
  const errorCode = searchParams.get('error_code');
  const errorDescription = searchParams.get('error_description');
  const rawNext = searchParams.get('next');
  const nextLocale = rawNext?.startsWith('/hi') ? 'hi' : 'en';
  const sanitizedRaw = sanitizeRedirectPath(rawNext, `/${nextLocale}`);
  const isRecoveryFlow =
    typeParam === 'recovery' ||
    sanitizedRaw.startsWith('/en/reset-password') ||
    sanitizedRaw.startsWith('/hi/reset-password');
  const next = isRecoveryFlow ? sanitizedRaw : resolvePostLoginDestination(rawNext, nextLocale);
  const locale = next.startsWith('/hi') ? 'hi' : 'en';

  const attachBrowseCookie = (res: NextResponse) => {
    res.cookies.set('ax_browse', '1', {
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      httpOnly: false,
    });
    res.cookies.delete('ax_pending_ref');
    return res;
  };

  if (errorParam || errorCode) {
    if (isRecoveryFlow) {
      return NextResponse.redirect(`${origin}/${locale}/reset-password?error=recovery_invalid`);
    }
    const rawErrMsg = errorDescription || errorCode || errorParam || 'auth_callback_failed';
    const errMsg = rawErrMsg.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 140) || 'auth_callback_failed';
    return NextResponse.redirect(`${origin}/${locale}/login?error=${encodeURIComponent(errMsg)}`);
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
        const createdAtMs = auth.user.created_at ? Date.parse(auth.user.created_at) : 0;
        const isFreshSignup = Number.isFinite(createdAtMs) && Date.now() - createdAtMs <= 15 * 60_000;
        const callbackRef =
          searchParams.get('ref')?.trim() ||
          request.cookies.get('ax_pending_ref')?.value?.trim() ||
          (typeof auth.user.user_metadata?.referral_code_used === 'string'
            ? auth.user.user_metadata.referral_code_used.trim()
            : null);
        await supabase.rpc('claim_welcome_and_referral', {
          p_referral_code: isFreshSignup ? callbackRef || null : null,
        }).then(() => undefined, () => undefined);
        const serviceDb = createServiceRoleSupabaseClient();
        await ensureUniqueUserCode(auth.user.id, serviceDb).catch(() => undefined);
        if (serviceDb) {
          try {
            const { data: currentProfile } = await serviceDb
              .from('profiles')
              .select('username, full_name, game_nickname')
              .eq('id', auth.user.id)
              .maybeSingle();
            if (
              currentProfile &&
              (!currentProfile.username ||
                isLegacyAutoUsername(currentProfile.username) ||
                (isFreshSignup && /_[0-9a-f]{5,8}$/i.test(currentProfile.username)))
            ) {
              const safeEmail =
                auth.user.email && !/@users\.squadwar\.local$/i.test(auth.user.email)
                  ? auth.user.email
                  : undefined;
              const sourceName = pickPreferredUsernameSource([
                currentProfile.full_name,
                typeof auth.user.user_metadata?.full_name === 'string'
                  ? auth.user.user_metadata.full_name
                  : null,
                typeof auth.user.user_metadata?.name === 'string' ? auth.user.user_metadata.name : null,
                currentProfile.game_nickname,
                safeEmail,
                currentProfile.username,
              ]);
              const cleanHandle = await allocateUniqueUsername(
                serviceDb,
                sourceName,
                auth.user.id,
                safeEmail
              );
              if (cleanHandle && cleanHandle !== currentProfile.username) {
                await serviceDb
                  .from('profiles')
                  .update({ username: cleanHandle })
                  .eq('id', auth.user.id);
              }
            }
          } catch {
            // Non-blocking: login continues even if optional handle polish fails
          }
        }

        const { data: roleRows } = await supabase.from('user_roles').select('role').eq('user_id', auth.user.id);
        const roles = (roleRows ?? []).map((r) => r.role as AdminRole);
        const isAdmin = isAnyAdmin(roles);

        const appProviders = Array.isArray((auth.user.app_metadata as { providers?: unknown } | undefined)?.providers)
          ? ((auth.user.app_metadata as { providers?: unknown[] }).providers ?? [])
          : [];
        const isGoogleOAuth =
          auth.user.app_metadata?.provider === 'google' ||
          appProviders.includes('google') ||
          (auth.user.identities ?? []).some((i) => i.provider === 'google');

        const explicitAdminNext = Boolean(
          rawNext && /^\/(?:en|hi)\/admin(?:\/|$)|^\/admin(?:\/|$)/.test(rawNext.trim())
        );

        // Google OAuth from player sign-in authenticates and logs straight into player pages without OTP interruption
        if (isGoogleOAuth && !isRecoveryFlow && rawNext && !explicitAdminNext) {
          const directPlayerDestination = resolvePostLoginDestination(rawNext, locale, false);
          return attachBrowseCookie(NextResponse.redirect(`${origin}${directPlayerDestination}`));
        }

        const mfa = await getServerMfaState(supabase, isAdmin);

        const defaultDestination = isRecoveryFlow
          ? `/${locale}/reset-password?recovery=1`
          : resolvePostLoginDestination(rawNext, locale, isAdmin);

        if (mfa.requiresAdminEnrollment && !isRecoveryFlow && defaultDestination.startsWith(`/${locale}/admin`)) {
          return attachBrowseCookie(
            NextResponse.redirect(
              `${origin}/${locale}/mfa?mode=enroll&required=1&next=${encodeURIComponent(defaultDestination)}`
            )
          );
        }
        if (
          mfa.requiresOtpVerification &&
          isAdmin &&
          defaultDestination.startsWith(`/${locale}/admin`)
        ) {
          return attachBrowseCookie(
            NextResponse.redirect(
              `${origin}/${locale}/mfa?mode=verify&next=${encodeURIComponent(defaultDestination)}`
            )
          );
        }
        return attachBrowseCookie(NextResponse.redirect(`${origin}${defaultDestination}`));
      }
      return attachBrowseCookie(NextResponse.redirect(`${origin}${next}`));
    }
  }

  if (isRecoveryFlow) {
    return NextResponse.redirect(`${origin}/${locale}/reset-password?error=recovery_invalid`);
  }
  return NextResponse.redirect(`${origin}/${locale}/login?error=auth_callback_failed`);
}
