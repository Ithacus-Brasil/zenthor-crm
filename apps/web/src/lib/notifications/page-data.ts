import 'server-only';
import { createClient } from '@/lib/supabase/server';
import type { NotificationItem } from './types';

export async function loadNotifications(userId: string): Promise<{
  notifications: NotificationItem[];
  unreadCount: number;
}> {
  const supabase = await createClient();
  const now = new Date().toISOString();
  const [notificationResult, unreadResult] = await Promise.all([
    supabase
      .from('notifications')
      .select('id, type, title, body, link, created_at, read_at')
      .eq('user_id', userId)
      .order('available_at', { ascending: false })
      .limit(8),
    supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .is('read_at', null)
      .lte('available_at', now),
  ]);

  return {
    notifications: notificationResult.data ?? [],
    unreadCount: unreadResult.count ?? 0,
  };
}
