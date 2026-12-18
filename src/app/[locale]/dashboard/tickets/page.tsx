import { getAuthSessionContext } from '@/features/auth/session';
import { getPlayerMatchTicketsWithAccess } from '@/features/tournaments/room-access';
import { MatchTicketsClient, type TicketViewItem } from '@/components/dashboard/match-tickets-client';

export const dynamic = 'force-dynamic';

export default async function DashboardTicketsPage() {
  const session = await getAuthSessionContext();
  if (!session.user) return null;

  const tickets: TicketViewItem[] = await getPlayerMatchTicketsWithAccess(session.user.id);

  return <MatchTicketsClient userId={session.user.id} tickets={tickets} />;
}
