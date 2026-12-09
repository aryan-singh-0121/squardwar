import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { checkRateLimit } from '@/lib/utilities/rate-limit';
import { isValidHttpsPushEndpoint } from '@/lib/utilities/upload-security';

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rl = checkRateLimit(`push_subscribe:${auth.user.id}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many subscription requests' }, { status: 429 });
  }

  const body = (await request.json().catch(() => null)) as {
    endpoint?: string;
    keys?: Record<string, string>;
  } | null;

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
      user_id: auth.user.id,
      endpoint: body.endpoint,
      subscription_keys: body.keys,
    },
    { onConflict: 'endpoint' }
  );

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ subscribed: true });
}
