/**
 * File: src/app/[locale]/dashboard/tickets/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/dashboard/tickets.
 * Controls Features: @/features/auth/session, @/features/tournaments/room-access, @/components/dashboard/match-tickets-client.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, DashboardTicketsPage.
 * Dependencies: @/features/auth/session, @/features/tournaments/room-access, @/components/dashboard/match-tickets-client.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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
