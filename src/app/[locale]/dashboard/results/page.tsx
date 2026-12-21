/**
 * File: src/app/[locale]/dashboard/results/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/dashboard/results.
 * Controls Features: @/features/auth/session, @/features/results/history, @/components/dashboard/match-history-client.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, DashboardResultsPage.
 * Dependencies: @/features/auth/session, @/features/results/history, @/components/dashboard/match-history-client.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { getAuthSessionContext } from '@/features/auth/session';
import { getUserMatchHistory } from '@/features/results/history';
import { MatchHistoryClient } from '@/components/dashboard/match-history-client';

export const dynamic = 'force-dynamic';

export default async function DashboardResultsPage() {
  const session = await getAuthSessionContext();
  if (!session.user) return null;

  const records = await getUserMatchHistory(session.user.id);
  return <MatchHistoryClient records={records} />;
}
