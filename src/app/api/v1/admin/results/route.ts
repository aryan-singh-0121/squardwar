/**
 * File: src/app/api/v1/admin/results/route.ts
 * Purpose: Next.js App Router API handler serving POST/PUT requests at /api/v1/admin/results.
 * Exports: POST, PUT.
 * DB tables: scoring_rules | RPCs: submit_or_correct_match_result.
 * Security: getAuthorizedAdminContext, safeParse | Caching: revalidatePublicTag.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/admin/resu...
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { matchResultSchema, scoringRuleSchema } from '@/lib/validation/schemas';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { CACHE_TAGS, revalidatePublicTag } from '@/lib/cache/tags';

export async function POST(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_results');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = await request.json().catch(() => null);
  const parsed = matchResultSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid result' }, { status: 400 });
  }

  const { data, error } = await ctx.client.rpc('submit_or_correct_match_result', {
    p_match_id: parsed.data.match_id,
    p_team_id: parsed.data.team_id,
    p_placement: parsed.data.placement,
    p_kills: parsed.data.kills,
    p_reason: parsed.data.reason,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  revalidatePublicTag(CACHE_TAGS.tournaments);
  return NextResponse.json({ result: data });
}

export async function PUT(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_results');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = await request.json().catch(() => null);
  const parsed = scoringRuleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid scoring rule' }, { status: 400 });
  }

  const { data, error } = await ctx.client
    .from('scoring_rules')
    .upsert(parsed.data, { onConflict: 'tournament_id' })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  revalidatePublicTag(CACHE_TAGS.tournaments);
  return NextResponse.json({ scoringRule: data });
}
