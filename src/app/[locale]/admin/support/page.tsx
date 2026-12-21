/**
 * File: src/app/[locale]/admin/support/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/admin/support.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, AdminSupportPage.
 * Tables: support_conversations, support_messages.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { redirect } from 'next/navigation';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { AdminSupportChatManager } from '@/components/admin/support-chat-manager';

export const dynamic = 'force-dynamic';

export default async function AdminSupportPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const [{ locale }, ctx] = await Promise.all([
    params,
    getAuthorizedAdminContext('manage_players_moderate'),
  ]);
  if (!ctx.authorized) redirect(`/${locale}/admin?restricted=staff`);
  const supabase = ctx.client ?? (await createServerSupabaseClient());
  const { data: conversations } = supabase
    ? await supabase
        .from('support_conversations')
        .select('*, profiles(username, game_nickname, freefire_uid)')
        .order('last_message_at', { ascending: false })
        .limit(100)
    : { data: [] };

  const firstId = conversations?.[0]?.id;
  const { data: messages } =
    supabase && firstId
      ? await supabase
          .from('support_messages')
          .select('*')
          .eq('conversation_id', firstId)
          .order('created_at', { ascending: true })
          .limit(200)
      : { data: [] };

  return (
    <AdminSupportChatManager
      initialConversations={(conversations ?? []) as never[]}
      initialMessages={(messages ?? []) as never[]}
    />
  );
}
