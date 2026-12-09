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
