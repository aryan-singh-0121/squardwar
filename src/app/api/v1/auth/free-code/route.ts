/**
 * File: src/app/api/v1/auth/free-code/route.ts
 * Kya Kam Hai (Job): Backend API route (POST) handling /api/v1/auth/free-code requests.
 * Controls Features: @/lib/supabase/server.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: POST.
 * Dependencies: next/server, @/lib/supabase/server.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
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
