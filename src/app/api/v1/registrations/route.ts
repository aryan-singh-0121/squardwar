/**
 * File: src/app/api/v1/registrations/route.ts
 * Kya Kam Hai (Job): Backend API route (POST/PATCH) handling /api/v1/registrations requests.
 * Controls Features: Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: POST, PATCH.
 * Tables: tournaments, registrations, notifications, admin_activity_logs | RPCs: register_team_for_tournament, cancel_own_registration, issue_tickets_for_registration.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { submitRegistrationSchema } from '@/lib/validation/schemas';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { CACHE_TAGS, revalidatePublicTag } from '@/lib/cache/tags';
import { evaluateTournamentJoinEligibility } from '@/lib/utilities/cn';
import { isUuid } from '@/lib/utilities/upload-security';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey, resolveEdgeClientIp } from '@/lib/security/cloudflare';
import { getUserAdminControl } from '@/features/admin/user-controls';
import { TOKEN_ENTRY_REQUIRED_CODE } from '@/lib/utilities/payment-policy';

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const ip = resolveEdgeClientIp(request.headers);
  const rlKey = await hashRateLimitKey('reg_team', `${auth.user.id}:${ip}`);
  const rl = await checkSharedRateLimit(rlKey, 20, 60_000, { failClosed: true });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many registration requests. Please wait a minute.', retryAfterSeconds: rl.retryAfterSeconds },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const userCtrl = await getUserAdminControl(auth.user.id);
  if (userCtrl.is_paused || userCtrl.is_frozen) {
    return NextResponse.json(
      { error: userCtrl.freeze_reason || 'Account action paused by administrator.', code: 'USER_ACCOUNT_CONTROL_BLOCKED' },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = submitRegistrationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, { status: 400 });
  }

  const { data: tourney } = await supabase
    .from('tournaments')
    .select('id, status, start_at, registration_end, entry_fee')
    .eq('id', parsed.data.tournamentId)
    .maybeSingle();

  const joinCheck = evaluateTournamentJoinEligibility(tourney);
  if (!joinCheck.allowed) {
    return NextResponse.json({ error: joinCheck.reason, code: joinCheck.code }, { status: 400 });
  }

  if (Number(tourney?.entry_fee ?? 0) > 0) {
    return NextResponse.json(
      {
        error: 'Paid tournaments must be joined using A / AR Tokens via seat entry.',
        code: TOKEN_ENTRY_REQUIRED_CODE,
      },
      { status: 400 }
    );
  }

  // Atomic RPC with row lock, size validation, duplicate check, and slot reservation
  const { data, error } = await supabase.rpc('register_team_for_tournament', {
    p_tournament_id: parsed.data.tournamentId,
    p_team_id: parsed.data.teamId,
    p_payment_reference: parsed.data.paymentReference ?? null,
    p_payment_proof_path: parsed.data.paymentProofPath ?? null,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  revalidatePublicTag(CACHE_TAGS.tournaments);
  return NextResponse.json({ registration: data }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = (await request.json().catch(() => null)) as {
    registrationId?: string;
    status?: 'approved' | 'rejected' | 'cancelled' | 'pending';
    botCheckStatus?: 'pending' | 'verified_real' | 'flagged_bot';
    rejectionReason?: string;
  } | null;

  if (!body?.registrationId || !isUuid(body.registrationId) || (!body?.status && !body?.botCheckStatus)) {
    return NextResponse.json({ error: 'Valid registrationId UUID and status or botCheckStatus are required' }, { status: 400 });
  }

  if (body.status === 'cancelled') {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { data, error } = await supabase.rpc('cancel_own_registration', {
      p_registration_id: body.registrationId,
    });

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    revalidatePublicTag(CACHE_TAGS.tournaments);
    return NextResponse.json({ registration: data });
  }

  const adminCtx = await getAuthorizedAdminContext('manage_registrations');
  if (!adminCtx.authorized || !adminCtx.client) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const updatePayload: Record<string, unknown> = {};
  if (body.botCheckStatus) {
    updatePayload.bot_check_status = body.botCheckStatus;
  }
  if (body.status === 'approved') {
    updatePayload.status = 'approved';
    updatePayload.approved_at = new Date().toISOString();
    updatePayload.approved_by = adminCtx.adminId ?? null;
    updatePayload.rejection_reason = null;
    if (!body.botCheckStatus) {
      updatePayload.bot_check_status = 'verified_real';
    }
  } else if (body.status === 'rejected') {
    updatePayload.status = 'rejected';
    updatePayload.rejection_reason = body.rejectionReason ?? 'Rejected by administrator';
    if (!body.botCheckStatus && body.rejectionReason?.toLowerCase().includes('bot')) {
      updatePayload.bot_check_status = 'flagged_bot';
    }
  }

  const { data: reg, error } = await adminCtx.client
    .from('registrations')
    .update(updatePayload)
    .eq('id', body.registrationId)
    .select('*, teams(team_name, captain_id), tournaments(title_en, title_hi)')
    .single();

  if (error || !reg) return NextResponse.json({ error: error?.message ?? 'Update failed' }, { status: 400 });

  if (body.status === 'approved') {
    await adminCtx.client.rpc('issue_tickets_for_registration', {
      p_registration_id: reg.id,
    });
  }

  const team = Array.isArray(reg.teams) ? reg.teams[0] : reg.teams;
  const tournament = Array.isArray(reg.tournaments) ? reg.tournaments[0] : reg.tournaments;

  if (team?.captain_id && (body.status === 'approved' || body.status === 'rejected')) {
    const isApproved = body.status === 'approved';
    await adminCtx.client.from('notifications').upsert(
      {
        user_id: team.captain_id,
        type: isApproved ? 'registration_approved' : 'registration_rejected',
        title_en: isApproved ? 'Registration Approved!' : 'Registration Rejected',
        title_hi: isApproved ? 'पंजीकरण स्वीकृत!' : 'पंजीकरण अस्वीकृत',
        message_en: isApproved
          ? `Team "${team.team_name}" is approved for ${tournament?.title_en ?? 'the tournament'}.`
          : `Team "${team.team_name}" was rejected: ${String(updatePayload.rejection_reason ?? '')}`,
        message_hi: isApproved
          ? `टीम "${team.team_name}" को ${tournament?.title_hi ?? 'टूर्नामेंट'} के लिए स्वीकृत किया गया है।`
          : `टीम "${team.team_name}" अस्वीकृत की गई: ${String(updatePayload.rejection_reason ?? '')}`,
        reference_id: reg.id,
        dedupe_key: `reg_status_${reg.id}_${body.status}`,
      },
      { onConflict: 'dedupe_key', ignoreDuplicates: true }
    );

    await sendWebPushToUsers([team.captain_id], {
      title: isApproved ? 'Registration Approved!' : 'Registration Rejected',
      body: isApproved
        ? `Team "${team.team_name}" is approved for ${tournament?.title_en ?? 'the tournament'}.`
        : `Team "${team.team_name}" was rejected: ${String(updatePayload.rejection_reason ?? '')}`,
      url: '/en/dashboard/registrations',
      tag: `reg-${reg.id}`,
    });
  }

  await adminCtx.client.from('admin_activity_logs').insert({
    admin_id: adminCtx.adminId ?? null,
    action: body.status ? `registration_${body.status}` : `bot_check_${body.botCheckStatus}`,
    target_type: 'registration',
    target_id: reg.id,
    reason: body.rejectionReason ?? null,
  });

  revalidatePublicTag(CACHE_TAGS.tournaments);
  return NextResponse.json({ registration: reg });
}
