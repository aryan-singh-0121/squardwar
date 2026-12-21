/**
 * File: src/features/website-editor/service.ts
 * Purpose: Backend domain service module for website-editor business logic and data orchestration.
 * Exports: getPublishedSiteSettings.
 * DB tables: site_settings.
 * Caching: unstable_cache, readCloudflareEdgeCache, writeCloudflareEdgeCache (+1 more).
 * Scope: Invoked by Server Components and /api/v1/* Route Handlers with Supabase and cache integration.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createPublicSupabaseClient } from '@/lib/supabase/public';
import { CACHE_TAGS } from '@/lib/cache/tags';
import { readCloudflareEdgeCache, writeCloudflareEdgeCache } from '@/lib/cloudflare/edge-client';
import { scheduleBackgroundTask } from '@/lib/utilities/after-task';
import type { SiteSettings } from '@/types/database';
import { DEFAULT_SITE_SETTINGS } from './defaults';

function mergeSettings(base: SiteSettings, override: Partial<SiteSettings>): SiteSettings {
  return {
    ...base,
    ...override,
    theme_config: { ...base.theme_config, ...(override.theme_config ?? {}) },
    homepage_config: {
      ...base.homepage_config,
      ...(override.homepage_config ?? {}),
      maintenance: {
        enabled:
          override.homepage_config?.maintenance?.enabled ??
          base.homepage_config.maintenance?.enabled ??
          false,
        titleEn:
          override.homepage_config?.maintenance?.titleEn ??
          base.homepage_config.maintenance?.titleEn ??
          'Squad War Arena Under Maintenance',
        titleHi:
          override.homepage_config?.maintenance?.titleHi ??
          base.homepage_config.maintenance?.titleHi ??
          'Squad War एरिना मेंटेनेंस पर है',
        messageEn:
          override.homepage_config?.maintenance?.messageEn ??
          base.homepage_config.maintenance?.messageEn ??
          'We are upgrading custom room servers and security. All balances and registrations are safe.',
        messageHi:
          override.homepage_config?.maintenance?.messageHi ??
          base.homepage_config.maintenance?.messageHi ??
          'हम कस्टम रूम सर्वर और सुरक्षा अपग्रेड कर रहे हैं। सभी बैलेंस और रजिस्ट्रेशन सुरक्षित हैं।',
        etaText:
          override.homepage_config?.maintenance?.etaText ??
          base.homepage_config.maintenance?.etaText ??
          'Back online shortly',
      },
      hero: { ...base.homepage_config.hero, ...(override.homepage_config?.hero ?? {}) },
      sections: override.homepage_config?.sections?.length
        ? override.homepage_config.sections
        : base.homepage_config.sections,
      steps: override.homepage_config?.steps?.length
        ? override.homepage_config.steps
        : base.homepage_config.steps,
      faqs: override.homepage_config?.faqs?.length
        ? override.homepage_config.faqs
        : base.homepage_config.faqs,
    },
    footer_config: { ...base.footer_config, ...(override.footer_config ?? {}) },
    contact_config: { ...base.contact_config, ...(override.contact_config ?? {}) },
    social_config: { ...base.social_config, ...(override.social_config ?? {}) },
  };
}

function normalizeSiteSettingsRow(data: Record<string, unknown>): SiteSettings {
  return mergeSettings(DEFAULT_SITE_SETTINGS, {
    id: data.id as string,
    site_name: (data.site_name as string | null) ?? DEFAULT_SITE_SETTINGS.site_name,
    logo_url: (data.logo_url as string | null) ?? DEFAULT_SITE_SETTINGS.logo_url,
    favicon_url: (data.favicon_url as string | null) ?? DEFAULT_SITE_SETTINGS.favicon_url,
    theme_config: (data.theme_config as SiteSettings['theme_config'] | null) ?? DEFAULT_SITE_SETTINGS.theme_config,
    homepage_config:
      (data.homepage_config as SiteSettings['homepage_config'] | null) ?? DEFAULT_SITE_SETTINGS.homepage_config,
    footer_config:
      (data.footer_config as SiteSettings['footer_config'] | null) ?? DEFAULT_SITE_SETTINGS.footer_config,
    contact_config:
      (data.contact_config as SiteSettings['contact_config'] | null) ?? DEFAULT_SITE_SETTINGS.contact_config,
    social_config:
      (data.social_config as SiteSettings['social_config'] | null) ?? DEFAULT_SITE_SETTINGS.social_config,
    draft_config: (data.draft_config as SiteSettings['draft_config']) ?? null,
    updated_at: data.updated_at as string,
  });
}

const SITE_SETTINGS_EDGE_CACHE_KEY = 'public_site_settings_v1';

async function fetchPublishedSettingsRaw(): Promise<SiteSettings> {
  if (!process.env.VITEST) {
    const edgeCached = await readCloudflareEdgeCache<SiteSettings>(
      SITE_SETTINGS_EDGE_CACHE_KEY,
      'settings'
    );
    if (edgeCached) return edgeCached;
  }

  const supabase = createPublicSupabaseClient();
  if (!supabase) return DEFAULT_SITE_SETTINGS;

  const { data } = await supabase
    .from('site_settings')
    .select('*')
    .eq('singleton_key', 'default')
    .maybeSingle();

  if (!data) return DEFAULT_SITE_SETTINGS;
  const normalized = normalizeSiteSettingsRow(data as Record<string, unknown>);
  if (!process.env.VITEST) {
    scheduleBackgroundTask(() =>
      writeCloudflareEdgeCache(SITE_SETTINGS_EDGE_CACHE_KEY, normalized, 600, 'settings')
    );
  }
  return normalized;
}

const getCachedPublishedSettings = unstable_cache(
  fetchPublishedSettingsRaw,
  ['arenax-published-site-settings'],
  { revalidate: 600, tags: [CACHE_TAGS.siteSettings] }
);

export const getPublishedSiteSettings = cache(async (previewDraft = false): Promise<SiteSettings> => {
  if (!previewDraft) {
    return process.env.VITEST ? fetchPublishedSettingsRaw() : getCachedPublishedSettings();
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return DEFAULT_SITE_SETTINGS;

  const { data } = await supabase
    .from('site_settings')
    .select('*')
    .eq('singleton_key', 'default')
    .maybeSingle();

  if (!data) return DEFAULT_SITE_SETTINGS;

  const base = normalizeSiteSettingsRow(data as Record<string, unknown>);

  if (data.draft_config) {
    return mergeSettings(base, data.draft_config as Partial<SiteSettings>);
  }

  return base;
});
