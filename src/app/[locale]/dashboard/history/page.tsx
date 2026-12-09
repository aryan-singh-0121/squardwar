import { getAuthSessionContext } from '@/features/auth/session';
import { getUserMatchHistory } from '@/features/results/history';
import { MatchHistoryClient } from '@/components/dashboard/match-history-client';

export const dynamic = 'force-dynamic';

export default async function DashboardHistoryPage() {
  const session = await getAuthSessionContext();
  if (!session.user) return null;

  const records = await getUserMatchHistory(session.user.id);
  return <MatchHistoryClient records={records} />;
}
