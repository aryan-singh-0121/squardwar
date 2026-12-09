import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getAuthSessionContext } from '@/features/auth/session';
import { AdminMediaLibrary } from '@/components/admin/media-library';

export const dynamic = 'force-dynamic';

export default async function AdminMediaPage() {
  const [session, supabase] = await Promise.all([
    getAuthSessionContext(),
    createServerSupabaseClient(),
  ]);

  const { data } = supabase
    ? await supabase
        .from('media_assets')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(60)
    : { data: [] };

  return <AdminMediaLibrary assets={data ?? []} userId={session.user?.id ?? 'ffadmin'} />;
}
