/**
 * File: src/app/api/v1/auth/free-code/route.ts
 * Purpose: Next.js App Router API handler serving POST requests at /api/v1/auth/free-code.
 * Exports: POST.
 * Key internal imports: @/lib/supabase/server.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/auth/free-...
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function POST() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  return NextResponse.json(
    {
      error: 'Standalone security codes are disabled. Email OTP is only used for security changes such as Forgot Password.',
      code: 'OTP_PURPOSE_RESTRICTED',
    },
    { status: 403 }
  );
}
