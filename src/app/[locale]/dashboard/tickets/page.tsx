/**
 * File: src/app/[locale]/dashboard/tickets/page.tsx
 * Purpose: Next.js Server Page component rendering route /[locale]/dashboard/tickets.
 * Exports: dynamic, DashboardTicketsPage.
 * Key internal imports: @/features/auth/session, @/features/tournaments/room-access, @/components/dashb...
 * Security: getAuthSessionContext.
 * Scope: Rendered inside [locale] layout with dynamic per-request SSR.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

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
