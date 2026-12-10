import { redirect } from 'next/navigation';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getAuthSessionContext } from '@/features/auth/session';
import { AdminMediaLibrary } from '@/components/admin/media-library';

export const dynamic = 'force-dynamic';

export default async function AdminMediaPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const [{ locale }, ctx, session] = await Promise.all([
    params,
    getAuthorizedAdminContext('manage_media'),
    getAuthSessionContext(),
  ]);
  if (!ctx.authorized) redirect(`/${locale}/admin`);
  const supabase = createServiceRoleSupabaseClient() ?? ctx.client ?? (await createServerSupabaseClient());

  const { data } = supabase
    ? await supabase
        .from('media_assets')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(60)
    : { data: [] };

  return <AdminMediaLibrary assets={data ?? []} userId={session.user?.id ?? 'ffadmin'} />;
}
