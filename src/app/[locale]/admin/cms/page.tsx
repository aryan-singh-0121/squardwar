/**
 * File: src/app/[locale]/admin/cms/page.tsx
 * Purpose: Next.js Server Page component rendering route /[locale]/admin/cms.
 * Exports: dynamic, AdminCmsPage.
 * DB tables: tournaments.
 * Security: getAuthSessionContext.
 * Scope: Rendered inside [locale] layout with dynamic per-request SSR.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { redirect } from 'next/navigation';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { getAuthSessionContext } from '@/features/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { CmsWebsiteEditor } from '@/components/admin/cms-editor';

export const dynamic = 'force-dynamic';

export default async function AdminCmsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const [{ locale }, session, settings, supabase] = await Promise.all([
    params,
    getAuthSessionContext(),
    getPublishedSiteSettings(true),
    createServerSupabaseClient(),
  ]);
  if (!session.roles.includes('super_admin')) {
    redirect(`/${locale}/admin?restricted=staff`);
  }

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
