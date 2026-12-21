/**
 * File: src/app/api/v1/disputes/route.ts
 * Kya Kam Hai (Job): Backend API route (POST/PATCH) handling /api/v1/disputes requests.
 * Controls Features: Automated match reminders & Web Push delivery, Distributed rate limiting & Cloudflare D1 tracking, Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: POST, PATCH.
 * Tables: result_disputes, notifications, admin_activity_logs.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getFastAuthUser } from '@/lib/supabase/auth-fast';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { disputeCreateSchema, disputeReviewSchema } from '@/lib/validation/schemas';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import { isUuid } from '@/lib/utilities/upload-security';

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const user = await getFastAuthUser(supabase);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rlKey = await hashRateLimitKey('dispute_create', user.id);
  const rl = await checkSharedRateLimit(rlKey, 8, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many dispute submissions. Please wait a minute.' }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const parsed = disputeCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid dispute' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('result_disputes')
    .insert({
      ...parsed.data,
      submitted_by: user.id,
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ dispute: data }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_disputes');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = await request.json().catch(() => null);
  const parsed = disputeReviewSchema.safeParse(body);
  if (!parsed.success || !isUuid(parsed.data.dispute_id)) {
    return NextResponse.json(
      { error: parsed.success ? 'Invalid dispute ID' : parsed.error.issues[0]?.message ?? 'Invalid update' },
      { status: 400 }
    );
  }

  const isDone = ['accepted', 'rejected', 'resolved'].includes(parsed.data.status);
  const { data: dispute, error } = await ctx.client
    .from('result_disputes')
    .update({
      status: parsed.data.status,
      resolution: parsed.data.resolution,
      assigned_admin: ctx.adminId,
      resolved_at: isDone ? new Date().toISOString() : null,
    })
    .eq('id', parsed.data.dispute_id)
    .select()
    .single();

  if (error || !dispute) return NextResponse.json({ error: error?.message ?? 'Update failed' }, { status: 400 });

  await ctx.client.from('notifications').upsert(
    {
      user_id: dispute.submitted_by,
      type: 'dispute_updated',
      title_en: 'Result Dispute Updated',
      title_hi: 'परिणाम विवाद अपडेट हुआ',
      message_en: `Your dispute status is now ${dispute.status}: ${dispute.resolution ?? ''}`,
      message_hi: `आपके विवाद की स्थिति अब ${dispute.status} है: ${dispute.resolution ?? ''}`,
      reference_id: dispute.id,
      dedupe_key: `dispute_${dispute.id}_${dispute.status}`,
    },
    { onConflict: 'dedupe_key', ignoreDuplicates: true }
  );

  await sendWebPushToUsers([dispute.submitted_by], {
    title: 'Result Dispute Updated',
    body: `Your dispute status is now ${dispute.status}: ${dispute.resolution ?? ''}`,
    url: '/en/dashboard/support',
    tag: `dispute-${dispute.id}`,
  });

  await ctx.client.from('admin_activity_logs').insert({
    admin_id: ctx.adminId,
    action: `dispute_${dispute.status}`,
    target_type: 'result_dispute',
    target_id: dispute.id,
    reason: parsed.data.resolution,
  });

  return NextResponse.json({ dispute });
}
