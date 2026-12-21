/**
 * File: src/app/api/v1/push/subscribe/route.ts
 * Purpose: Next.js App Router API handler serving POST requests at /api/v1/push/subscribe.
 * Exports: POST.
 * DB tables: push_subscriptions.
 * Security: getFastAuthUser, checkSharedRateLimit.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/push/subsc...
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getFastAuthUser } from '@/lib/supabase/auth-fast';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import { isValidHttpsPushEndpoint } from '@/lib/utilities/upload-security';

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const [user, body] = await Promise.all([
    getFastAuthUser(supabase),
    request.json().catch(() => null) as Promise<{
      endpoint?: string;
      keys?: Record<string, string>;
    } | null>,
  ]);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rlKey = await hashRateLimitKey('push_subscribe', user.id);
  const rl = await checkSharedRateLimit(rlKey, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many subscription requests' }, { status: 429 });
  }

  if (
    !body?.endpoint ||
    !body?.keys ||
    typeof body.keys.p256dh !== 'string' ||
    typeof body.keys.auth !== 'string' ||
    !isValidHttpsPushEndpoint(body.endpoint)
  ) {
    return NextResponse.json({ error: 'Invalid or non-HTTPS push subscription endpoint' }, { status: 400 });
  }

  const { error } = await supabase.from('push_subscriptions').upsert(
    {
      user_id: user.id,
      endpoint: body.endpoint,
      subscription_keys: body.keys,
    },
    { onConflict: 'endpoint' }
  );

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ subscribed: true });
}
