/**
 * File: src/app/[locale]/admin/media/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/admin/media.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, AdminMediaPage.
 * Tables: media_assets.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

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
