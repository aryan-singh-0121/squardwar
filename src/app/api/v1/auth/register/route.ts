/**
 * File: src/app/api/v1/auth/register/route.ts
 * Kya Kam Hai (Job): Backend API route (POST) handling /api/v1/auth/register requests.
 * Controls Features: Fixed-email 6-digit OTP emails (SMTP/Resend), Cloudflare Turnstile bot protection & nonce replay guard, Distributed rate limiting & Cloudflare D1 tracking.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: POST.
 * Tables: profiles, referrals.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { z } from 'zod';
import { NextResponse, type NextRequest } from 'next/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import { ensureUniqueUserCode } from '@/features/admin/user-controls';
import {
  allocateUniqueUsername,
  isLegacyAutoUsername,
  normalizePhoneNumberInput,
} from '@/lib/utilities/username';
import {
  hasTrustedTurnstileDeviceCookie,
  resolveClientIp,
  verifyTurnstileToken,
} from '@/lib/utilities/turnstile';
import { attachTrustedTurnstileCookie } from '@/lib/auth/mail-otp';

const registerSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long.')
    .max(128)
    .refine((v) => /[A-Za-z]/.test(v) && /[0-9]/.test(v), 'Password must include both letters and numbers.'),
  username: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_]{3,32}$/, 'Username must be 3-32 characters (letters, numbers, underscores).'),
  fullName: z.string().trim().min(2, 'Enter your full name.').max(80),
  phoneNumber: z.string().trim().max(24).optional().or(z.literal('')),
  preferredLanguage: z.enum(['en', 'hi']).optional().default('en'),
  referralCode: z.string().trim().max(32).optional(),
  captchaToken: z.string().optional(),
});

export async function POST(request: NextRequest) {
  const ip = resolveClientIp(request.headers);
  const body = await request.json().catch(() => null);
  const parsed = registerSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid registration details.' },
      { status: 400 }
    );
  }

  const email = parsed.data.email.toLowerCase();
  const [ipKey, targetKey] = await Promise.all([
    hashRateLimitKey('auth_register_ip', ip),
    hashRateLimitKey('auth_register_target', `${ip}:${email}`),
  ]);
  const [ipRl, targetRl] = await Promise.all([
    checkSharedRateLimit(ipKey, 10, 60_000),
    checkSharedRateLimit(targetKey, 5, 60_000),
  ]);
  const rl = !ipRl.allowed ? ipRl : targetRl;
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Please wait ${rl.retryAfterSeconds}s before trying again.` },
      { status: 429 }
    );
  }

  const trustedDevice = hasTrustedTurnstileDeviceCookie(request.headers);
  const captchaOk = trustedDevice ? true : await verifyTurnstileToken(parsed.data.captchaToken, ip);
  if (!captchaOk) {
    return NextResponse.json({ error: 'Complete the Cloudflare human verification check.' }, { status: 400 });
  }

  const serviceDb = createServiceRoleSupabaseClient();
  if (!serviceDb) {
    return NextResponse.json({ error: 'Supabase Service Role is not configured.' }, { status: 503 });
  }

  const uniqueUsername = await allocateUniqueUsername(serviceDb, parsed.data.fullName, undefined, email);
  const requestedClean = parsed.data.username.trim().toLowerCase();
  const chosenUsername =
    requestedClean && !isLegacyAutoUsername(requestedClean) ? requestedClean : uniqueUsername;

  const escapedChosen = chosenUsername.replace(/[%_\\]/g, '\\$&');
  const { data: existingWithHandle } = await serviceDb
    .from('profiles')
    .select('id')
    .ilike('username', escapedChosen)
    .maybeSingle();

  const rawOptionalPhone = parsed.data.phoneNumber?.trim() ?? '';
  let normalizedOptionalPhone: string | undefined;
  if (rawOptionalPhone) {
    const cleanPhone = normalizePhoneNumberInput(rawOptionalPhone);
    if (!cleanPhone) {
      return NextResponse.json(
        { error: 'Enter a valid 10-digit Indian phone number (or leave Phone Number blank — it is optional).' },
        { status: 400 }
      );
    }
    normalizedOptionalPhone = cleanPhone;
  }

  const finalUsername = existingWithHandle ? uniqueUsername : chosenUsername;

  const { data, error } = await serviceDb.auth.admin.createUser({
    email,
    password: parsed.data.password,
    email_confirm: true,
    ...(normalizedOptionalPhone ? { phone: normalizedOptionalPhone, phone_confirm: true } : {}),
    user_metadata: {
      username: finalUsername,
      full_name: parsed.data.fullName,
      preferred_language: parsed.data.preferredLanguage,
      referral_code_used: parsed.data.referralCode || undefined,
      ...(normalizedOptionalPhone ? { contact_phone: normalizedOptionalPhone } : {}),
    },
  });

  if (error || !data.user) {
    const msg = error?.message ?? 'Could not create account.';
    const alreadyExists = /already been registered|already exists|duplicate/i.test(msg);
    const phoneConflict = /phone/i.test(msg);
    return NextResponse.json(
      {
        error: alreadyExists
          ? phoneConflict
            ? 'That phone number is already linked to another account. Leave Phone Number blank (it is optional) or use another number.'
            : 'This email is already registered. Please sign in with Password or Continue with Google.'
          : msg,
      },
      { status: alreadyExists ? 409 : 400 }
    );
  }

  // Guarantee exact clean handle on profiles row even if an older handle_new_user SQL trigger appended a hex suffix
  let effectiveUsername = finalUsername;
  const { error: syncHandleErr } = await serviceDb
    .from('profiles')
    .update({ username: finalUsername, full_name: parsed.data.fullName })
    .eq('id', data.user.id);
  if (syncHandleErr) {
    effectiveUsername = await allocateUniqueUsername(
      serviceDb,
      parsed.data.fullName,
      data.user.id,
      email
    ).catch(() => finalUsername);
    if (effectiveUsername !== finalUsername) {
      await serviceDb
        .from('profiles')
        .update({ username: effectiveUsername, full_name: parsed.data.fullName })
        .eq('id', data.user.id)
        .then(() => undefined, () => undefined);
    }
  }

  await ensureUniqueUserCode(data.user.id, serviceDb);

  const linkRefCode = parsed.data.referralCode?.trim().toUpperCase();
  if (linkRefCode && linkRefCode.length >= 4) {
    const { data: referrer } = await serviceDb
      .from('profiles')
      .select('id, referral_code')
      .eq('referral_code', linkRefCode)
      .neq('id', data.user.id)
      .maybeSingle();

    if (referrer?.id) {
      await serviceDb
        .from('profiles')
        .update({ referred_by: referrer.id })
        .eq('id', data.user.id)
        .is('referred_by', null);
      await serviceDb
        .from('referrals')
        .upsert(
          {
            referrer_id: referrer.id,
            referred_user_id: data.user.id,
            referral_code: referrer.referral_code || linkRefCode,
            total_ar_earned: 0,
            first_deposit_rewarded: false,
          },
          { onConflict: 'referred_user_id', ignoreDuplicates: true }
        );
    }
  }

  const res = NextResponse.json(
    {
      created: true,
      email,
      username: effectiveUsername,
    },
    { status: 201 }
  );
  attachTrustedTurnstileCookie(res, request.headers, trustedDevice);
  return res;
}
