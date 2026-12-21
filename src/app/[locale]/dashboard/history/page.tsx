/**
 * File: src/app/[locale]/dashboard/history/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/dashboard/history.
 * Controls Features: UPI QR top-up / withdrawal processing & proof flow.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, DashboardHistoryPage.
 * Tables: token_transactions, withdrawal_requests.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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
