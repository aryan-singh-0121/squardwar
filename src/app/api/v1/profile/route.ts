import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { profileUpdateSchema } from '@/lib/validation/schemas';
import { checkSensitiveOperationAal2 } from '@/lib/auth/mfa';
import { revalidatePublicTag, userSessionTag } from '@/lib/cache/tags';

export async function GET() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', auth.user.id)
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  revalidatePublicTag(userSessionTag(auth.user.id));
  return NextResponse.json({ profile: data });
}

export async function PATCH(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const aalCheck = await checkSensitiveOperationAal2(supabase, auth.user.id);
  if (!aalCheck.allowed) {
    return NextResponse.json({ error: aalCheck.message, code: aalCheck.code }, { status: aalCheck.code ? 403 : 403 });
  }

  const body = await request.json().catch(() => null);
  if (body && ('email' in body || 'phone' in body)) {
    return NextResponse.json(
      { error: 'Gmail and phone number cannot be changed from player profile settings.', code: 'CONTACT_LOCKED' },
      { status: 403 }
    );
  }

  const parsed = profileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile' }, { status: 400 });
  }

  const { data: existingProfile, error: existingErr } = await supabase
    .from('profiles')
    .select('username, full_name, freefire_uid, game_nickname, identity_verified, identity_locked')
    .eq('id', auth.user.id)
    .single();

  if (existingErr || !existingProfile) {
    return NextResponse.json({ error: existingErr?.message ?? 'Profile not found' }, { status: 404 });
  }

  if (existingProfile.identity_locked) {
    const lockedMutation =
      parsed.data.username !== existingProfile.username ||
      (Boolean(existingProfile.full_name?.trim()) && parsed.data.full_name !== existingProfile.full_name) ||
      (Boolean(existingProfile.freefire_uid?.trim()) && parsed.data.freefire_uid !== existingProfile.freefire_uid) ||
      (Boolean(existingProfile.game_nickname?.trim()) && parsed.data.game_nickname !== existingProfile.game_nickname);

    if (lockedMutation) {
      return NextResponse.json(
        {
          error: 'Your profile is OTP-verified and permanently fixed. No further data changes are allowed.',
          code: 'PROFILE_LOCKED',
        },
        { status: 403 }
      );
    }
  }

  const { data, error } = await supabase
    .from('profiles')
    .update(parsed.data)
    .eq('id', auth.user.id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  revalidatePublicTag(userSessionTag(auth.user.id));
  return NextResponse.json({ profile: data });
}
