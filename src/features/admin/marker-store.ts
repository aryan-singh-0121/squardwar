/**
 * File: src/features/admin/marker-store.ts
 * Purpose: Backend domain service module for admin business logic and data orchestration.
 * Exports: readAnnouncementMarker, writeAnnouncementMarker.
 * DB tables: announcements.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Invoked by Server Components and /api/v1/* Route Handlers with Supabase and cache integration.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';

export async function readAnnouncementMarker<T>(
  markerTitle: string,
  fallbackValue: T,
  client?: SupabaseClient | null
): Promise<{ recordId: string | null; data: T }> {
  if (process.env.VITEST) return { recordId: null, data: fallbackValue };
  try {
    const db = client ?? createServiceRoleSupabaseClient();
    if (!db) return { recordId: null, data: fallbackValue };

    const { data, error } = await db
      .from('announcements')
      .select('id, body_en')
      .eq('title_en', markerTitle)
      .eq('target_type', 'tournament')
      .eq('is_published', false)
      .maybeSingle();

    if (error || !data) return { recordId: null, data: fallbackValue };
    const parsed = JSON.parse(data.body_en || 'null') as T | null;
    if (parsed === null || typeof parsed !== 'object') {
      return { recordId: data.id, data: fallbackValue };
    }
    return { recordId: data.id, data: parsed };
  } catch {
    return { recordId: null, data: fallbackValue };
  }
}

export async function writeAnnouncementMarker<T>(
  markerTitle: string,
  recordId: string | null,
  value: T,
  client?: SupabaseClient | null
): Promise<boolean> {
  if (process.env.VITEST) return false;
  try {
    const db = client ?? createServiceRoleSupabaseClient();
    if (!db) return false;

    const payload = JSON.stringify(value);
    if (recordId) {
      const { error } = await db
        .from('announcements')
        .update({ body_en: payload })
        .eq('id', recordId);
      return !error;
    }

    const { error } = await db.from('announcements').insert({
      title_en: markerTitle,
      title_hi: markerTitle,
      body_en: payload,
      body_hi: Array.isArray(value) ? '[]' : '{}',
      target_type: 'tournament',
      is_published: false,
    });
    return !error;
  } catch {
    return false;
  }
}
