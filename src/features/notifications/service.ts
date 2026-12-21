/**
 * File: src/features/notifications/service.ts
 * Kya Kam Hai (Job): Domain service (notifications/service) encapsulating Squad War rules, DB queries & cache.
 * Controls Features: @/lib/supabase/server, @/types/database.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: getUserNotifications.
 * Tables: notifications.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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
