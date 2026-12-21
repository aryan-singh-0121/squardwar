/**
 * File: src/features/notifications/service.ts
 * Purpose: Backend domain service module for notifications business logic and data orchestration.
 * Exports: getUserNotifications.
 * DB tables: notifications.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Invoked by Server Components and /api/v1/* Route Handlers with Supabase and cache integration.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { NotificationItem } from '@/types/database';

export async function getUserNotifications(userId: string): Promise<NotificationItem[]> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return [];

  const { data } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(50);

  return (data ?? []) as NotificationItem[];
}
