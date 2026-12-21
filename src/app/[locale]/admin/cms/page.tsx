/**
 * File: src/app/[locale]/admin/cms/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/admin/cms.
 * Controls Features: @/features/website-editor/service, @/features/auth/session, @/lib/supabase/server.
 * Additional Controls: @/components/admin/cms-editor.
 * Exports: dynamic, AdminCmsPage.
 * Tables: tournaments.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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
