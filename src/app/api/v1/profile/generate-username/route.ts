/**
 * File: src/app/api/v1/profile/generate-username/route.ts
 * Kya Kam Hai (Job): Backend API route (POST) handling /api/v1/profile/generate-username requests.
 * Controls Features: @/lib/supabase/server, @/lib/supabase/admin, @/lib/utilities/username.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: POST.
 * Tables: profiles.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { allocateUniqueUsername, pickPreferredUsernameSource } from '@/lib/utilities/username';

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
  }

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as { fullName?: string } | null;
  const safeEmail =
    auth.user.email && !/@users\.squadwar\.local$/i.test(auth.user.email)
      ? auth.user.email
      : undefined;
  let sourceName = body?.fullName?.trim() ?? '';

  if (sourceName.length < 2) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name, game_nickname, username')
      .eq('id', auth.user.id)
      .maybeSingle();

    sourceName = pickPreferredUsernameSource([
      profile?.full_name,
      typeof auth.user.user_metadata?.full_name === 'string' ? auth.user.user_metadata.full_name : null,
      typeof auth.user.user_metadata?.name === 'string' ? auth.user.user_metadata.name : null,
      profile?.game_nickname,
      safeEmail,
      profile?.username,
    ]);
  }

  const readDb = createServiceRoleSupabaseClient() ?? supabase;
  const username = await allocateUniqueUsername(readDb, sourceName, auth.user.id, safeEmail);

  return NextResponse.json({ username });
}
