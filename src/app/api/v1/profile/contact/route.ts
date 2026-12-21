/**
 * File: src/app/api/v1/profile/contact/route.ts
 * Purpose: Next.js App Router API handler serving POST requests at /api/v1/profile/contact.
 * Exports: POST.
 * DB tables: profiles.
 * Security: checkSensitiveOperationAal2, safeParse | Caching: revalidatePublicTag.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/profile/co...
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { z } from 'zod';
import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { checkSensitiveOperationAal2 } from '@/lib/auth/mfa';
import { normalizePhoneNumberInput } from '@/lib/utilities/username';
import { revalidatePublicTag, userSessionTag } from '@/lib/cache/tags';

const contactUpdateSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').optional().or(z.literal('')),
  phone: z.string().trim().max(24).optional().or(z.literal('')),
});

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });
  }

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const aalCheck = await checkSensitiveOperationAal2(supabase, auth.user.id);
  if (!aalCheck.allowed) {
    return NextResponse.json({ error: aalCheck.message, code: aalCheck.code }, { status: 403 });
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('identity_verified, identity_locked')
    .eq('id', auth.user.id)
    .maybeSingle();

  if (profile?.identity_verified || profile?.identity_locked) {
    return NextResponse.json(
      {
        error: 'Verified Gmail and phone number are permanently fixed and cannot be changed.',
        code: 'PROFILE_LOCKED',
      },
      { status: 403 }
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = contactUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid contact details' },
      { status: 400 }
    );
  }

  const serviceDb = createServiceRoleSupabaseClient();
  if (!serviceDb) {
    return NextResponse.json({ error: 'Contact update service unavailable' }, { status: 503 });
  }

  const hasGoogleIdentity =
    auth.user.app_metadata?.provider === 'google' ||
    (auth.user.identities ?? []).some((i) => i.provider === 'google');

  const updatePayload: { email?: string; phone?: string } = {};

  const requestedEmail = parsed.data.email?.trim().toLowerCase() ?? '';
  const currentEmail = auth.user.email?.trim().toLowerCase() ?? '';
  const hasRealRegisteredEmail = Boolean(
    currentEmail && !/@users\.squadwar\.local$/i.test(currentEmail)
  );
  if (requestedEmail && requestedEmail !== currentEmail) {
    if (hasRealRegisteredEmail) {
      return NextResponse.json(
        {
          error: hasGoogleIdentity
            ? 'Google login email stays linked to your Google account. Save your phone number below instead.'
            : 'Your account signup email is permanently fixed for Forgot Password OTP and cannot be changed.',
        },
        { status: 400 }
      );
    }
    updatePayload.email = requestedEmail;
  }

  const rawPhone = parsed.data.phone?.trim() ?? '';
  if (rawPhone) {
    const normalizedPhone = normalizePhoneNumberInput(rawPhone);
    if (!normalizedPhone) {
      return NextResponse.json(
        { error: 'Enter a valid 10-digit Indian mobile number or international format (+91...).' },
        { status: 400 }
      );
    }
    if (normalizedPhone !== (auth.user.phone?.trim() ?? '')) {
      updatePayload.phone = normalizedPhone;
    }
  }

  if (Object.keys(updatePayload).length === 0) {
    return NextResponse.json({
      ok: true,
      email: auth.user.email ?? '',
      phone: auth.user.phone ?? '',
      message: 'Contact details are already up to date.',
    });
  }

  const { data: updated, error } = await serviceDb.auth.admin.updateUserById(auth.user.id, updatePayload);
  if (error) {
    const friendly = /already|exists|duplicate/i.test(error.message)
      ? 'This email or phone number is already registered with another player account.'
      : error.message;
    return NextResponse.json({ error: friendly }, { status: 400 });
  }

  revalidatePublicTag(userSessionTag(auth.user.id));

  return NextResponse.json({
    ok: true,
    email: updated.user.email ?? '',
    phone: updated.user.phone ?? '',
    message: 'Contact details saved cleanly!',
  });
}
