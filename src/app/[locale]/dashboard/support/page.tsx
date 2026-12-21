/**
 * File: src/app/[locale]/dashboard/support/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/dashboard/support.
 * Controls Features: @/lib/supabase/server, @/features/auth/session, @/components/dashboard/dispute-center.
 * Additional Controls: @/components/dashboard/support-chat-client, @/components/ui/tabs, @/types/database.
 * Exports: dynamic, DashboardSupportPage.
 * Tables: team_members, match_teams, result_disputes, support_conversations, support_messages.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getAuthSessionContext } from '@/features/auth/session';
import { DisputeCenter } from '@/components/dashboard/dispute-center';
import { SupportChatClient } from '@/components/dashboard/support-chat-client';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { ResultDispute } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function DashboardSupportPage() {
  const session = await getAuthSessionContext();
  const supabase = await createServerSupabaseClient();
  if (!session.user || !supabase) return null;

  const { data: memberRows } = await supabase
    .from('team_members')
    .select('team_id')
    .eq('user_id', session.user.id);

  const teamIds = (memberRows ?? []).map((r) => r.team_id);

  const [{ data: matchTeams }, { data: disputes }, { data: conversations }] = await Promise.all([
    teamIds.length > 0
      ? supabase
          .from('match_teams')
          .select('match_id, team_id, teams(team_name), matches(match_number, tournaments(title_en))')
          .in('team_id', teamIds)
      : Promise.resolve({ data: [] }),
    supabase
      .from('result_disputes')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase
      .from('support_conversations')
      .select('*')
      .eq('user_id', session.user.id)
      .order('last_message_at', { ascending: false })
      .limit(30),
  ]);

  const firstConvId = conversations?.[0]?.id;
  const { data: initialMessages } = firstConvId
    ? await supabase
        .from('support_messages')
        .select('*')
        .eq('conversation_id', firstConvId)
        .order('created_at', { ascending: true })
        .limit(100)
    : { data: [] };

  const matchOptions = (matchTeams ?? []).map((mt) => {
    const m = Array.isArray(mt.matches) ? mt.matches[0] : mt.matches;
    const tr = Array.isArray(m?.tournaments) ? m?.tournaments[0] : m?.tournaments;
    const tm = Array.isArray(mt.teams) ? mt.teams[0] : mt.teams;
    return {
      matchId: mt.match_id,
      teamId: mt.team_id,
      label: `${tr?.title_en ?? 'Tournament'} — Match #${m?.match_number ?? '?'} (${tm?.team_name ?? 'Team'})`,
    };
  });

  return (
    <Tabs defaultValue="chat" className="space-y-4">
      <TabsList>
        <TabsTrigger value="chat">Live Admin Support Chat</TabsTrigger>
        <TabsTrigger value="disputes">Match Score Disputes</TabsTrigger>
      </TabsList>
      <TabsContent value="chat">
        <SupportChatClient
          initialConversations={(conversations ?? []) as never[]}
          initialMessages={(initialMessages ?? []) as never[]}
        />
      </TabsContent>
      <TabsContent value="disputes">
        <DisputeCenter
          userId={session.user.id}
          matchOptions={matchOptions}
          disputes={(disputes ?? []) as ResultDispute[]}
        />
      </TabsContent>
    </Tabs>
  );
}
