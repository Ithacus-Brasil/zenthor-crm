import 'server-only';
import { createClient } from '@/lib/supabase/server';
import type { NotificationItem } from './types';

export async function loadNotifications(userId: string): Promise<{
  notifications: NotificationItem[];
  unreadCount: number;
}> {
  const supabase = await createClient();
  const [notificationResult, unreadResult] = await Promise.all([
    supabase
      .from('notifications')
      .select('id, type, title, body, link, created_at, read_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(8),
    supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .is('read_at', null),
  ]);

  return {
    notifications: notificationResult.data ?? [],
    unreadCount: unreadResult.count ?? 0,
  };
}
