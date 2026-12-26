/**
 * File: src/app/api/v1/admin/players/route.ts
 * Kya Kam Hai (Job): Backend API route (GET/PATCH/POST/DELETE) handling /api/v1/admin/players requests.
 * Controls Features: Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control, Player freeze, account pause & withdrawal pause toggles.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: GET, PATCH, POST, DELETE.
 * Tables: profiles, admin_activity_logs, notifications, user_roles | RPCs: admin_adjust_wallet.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';
import { isUuid } from '@/lib/utilities/upload-security';
import { assertTreasuryCanIssue } from '@/features/wallet/treasury';
import { revalidatePublicTag, userControlsTag, userSessionTag } from '@/lib/cache/tags';
import { inspectAdminPlayerProfile } from '@/features/admin/player-inspect';
import {
  getUserAdminControl,
  upsertUserAdminControl,
} from '@/features/admin/user-controls';
import type { AccountStatus, AdminRole } from '@/types/database';

async function hasSuperAdminRole(
  db: NonNullable<ReturnType<typeof createServiceRoleSupabaseClient>>,
  userId: string
): Promise<boolean> {
  const { data } = await db
    .from('user_roles')
    .select('role')
    .eq('user_id', userId)
    .eq('role', 'super_admin')
    .maybeSingle();
  return Boolean(data?.role === 'super_admin');
}

export async function GET(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_players_moderate');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const serviceDb = createServiceRoleSupabaseClient();
  const db = serviceDb ?? ctx.client;
  if (!db) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const result = await inspectAdminPlayerProfile({
    db,
    serviceDb,
    userId: request.nextUrl.searchParams.get('userId') ?? '',
    code: request.nextUrl.searchParams.get('code') ?? '',
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result.data);
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_players_moderate');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const db = createServiceRoleSupabaseClient() ?? ctx.client;
  if (!db) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = (await request.json().catch(() => null)) as {
    userId?: string;
    action?:
      | 'status'
      | 'toggle_pause'
      | 'toggle_withdraw_pause'
      | 'toggle_freeze'
      | 'restore_all'
      | 'add_review'
      | 'send_notification'
      | 'adjust_tokens';
    accountStatus?: AccountStatus;
    isPaused?: boolean;
    withdrawPaused?: boolean;
    isFrozen?: boolean;
    freezeReason?: string;
    reviewNote?: string;
    riskRating?: number;
    notificationTitle?: string;
    notificationMessage?: string;
    reason?: string;
    tokenCurrency?: 'A' | 'AR';
    direction?: 'credit' | 'debit';
    amount?: number;
  } | null;

  if (!body?.userId || !isUuid(body.userId)) {
    return NextResponse.json({ error: 'Valid userId UUID is required' }, { status: 400 });
  }

  const action = body.action ?? 'status';
  const actorLabel = ctx.adminId ?? 'ffadmin';
  const safeReason = body.reason ? body.reason.trim().slice(0, 500) : null;
  const safeFreezeReason = body.freezeReason ? body.freezeReason.trim().slice(0, 500) : '';

  const isModerationAction =
    action === 'status' ||
    action === 'toggle_pause' ||
    action === 'toggle_withdraw_pause' ||
    action === 'toggle_freeze' ||
    action === 'restore_all';

  if (isModerationAction && (await hasSuperAdminRole(db, body.userId))) {
    const callerIsSuperAdmin =
      ctx.ffadminRole === 'super_admin' ||
      (ctx.adminId ? await hasSuperAdminRole(db, ctx.adminId) : false);
    if (!callerIsSuperAdmin) {
      return NextResponse.json(
        { error: 'Only a Super Admin can moderate a Super Admin account.' },
        { status: 403 }
      );
    }
  }

  if (action === 'status') {
    if (!body.accountStatus || !['active', 'suspended', 'banned'].includes(body.accountStatus)) {
      return NextResponse.json({ error: 'Invalid status update' }, { status: 400 });
    }
    const { data, error } = await db
      .from('profiles')
      .update({ account_status: body.accountStatus })
      .eq('id', body.userId)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    revalidatePublicTag(userSessionTag(body.userId));
    await db.from('admin_activity_logs').insert({
      admin_id: ctx.adminId,
      action: `player_status_${body.accountStatus}`,
      target_type: 'profile',
      target_id: body.userId,
      reason: safeReason,
    });

    return NextResponse.json({ profile: data });
  }

  if (action === 'toggle_pause') {
    const control = await upsertUserAdminControl(
      body.userId,
      { is_paused: Boolean(body.isPaused), updated_by: actorLabel },
      db
    );
    await db.from('admin_activity_logs').insert({
      admin_id: ctx.adminId,
      action: body.isPaused ? 'player_account_paused' : 'player_account_resumed',
      target_type: 'profile',
      target_id: body.userId,
      reason: safeReason,
    });
    return NextResponse.json({ control });
  }

  if (action === 'toggle_withdraw_pause') {
    const control = await upsertUserAdminControl(
      body.userId,
      { withdraw_paused: Boolean(body.withdrawPaused), updated_by: actorLabel },
      db
    );
    await db.from('admin_activity_logs').insert({
      admin_id: ctx.adminId,
      action: body.withdrawPaused ? 'player_withdraw_paused' : 'player_withdraw_resumed',
      target_type: 'profile',
      target_id: body.userId,
      reason: safeReason,
    });
    return NextResponse.json({ control });
  }

  if (action === 'toggle_freeze') {
    const freeze = Boolean(body.isFrozen);
    const control = await upsertUserAdminControl(
      body.userId,
      {
        is_frozen: freeze,
        freeze_reason: freeze ? safeFreezeReason || 'Frozen by Admin for security review' : null,
        updated_by: actorLabel,
      },
      db
    );
    await db.from('admin_activity_logs').insert({
      admin_id: ctx.adminId,
      action: freeze ? 'player_account_frozen' : 'player_account_unfrozen',
      target_type: 'profile',
      target_id: body.userId,
      reason: safeFreezeReason || safeReason,
    });
    return NextResponse.json({ control });
  }

  if (action === 'restore_all') {
    await db.from('profiles').update({ account_status: 'active' }).eq('id', body.userId);
    const control = await upsertUserAdminControl(
      body.userId,
      {
        is_paused: false,
        withdraw_paused: false,
        is_frozen: false,
        freeze_reason: null,
        updated_by: actorLabel,
      },
      db
    );
    await db.from('admin_activity_logs').insert({
      admin_id: ctx.adminId,
      action: 'player_restored_all_restrictions',
      target_type: 'profile',
      target_id: body.userId,
      reason: safeReason ?? 'Cleared pause, freeze, and suspension flags',
    });
    return NextResponse.json({ control });
  }

  if (action === 'add_review') {
    const note = body.reviewNote?.trim() ?? '';
    if (note.length < 3 || note.length > 500) {
      return NextResponse.json({ error: 'Review note must be 3 to 500 characters.' }, { status: 400 });
    }
    const existing = await getUserAdminControl(body.userId, db);
    const rating =
      typeof body.riskRating === 'number' && body.riskRating >= 1 && body.riskRating <= 5
        ? Math.round(body.riskRating)
        : undefined;

    const nextNotes = [
      {
        id: crypto.randomUUID(),
        note,
        rating,
        author: ctx.adminId ? 'admin' : 'ffadmin',
        created_at: new Date().toISOString(),
      },
      ...existing.admin_notes,
    ].slice(0, 30);

    const control = await upsertUserAdminControl(
      body.userId,
      { admin_notes: nextNotes, updated_by: actorLabel },
      db
    );

    await db.from('admin_activity_logs').insert({
      admin_id: ctx.adminId,
      action: 'player_admin_review_added',
      target_type: 'profile',
      target_id: body.userId,
      reason: note,
    });
    return NextResponse.json({ control });
  }

  if (action === 'send_notification') {
    const title = body.notificationTitle?.trim() ?? '';
    const message = body.notificationMessage?.trim() ?? '';
    if (title.length < 2 || title.length > 140 || message.length < 4 || message.length > 1000) {
      return NextResponse.json(
        { error: 'Notification title (2–140 chars) and message (4–1000 chars) are required.' },
        { status: 400 }
      );
    }

    const dedupeKey = `admin_user_${body.userId}_${Date.now()}`;
    const { error: notifErr } = await db.from('notifications').insert({
      user_id: body.userId,
      type: 'announcement',
      title_en: title,
      title_hi: title,
      message_en: message,
      message_hi: message,
      dedupe_key: dedupeKey,
    });

    if (notifErr) {
      return NextResponse.json({ error: notifErr.message }, { status: 400 });
    }

    const push = await sendWebPushToUsers([body.userId], {
      title,
      body: message,
      url: '/en/dashboard/notifications',
      tag: dedupeKey,
    });

    revalidatePublicTag(userSessionTag(body.userId));

    await db.from('admin_activity_logs').insert({
      admin_id: ctx.adminId,
      action: 'player_direct_notification_sent',
      target_type: 'profile',
      target_id: body.userId,
      reason: title,
    });

    return NextResponse.json({ sent: true, push });
  }

  if (action === 'adjust_tokens') {
    const payoutCtx = await getAuthorizedAdminContext('manage_wallet_payouts', {
      inlineTotpCode: request.headers.get('x-admin-totp'),
    });
    if (!payoutCtx.authorized || !payoutCtx.client) {
      return NextResponse.json(
        {
          error: payoutCtx.mfaRequired
            ? 'Google Authenticator / Vault TOTP (AAL2) required to edit player token balances.'
            : 'Forbidden',
        },
        { status: 403 }
      );
    }

    const tokenCurrency = body.tokenCurrency === 'AR' ? 'AR' : 'A';
    const direction = body.direction === 'debit' ? 'debit' : 'credit';
    const amount = Math.round(Number(body.amount ?? 0));
    const adjustReason = (body.reason ?? '').trim();

    if (!Number.isFinite(amount) || amount < 1 || amount > 10_000) {
      return NextResponse.json(
        { error: 'Token adjustment amount must be between 1 and 10,000.' },
        { status: 400 }
      );
    }
    if (adjustReason.length < 5) {
      return NextResponse.json(
        { error: 'Audit reason (5+ characters) is required when editing tokens.' },
        { status: 400 }
      );
    }

    if (direction === 'credit') {
      const capCheck = await assertTreasuryCanIssue(payoutCtx.client, tokenCurrency, amount);
      if (!capCheck.allowed) {
        return NextResponse.json(
          { error: capCheck.message, code: capCheck.code, treasury: capCheck.status },
          { status: 400 }
        );
      }
    }

    const { data: walletRow, error: adjErr } = await payoutCtx.client.rpc('admin_adjust_wallet', {
      p_user_id: body.userId,
      p_direction: direction,
      p_amount: amount,
      p_reason: adjustReason,
      p_token_currency: tokenCurrency,
      p_idempotency_key: `player_panel_${body.userId}_${Date.now()}`,
    });

    if (adjErr) {
      return NextResponse.json({ error: adjErr.message }, { status: 400 });
    }

    await sendWebPushToUsers([body.userId], {
      title: `Wallet Updated: ${direction === 'credit' ? '+' : '-'}${amount} ${tokenCurrency} Tokens`,
      body: adjustReason,
      url: '/en/dashboard/wallet',
      tag: `adj-${body.userId}`,
    });

    return NextResponse.json({ wallet: walletRow });
  }

  return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_roles');
  if (!ctx.authorized) return NextResponse.json({ error: 'Only Super Admin can assign roles' }, { status: 403 });
  const db = createServiceRoleSupabaseClient() ?? ctx.client;
  if (!db) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = (await request.json().catch(() => null)) as { userId?: string; role?: AdminRole } | null;
  if (
    !body?.userId ||
    !isUuid(body.userId) ||
    !body?.role ||
    !['super_admin', 'tournament_manager', 'moderator'].includes(body.role)
  ) {
    return NextResponse.json({ error: 'Invalid role request' }, { status: 400 });
  }

  const { error } = await db
    .from('user_roles')
    .upsert({ user_id: body.userId, role: body.role, granted_by: ctx.adminId }, { onConflict: 'user_id,role' });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  revalidatePublicTag(userSessionTag(body.userId));
  revalidatePublicTag(userControlsTag(body.userId));
  await db.from('admin_activity_logs').insert({
    admin_id: ctx.adminId,
    action: 'grant_role',
    target_type: 'user_role',
    target_id: `${body.userId}:${body.role}`,
  });

  return NextResponse.json({ granted: true });
}

export async function DELETE(request: NextRequest) {
  const action = request.nextUrl.searchParams.get('action');

  if (action === 'delete_account') {
    const ctx = await getAuthorizedAdminContext('manage_roles');
    if (!ctx.authorized) {
      return NextResponse.json({ error: 'Only Super Admin can delete user accounts' }, { status: 403 });
    }
    const userId = request.nextUrl.searchParams.get('userId') ?? '';
    const confirmText = request.nextUrl.searchParams.get('confirm') ?? '';
    if (!isUuid(userId) || confirmText !== 'DELETE') {
      return NextResponse.json(
        { error: 'Valid userId and confirm=DELETE confirmation required' },
        { status: 400 }
      );
    }

    const serviceDb = createServiceRoleSupabaseClient();
    const db = serviceDb ?? ctx.client;
    if (!db) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

    if (ctx.adminId && userId === ctx.adminId) {
      return NextResponse.json(
        { error: 'You cannot delete your own active admin account.' },
        { status: 403 }
      );
    }
    if (await hasSuperAdminRole(db, userId)) {
      return NextResponse.json(
        { error: 'Revoke Super Admin role before deleting this account.' },
        { status: 403 }
      );
    }

    await db.from('admin_activity_logs').insert({
      admin_id: ctx.adminId,
      action: 'super_admin_delete_user_account',
      target_type: 'profile',
      target_id: userId,
      reason: 'Deleted via Admin User Profile Console',
    });

    if (serviceDb) {
      const { error: authDelErr } = await serviceDb.auth.admin.deleteUser(userId);
      if (authDelErr) {
        return NextResponse.json({ error: authDelErr.message }, { status: 400 });
      }
      return NextResponse.json({ deleted: true, userId });
    }

    const { error: profileDelErr } = await db.from('profiles').delete().eq('id', userId);
    if (profileDelErr) {
      return NextResponse.json({ error: profileDelErr.message }, { status: 400 });
    }
    return NextResponse.json({ deleted: true, userId });
  }

  const ctx = await getAuthorizedAdminContext('manage_roles');
  if (!ctx.authorized) return NextResponse.json({ error: 'Only Super Admin can revoke roles' }, { status: 403 });
  const db = createServiceRoleSupabaseClient() ?? ctx.client;
  if (!db) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const userId = request.nextUrl.searchParams.get('userId');
  const role = request.nextUrl.searchParams.get('role');
  if (
    !userId ||
    !isUuid(userId) ||
    !role ||
    !['super_admin', 'tournament_manager', 'moderator'].includes(role)
  ) {
    return NextResponse.json({ error: 'Valid userId UUID and role required' }, { status: 400 });
  }
  if (ctx.adminId && userId === ctx.adminId && role === 'super_admin') {
    return NextResponse.json(
      { error: 'You cannot revoke your own Super Admin role.' },
      { status: 403 }
    );
  }

  const { error } = await db.from('user_roles').delete().eq('user_id', userId).eq('role', role);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  revalidatePublicTag(userSessionTag(userId));
  revalidatePublicTag(userControlsTag(userId));
  await db.from('admin_activity_logs').insert({
    admin_id: ctx.adminId,
    action: 'revoke_role',
    target_type: 'user_role',
    target_id: `${userId}:${role}`,
  });

  return NextResponse.json({ revoked: true });
}
