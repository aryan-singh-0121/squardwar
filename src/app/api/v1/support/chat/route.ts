/**
 * File: src/app/api/v1/support/chat/route.ts
 * Kya Kam Hai (Job): Backend API route (GET/POST/PATCH) handling /api/v1/support/chat requests.
 * Controls Features: Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: GET, POST, PATCH.
 * Tables: support_conversations, support_messages, notifications.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { supportMessageSchema } from '@/lib/validation/schemas';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import { isUuid } from '@/lib/utilities/upload-security';

export async function GET(request: NextRequest) {
  const scope = request.nextUrl.searchParams.get('scope');
  const conversationId = request.nextUrl.searchParams.get('conversationId');
  if (conversationId && !isUuid(conversationId)) {
    return NextResponse.json({ error: 'Invalid conversationId' }, { status: 400 });
  }

  if (scope === 'admin') {
    const ctx = await getAuthorizedAdminContext('manage_players_moderate');
    if (!ctx.authorized || !ctx.client) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { data: conversations } = await ctx.client
      .from('support_conversations')
      .select('*, profiles(username, game_nickname, freefire_uid)')
      .order('last_message_at', { ascending: false })
      .limit(100);

    const activeId = conversationId || conversations?.[0]?.id;
    const { data: messages } = activeId
      ? await ctx.client
          .from('support_messages')
          .select('*')
          .eq('conversation_id', activeId)
          .order('created_at', { ascending: true })
          .limit(200)
      : { data: [] };

    return NextResponse.json({
      conversations: conversations ?? [],
      messages: messages ?? [],
    });
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: conversations } = await supabase
    .from('support_conversations')
    .select('*')
    .eq('user_id', auth.user.id)
    .order('last_message_at', { ascending: false })
    .limit(50);

  const activeId = conversationId || conversations?.[0]?.id;
  const { data: messages } = activeId
    ? await supabase
        .from('support_messages')
        .select('*')
        .eq('conversation_id', activeId)
        .order('created_at', { ascending: true })
        .limit(200)
    : { data: [] };

  return NextResponse.json({
    conversations: conversations ?? [],
    messages: messages ?? [],
  });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const asAdmin = Boolean(body?.asAdmin);

  if (asAdmin) {
    const ctx = await getAuthorizedAdminContext('manage_players_moderate');
    if (!ctx.authorized || !ctx.client) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const parsed = supportMessageSchema.safeParse(body);
    if (!parsed.success || !parsed.data.conversationId) {
      return NextResponse.json(
        { error: parsed.success ? 'conversationId is required for admin reply' : parsed.error.issues[0]?.message },
        { status: 400 }
      );
    }

    const { data: conv } = await ctx.client
      .from('support_conversations')
      .select('id, user_id, subject')
      .eq('id', parsed.data.conversationId)
      .single();

    if (!conv) return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });

    const { data: msg, error: msgErr } = await ctx.client
      .from('support_messages')
      .insert({
        conversation_id: conv.id,
        sender_id: ctx.adminId ?? null,
        sender_role: 'admin',
        body: parsed.data.body,
      })
      .select()
      .single();

    if (msgErr) return NextResponse.json({ error: msgErr.message }, { status: 400 });

    await ctx.client
      .from('support_conversations')
      .update({
        status: parsed.data.status || 'replied',
        last_message_at: new Date().toISOString(),
      })
      .eq('id', conv.id);

    await ctx.client.from('notifications').insert({
      user_id: conv.user_id,
      type: 'announcement',
      title_en: `Support Reply: ${conv.subject}`,
      title_hi: `सपोर्ट उत्तर: ${conv.subject}`,
      message_en: parsed.data.body.slice(0, 140),
      message_hi: parsed.data.body.slice(0, 140),
      reference_id: conv.id,
    });

    await sendWebPushToUsers([conv.user_id], {
      title: `Squad War Support Reply`,
      body: parsed.data.body.slice(0, 120),
      url: '/en/dashboard/support',
      tag: `support-${conv.id}`,
    });

    return NextResponse.json({ message: msg }, { status: 201 });
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const parsed = supportMessageSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid support message' },
      { status: 400 }
    );
  }

  const rlKey = await hashRateLimitKey('support_chat_msg', auth.user.id);
  const rl = await checkSharedRateLimit(rlKey, 12, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many messages. Retry in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  let convId = parsed.data.conversationId;
  if (!convId) {
    const { data: newConv, error: convErr } = await supabase
      .from('support_conversations')
      .insert({
        user_id: auth.user.id,
        subject: parsed.data.subject,
        category: parsed.data.category,
        status: 'open',
      })
      .select()
      .single();
    if (convErr || !newConv) {
      return NextResponse.json({ error: convErr?.message ?? 'Could not create ticket' }, { status: 400 });
    }
    convId = newConv.id;
  } else {
    if (!isUuid(convId)) {
      return NextResponse.json({ error: 'Invalid conversationId' }, { status: 400 });
    }
    const { data: ownedConv } = await supabase
      .from('support_conversations')
      .update({ status: 'open', last_message_at: new Date().toISOString() })
      .eq('id', convId)
      .eq('user_id', auth.user.id)
      .select('id')
      .maybeSingle();
    if (!ownedConv) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }
  }

  const { data: msg, error: msgErr } = await supabase
    .from('support_messages')
    .insert({
      conversation_id: convId,
      sender_id: auth.user.id,
      sender_role: 'player',
      body: parsed.data.body,
    })
    .select()
    .single();

  if (msgErr) return NextResponse.json({ error: msgErr.message }, { status: 400 });
  return NextResponse.json({ conversationId: convId, message: msg }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_players_moderate');
  if (!ctx.authorized || !ctx.client) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as {
    conversationId?: string;
    status?: 'open' | 'replied' | 'resolved';
  } | null;

  if (
    !body?.conversationId ||
    !isUuid(body.conversationId) ||
    !body?.status ||
    !['open', 'replied', 'resolved'].includes(body.status)
  ) {
    return NextResponse.json({ error: 'Valid conversationId and status required' }, { status: 400 });
  }

  const { data, error } = await ctx.client
    .from('support_conversations')
    .update({ status: body.status })
    .eq('id', body.conversationId)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ conversation: data });
}
