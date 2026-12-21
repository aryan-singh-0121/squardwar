/**
 * File: src/app/api/v1/notifications/route.ts
 * Purpose: Next.js App Router API handler serving GET/PATCH requests at /api/v1/notifications.
 * Exports: GET, PATCH.
 * DB tables: notifications.
 * Security: getFastAuthUser | Caching: revalidatePublicTag.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/notificati...
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getFastAuthUser } from '@/lib/supabase/auth-fast';
import { revalidatePublicTag, userSessionTag } from '@/lib/cache/tags';

export async function GET() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const user = await getFastAuthUser(supabase);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ notifications: data ?? [] });
}

export async function PATCH(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const [user, body] = await Promise.all([
    getFastAuthUser(supabase),
    request.json().catch(() => null) as Promise<{ notificationId?: string; markAll?: boolean } | null>,
  ]);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const now = new Date().toISOString();

  if (body?.markAll) {
    await supabase.from('notifications').update({ read_at: now }).eq('user_id', user.id).is('read_at', null);
    revalidatePublicTag(userSessionTag(user.id));
    return NextResponse.json({ updated: true });
  }

  if (body?.notificationId) {
    await supabase
      .from('notifications')
      .update({ read_at: now })
      .eq('id', body.notificationId)
      .eq('user_id', user.id);
    revalidatePublicTag(userSessionTag(user.id));
    return NextResponse.json({ updated: true });
  }

  return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
}
