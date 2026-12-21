/**
 * File: src/app/[locale]/dashboard/history/page.tsx
 * Purpose: Next.js Server Page component rendering route /[locale]/dashboard/history.
 * Exports: dynamic, DashboardHistoryPage.
 * DB tables: token_transactions, withdrawal_requests.
 * Security: getAuthSessionContext.
 * Scope: Rendered inside [locale] layout with dynamic per-request SSR.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getAuthSessionContext } from '@/features/auth/session';
import { getUserMatchHistory } from '@/features/results/history';
import { MatchHistoryClient } from '@/components/dashboard/match-history-client';
import type { TokenTransaction, WithdrawalRequest } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function DashboardHistoryPage() {
  const [session, supabase] = await Promise.all([
    getAuthSessionContext(),
    createServerSupabaseClient(),
  ]);
  if (!session.user) return null;

  const [{ data: transactions }, { data: withdrawals }] = await Promise.all([
    supabase
      ? supabase
          .from('token_transactions')
          .select('*')
          .eq('user_id', session.user.id)
          .order('created_at', { ascending: false })
          .limit(150)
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

  const typedTransactions = (transactions ?? []) as TokenTransaction[];
  const records = await getUserMatchHistory(session.user.id, {
    client: supabase ?? undefined,
    prefetchedTokenTxs: typedTransactions,
    prefetchedTokenTxsComplete: typedTransactions.length < 150,
  });

  return (
    <MatchHistoryClient
      userId={session.user.id}
      records={records}
      transactions={typedTransactions}
      withdrawals={(withdrawals ?? []) as WithdrawalRequest[]}
    />
  );
}
