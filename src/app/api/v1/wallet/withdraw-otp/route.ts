import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import { resolveClientIp } from '@/lib/utilities/turnstile';
import { OTP_SENDER_EMAIL, sendSquadWarOtpEmail } from '@/lib/auth/mail-otp';
import {
  attachWithdrawOtpGrantCookie,
  lockVerifiedProfileIdentity,
} from '@/lib/auth/profile-lock';

const withdrawOtpSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('send'),
    channel: z.enum(['email', 'phone']).default('email'),
    email: z.string().trim().email('Enter a valid Gmail / email address.').optional(),
    phoneNumber: z.string().trim().max(24).optional(),
  }),
  z.object({
    action: z.literal('verify'),
    channel: z.enum(['email', 'phone']).default('email'),
    email: z.string().trim().email('Enter a valid Gmail / email address.').optional(),
    phoneNumber: z.string().trim().max(24).optional(),
    code: z.string().trim().regex(/^[0-9]{6}$/, 'Enter the valid 6-digit OTP code.'),
  }),
]);

function isSyntheticEmail(email: string | null | undefined): boolean {
  return !email || /@users\.squadwar\.local$/i.test(email.trim());
}

function normalizeWithdrawPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/[\s\-()]/g, '');
  if (!cleaned) return null;
  if (/^[0-9]{10}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  if (/^\+91[0-9]{10}$/.test(cleaned)) {
    return cleaned;
  }
  if (/^\+[1-9][0-9]{7,14}$/.test(cleaned) && !cleaned.startsWith('+91')) {
    return cleaned;
  }
  return null;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return email;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

function maskPhone(phone: string): string {
  if (phone.length < 6) return phone;
  return `${phone.slice(0, 3)}****${phone.slice(-3)}`;
}

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase not configured.' }, { status: 503 });
  }

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const ip = resolveClientIp(request.headers);
  const rlKey = await hashRateLimitKey('withdraw_otp', `${auth.user.id}:${ip}`);
  const rl = await checkSharedRateLimit(rlKey, 6, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many OTP requests. Retry in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = withdrawOtpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid withdrawal OTP request.' },
      { status: 400 }
    );
  }

  const serviceDb = createServiceRoleSupabaseClient();
  if (!serviceDb) {
    return NextResponse.json({ error: 'Supabase service role is not configured.' }, { status: 503 });
  }

  const registeredPhone = auth.user.phone?.trim() || '';
  const requestedPhone = normalizeWithdrawPhone(parsed.data.phoneNumber);
  const targetPhone = registeredPhone || requestedPhone || '';

  const accountEmail = auth.user.email?.trim().toLowerCase() || '';
  const accountHasRealEmail = Boolean(accountEmail && !isSyntheticEmail(accountEmail));
  const requestedEmail = parsed.data.email?.trim().toLowerCase() || '';
  const targetEmail = accountHasRealEmail
    ? accountEmail
    : !isSyntheticEmail(requestedEmail)
      ? requestedEmail
      : '';

  if (parsed.data.action === 'send') {
    if (parsed.data.channel === 'phone') {
      if (!targetPhone) {
        return NextResponse.json(
          { error: 'Enter a valid 10-digit phone number (+91) or switch to Gmail OTP.' },
          { status: 400 }
        );
      }

      const isAlreadyLinked = Boolean(registeredPhone && targetPhone === registeredPhone);
      const { error } = isAlreadyLinked
        ? await supabase.auth.signInWithOtp({ phone: targetPhone })
        : await supabase.auth.updateUser({ phone: targetPhone });
      if (error) {
        const isTrialUnverified = /21608|verified tester|during trial|unverified/i.test(error.message);
        const isUnsupported = /unsupported phone provider|phone_provider_disabled/i.test(error.message);
        const isInvalidTo = /60200|invalid parameter\s+`?to`?|invalid phone/i.test(error.message);
        return NextResponse.json(
          {
            code: isInvalidTo
              ? 'INVALID_PHONE_NUMBER'
              : isTrialUnverified
                ? 'TWILIO_TRIAL_UNVERIFIED'
                : isUnsupported
                  ? 'PHONE_PROVIDER_UNCONFIGURED'
                  : undefined,
            error: isInvalidTo
              ? 'Enter a valid 10-digit Indian phone number (+91) without extra digits.'
              : isTrialUnverified
                ? 'Mobile SMS is in trial mode for unverified numbers. Use Gmail 6-Digit OTP for instant verification.'
                : isUnsupported
                  ? 'SMS OTP provider is currently inactive on Supabase. Choose Gmail 6-Digit OTP instead.'
                  : error.message,
          },
          { status: 400 }
        );
      }

      return NextResponse.json({
        sent: true,
        channel: 'phone',
        mode: isAlreadyLinked ? 'sms' : 'phone_change',
        targetMasked: maskPhone(targetPhone),
      });
    }

    if (!targetEmail) {
      return NextResponse.json(
        { error: 'Enter a valid Gmail address or switch to Phone OTP.' },
        { status: 400 }
      );
    }

    const { data: otpCode, error: rpcError } = await serviceDb.rpc('issue_server_withdrawal_otp', {
      p_user_id: auth.user.id,
      p_purpose: 'withdrawal_otp',
    });
    if (rpcError || typeof otpCode !== 'string' || !/^[0-9]{6}$/.test(otpCode)) {
      return NextResponse.json(
        { error: rpcError?.message ?? 'Could not issue withdrawal OTP.' },
        { status: 500 }
      );
    }

    const mailRes = await sendSquadWarOtpEmail({
      toEmail: targetEmail,
      otpCode,
      purpose: 'withdraw',
    });
    if (!mailRes.ok) {
      // Fall back to Supabase Auth email OTP when SMTP fails/missing and account owns this email
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
      const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
      if (accountHasRealEmail && targetEmail === accountEmail && supabaseUrl && supabaseAnonKey) {
        const publicClient = createClient(supabaseUrl, supabaseAnonKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { error: supaEmailErr } = await publicClient.auth.signInWithOtp({
          email: targetEmail,
          options: { shouldCreateUser: false },
        });
        if (!supaEmailErr) {
          return NextResponse.json({
            sent: true,
            channel: 'email',
            targetMasked: maskEmail(targetEmail),
            sender: OTP_SENDER_EMAIL,
            via: 'supabase_email_otp',
          });
        }
      }
      return NextResponse.json(
        { code: mailRes.authError ? 'SMTP_AUTH_FAILED' : undefined, error: mailRes.error },
        { status: 502 }
      );
    }

    return NextResponse.json({
      sent: true,
      channel: 'email',
      targetMasked: maskEmail(targetEmail),
      sender: OTP_SENDER_EMAIL,
    });
  }

  // action === 'verify'
  if (parsed.data.channel === 'phone') {
    if (!targetPhone) {
      return NextResponse.json({ error: 'Enter your phone number to verify SMS OTP.' }, { status: 400 });
    }
    const isAlreadyLinked = Boolean(registeredPhone && targetPhone === registeredPhone);
    const { error } = await supabase.auth.verifyOtp({
      phone: targetPhone,
      token: parsed.data.code,
      type: isAlreadyLinked ? 'sms' : 'phone_change',
    });
    if (error) {
      return NextResponse.json({ error: error.message || 'Invalid or expired SMS OTP.' }, { status: 400 });
    }
    await lockVerifiedProfileIdentity(auth.user.id, 'withdrawal_otp');
    const res = NextResponse.json({ verified: true, locked: true, channel: 'phone' });
    attachWithdrawOtpGrantCookie(res, auth.user.id);
    return res;
  }

  const { data: verifiedOk, error: verifyErr } = await serviceDb.rpc('verify_server_withdrawal_otp', {
    p_user_id: auth.user.id,
    p_code: parsed.data.code,
    p_purpose: 'withdrawal_otp',
  });

  let isEmailVerified = Boolean(!verifyErr && verifiedOk);
  if (!isEmailVerified && accountHasRealEmail && targetEmail === accountEmail) {
    const { error: supaVerifyErr } = await supabase.auth.verifyOtp({
      email: targetEmail,
      token: parsed.data.code,
      type: 'email',
    });
    isEmailVerified = !supaVerifyErr;
  }

  if (!isEmailVerified) {
    return NextResponse.json(
      { error: verifyErr?.message || 'Invalid or expired 6-digit withdrawal OTP.' },
      { status: 400 }
    );
  }

  await lockVerifiedProfileIdentity(auth.user.id, 'withdrawal_otp');
  const res = NextResponse.json({ verified: true, locked: true, channel: 'email' });
  attachWithdrawOtpGrantCookie(res, auth.user.id);
  return res;
}
