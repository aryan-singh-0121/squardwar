/**
 * File: src/app/[locale]/dashboard/results/page.tsx
 * Purpose: Next.js Server Page component rendering route /[locale]/dashboard/results.
 * Exports: dynamic, DashboardResultsPage.
 * Key internal imports: @/features/auth/session, @/features/results/history, @/components/dashboard/mat...
 * Security: getAuthSessionContext.
 * Scope: Rendered inside [locale] layout with dynamic per-request SSR.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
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
