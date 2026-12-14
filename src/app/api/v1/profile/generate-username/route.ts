import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { allocateUniqueUsername } from '@/lib/utilities/username';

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
  let sourceName = body?.fullName?.trim() ?? '';

  if (sourceName.length < 2) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name, username')
      .eq('id', auth.user.id)
      .maybeSingle();
    sourceName = profile?.full_name?.trim() || profile?.username || 'player';
  }

  const readDb = createServiceRoleSupabaseClient() ?? supabase;
  const username = await allocateUniqueUsername(readDb, sourceName, auth.user.id);

  return NextResponse.json({ username });
}
