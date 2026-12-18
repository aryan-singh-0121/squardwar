import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getAuthSessionContext } from '@/features/auth/session';
import { getUserMatchHistory } from '@/features/results/history';
import { MatchHistoryClient } from '@/components/dashboard/match-history-client';
import type { TokenTransaction, WithdrawalRequest } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function DashboardHistoryPage() {
  const session = await getAuthSessionContext();
  if (!session.user) return null;

  const supabase = await createServerSupabaseClient();
  const [records, { data: transactions }, { data: withdrawals }] = await Promise.all([
    getUserMatchHistory(session.user.id),
    supabase
      ? supabase
          .from('token_transactions')
          .select('*')
          .eq('user_id', session.user.id)
          .order('created_at', { ascending: false })
          .limit(120)
      : Promise.resolve({ data: [] }),
    supabase
      ? supabase
          .from('withdrawal_requests')
          .select('*')
          .eq('user_id', session.user.id)
          .order('created_at', { ascending: false })
          .limit(50)
      : Promise.resolve({ data: [] }),
  ]);

  return (
    <MatchHistoryClient
      userId={session.user.id}
      records={records}
      transactions={(transactions ?? []) as TokenTransaction[]}
      withdrawals={(withdrawals ?? []) as WithdrawalRequest[]}
    />
  );
}
