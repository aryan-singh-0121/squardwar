import { NextResponse, type NextRequest } from 'next/server';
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
  }),
  z.object({
    action: z.literal('verify'),
    channel: z.enum(['email', 'phone']).default('email'),
    code: z.string().trim().regex(/^[0-9]{6}$/, 'Enter the valid 6-digit OTP code.'),
  }),
]);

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

  if (parsed.data.action === 'send') {
    if (parsed.data.channel === 'phone') {
      const registeredPhone = auth.user.phone?.trim();
      if (!registeredPhone) {
        return NextResponse.json(
          { error: 'No registered phone number on this account. Use your registered Gmail OTP instead.' },
          { status: 400 }
        );
      }

      const { error } = await supabase.auth.signInWithOtp({ phone: registeredPhone });
      if (error) {
        const isTrialUnverified = /21608|verified tester|during trial|unverified/i.test(error.message);
        const isUnsupported = /unsupported phone provider|phone_provider_disabled/i.test(error.message);
        return NextResponse.json(
          {
            code: isTrialUnverified ? 'TWILIO_TRIAL_UNVERIFIED' : isUnsupported ? 'PHONE_PROVIDER_UNCONFIGURED' : undefined,
            error: isTrialUnverified
              ? 'Mobile SMS is in trial mode for this number. Choose Gmail 6-Digit OTP for instant withdrawal verification.'
              : error.message,
          },
          { status: 400 }
        );
      }

      return NextResponse.json({
        sent: true,
        channel: 'phone',
        targetMasked: maskPhone(registeredPhone),
      });
    }

    const registeredEmail = auth.user.email?.trim().toLowerCase();
    if (!registeredEmail) {
      return NextResponse.json(
        { error: 'No registered Gmail/email on this account. Choose Mobile OTP instead.' },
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
      toEmail: registeredEmail,
      otpCode,
      purpose: 'withdraw',
    });
    if (!mailRes.ok) {
      return NextResponse.json({ error: mailRes.error }, { status: 502 });
    }

    return NextResponse.json({
      sent: true,
      channel: 'email',
      targetMasked: maskEmail(registeredEmail),
      sender: OTP_SENDER_EMAIL,
    });
  }

  // action === 'verify'
  if (parsed.data.channel === 'phone') {
    const registeredPhone = auth.user.phone?.trim();
    if (!registeredPhone) {
      return NextResponse.json({ error: 'No registered phone number on account.' }, { status: 400 });
    }
    const { error } = await supabase.auth.verifyOtp({
      phone: registeredPhone,
      token: parsed.data.code,
      type: 'sms',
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
  if (verifyErr || !verifiedOk) {
    return NextResponse.json(
      { error: verifyErr?.message || 'Invalid or expired 6-digit withdrawal OTP.' },
      { status: 400 }
    );
  }

  const res = NextResponse.json({ verified: true, locked: true, channel: 'email' });
  attachWithdrawOtpGrantCookie(res, auth.user.id);
  return res;
}
