import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { getAuthSessionContext } from '@/features/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { CmsWebsiteEditor } from '@/components/admin/cms-editor';

export const dynamic = 'force-dynamic';

export default async function AdminCmsPage() {
  const [session, settings, supabase] = await Promise.all([
    getAuthSessionContext(),
    getPublishedSiteSettings(true),
    createServerSupabaseClient(),
  ]);

  const { data: tournaments } = supabase
    ? await supabase.from('tournaments').select('slug, title_en').order('created_at', { ascending: false }).limit(20)
    : { data: [] };

  return (
    <CmsWebsiteEditor
      initialSettings={settings}
      isSuperAdmin={session.roles.includes('super_admin')}
      tournaments={tournaments ?? []}
    />
  );
}
