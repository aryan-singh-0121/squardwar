import { createServerSupabaseClient } from '@/lib/supabase/server';
import { AdminDisputesManager } from '@/components/admin/disputes-manager';
import type { ResultDispute } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function AdminDisputesPage() {
  const supabase = await createServerSupabaseClient();
  const { data } = supabase
    ? await supabase
        .from('result_disputes')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100)
    : { data: [] };

  return <AdminDisputesManager disputes={(data ?? []) as ResultDispute[]} />;
}
