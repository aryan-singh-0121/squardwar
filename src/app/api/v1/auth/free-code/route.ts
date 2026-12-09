import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { checkRateLimit } from '@/lib/utilities/rate-limit';

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rl = checkRateLimit(`free_code:${auth.user.id}`, 5, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Please wait ${rl.retryAfterSeconds}s before requesting another code.` },
      { status: 429 }
    );
  }

  const body = (await request.json().catch(() => null)) as {
    action?: 'generate' | 'verify';
    purpose?: string;
    code?: string;
  } | null;

  const purpose = (body?.purpose || 'account_verify').slice(0, 40);

  if (body?.action === 'verify') {
    const code = (body.code || '').trim();
    if (!/^[0-9]{6}$/.test(code)) {
      return NextResponse.json({ error: 'Enter a valid 6-digit code.' }, { status: 400 });
    }
    const { data, error } = await supabase.rpc('verify_free_access_code', {
      p_code: code,
      p_purpose: purpose,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ verified: Boolean(data) });
  }

  const { data, error } = await supabase.rpc('generate_free_access_code', {
    p_purpose: purpose,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ generated: data }, { status: 201 });
}
