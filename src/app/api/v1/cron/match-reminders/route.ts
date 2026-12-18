import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { dispatchMatchReminders } from '@/lib/notifications/match-reminders';
import { runTenDayCacheCleanup } from '@/lib/cache/retention';

function safeBearerEquals(authHeader: string | null, expectedSecret: string): boolean {
  if (!authHeader) return false;
  const expected = `Bearer ${expectedSecret}`;
  const hashA = crypto.createHash('sha256').update(authHeader).digest();
  const hashB = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

async function handleMatchReminderCron(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get('authorization');

  if (cronSecret && safeBearerEquals(authHeader, cronSecret)) {
    const [res] = await Promise.all([dispatchMatchReminders(), runTenDayCacheCleanup()]);
    return NextResponse.json(res);
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const res = await dispatchMatchReminders(auth.user.id);
  return NextResponse.json(res);
}

export async function GET(request: NextRequest) {
  return handleMatchReminderCron(request);
}

export async function POST(request: NextRequest) {
  return handleMatchReminderCron(request);
}
