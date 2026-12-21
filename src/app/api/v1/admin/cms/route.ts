/**
 * File: src/app/api/v1/admin/cms/route.ts
 * Purpose: Next.js App Router API handler serving POST requests at /api/v1/admin/cms.
 * Exports: POST.
 * DB tables: site_settings, admin_activity_logs.
 * Security: getAuthorizedAdminContext, safeParse | Caching: revalidatePublicTag.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/admin/cms.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { cmsSettingsSchema } from '@/lib/validation/schemas';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { CACHE_TAGS, revalidatePublicTag } from '@/lib/cache/tags';

export async function POST(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_site_settings');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = await request.json().catch(() => null);
  const mode = (body?.mode as 'draft' | 'publish') ?? 'draft';
  const parsed = cmsSettingsSchema.safeParse(body?.settings ?? body);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid CMS payload' }, { status: 400 });
  }

  if (mode === 'draft') {
    const { data, error } = await ctx.client
      .from('site_settings')
      .upsert(
        {
          singleton_key: 'default',
          site_name: parsed.data.site_name,
          logo_url: parsed.data.logo_url ?? null,
          favicon_url: parsed.data.favicon_url ?? null,
          theme_config: parsed.data.theme_config,
          homepage_config: parsed.data.homepage_config,
          footer_config: parsed.data.footer_config,
          contact_config: parsed.data.contact_config,
          social_config: parsed.data.social_config,
          draft_config: parsed.data,
          updated_by: ctx.adminId,
        },
        { onConflict: 'singleton_key' }
      )
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ settings: data, savedMode: 'draft' });
  }

  const { data, error } = await ctx.client
    .from('site_settings')
    .upsert(
      {
        singleton_key: 'default',
        ...parsed.data,
        draft_config: null,
        updated_by: ctx.adminId,
      },
      { onConflict: 'singleton_key' }
    )
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await ctx.client.from('admin_activity_logs').insert({
    admin_id: ctx.adminId,
    action: 'publish_cms_settings',
    target_type: 'site_settings',
    target_id: 'default',
    reason: ctx.ffadminUsername ? `Published by ${ctx.ffadminUsername}` : null,
  });

  revalidatePublicTag(CACHE_TAGS.siteSettings);
  return NextResponse.json({ settings: data, savedMode: 'publish' });
}
