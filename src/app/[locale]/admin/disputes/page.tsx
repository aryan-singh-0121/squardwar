import { redirect } from 'next/navigation';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { AdminDisputesManager } from '@/components/admin/disputes-manager';
import type { ResultDispute } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function AdminDisputesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const [{ locale }, ctx] = await Promise.all([
    params,
    getAuthorizedAdminContext('manage_disputes'),
  ]);
  if (!ctx.authorized) redirect(`/${locale}/admin`);
  const supabase = createServiceRoleSupabaseClient() ?? ctx.client ?? (await createServerSupabaseClient());
  const { data } = supabase
    ? await supabase
        .from('result_disputes')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100)
    : { data: [] };

  return <AdminDisputesManager disputes={(data ?? []) as ResultDispute[]} />;
}
