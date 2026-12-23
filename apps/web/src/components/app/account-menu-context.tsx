'use client';

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { CurrentUser } from '@/lib/auth/current-user';
import { useQualifiedLeadSound } from '@/lib/notifications/use-qualified-lead-sound';
import {
  parseNotificationItem,
  type NotificationItem,
} from '@/lib/notifications/types';
import { createClient } from '@/lib/supabase/client';

export type AccountMenuState = {
  user: CurrentUser;
  notifications: NotificationItem[];
  unreadCount: number;
  markNotificationRead: (notification: NotificationItem) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
};

export type AccountMenuProviderProps = {
  children: ReactNode;
  initialNotifications?: NotificationItem[];
  initialUnreadCount?: number;
  qualifiedStageId?: string | null;
  user: CurrentUser;
};

const AccountMenuContext = createContext<AccountMenuState | null>(null);

/**
 * Owns the signed-in user's notifications (realtime feed, unread count) and
 * the qualified-lead sound, once per app shell. The desktop sidebar menu and
 * the phone "Mais" sheet both read from it, so neither opens its own
 * subscription.
 */
export function AccountMenuProvider({
  children,
  initialNotifications = [],
  initialUnreadCount = 0,
  qualifiedStageId = null,
  user,
}: AccountMenuProviderProps) {
  const [notifications, setNotifications] = useState(initialNotifications);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const seenNotificationIds = useRef(
    new Set(initialNotifications.map(({ id }) => id)),
  );
  const supabase = useMemo(() => createClient(), []);

  useQualifiedLeadSound(user.id, qualifiedStageId);

  useEffect(() => {
    const channel = supabase
      .channel(`notifications:${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          const notification = parseNotificationItem(payload.new);
          if (!notification) return;
          if (seenNotificationIds.current.has(notification.id)) return;
          seenNotificationIds.current.add(notification.id);
          setNotifications((current) => [notification, ...current].slice(0, 8));
          setUnreadCount((count) => count + 1);
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, user.id]);

  const value = useMemo<AccountMenuState>(
    () => ({
      user,
      notifications,
      unreadCount,
      async markNotificationRead(notification) {
        if (notification.read_at !== null) return;

        const { error } = await supabase.rpc('mark_notifications_read', {
          p_ids: [notification.id],
        });
        if (error) return;

        const readAt = new Date().toISOString();
        setNotifications((current) =>
          current.map((item) =>
            item.id === notification.id ? { ...item, read_at: readAt } : item,
          ),
        );
        setUnreadCount((count) => Math.max(0, count - 1));
      },
      async markAllNotificationsRead() {
        const { error } = await supabase.rpc('mark_notifications_read');
        if (error) return;

        const readAt = new Date().toISOString();
        setNotifications((current) =>
          current.map((notification) => ({
            ...notification,
            read_at: readAt,
          })),
        );
        setUnreadCount(0);
      },
    }),
    [notifications, supabase, unreadCount, user],
  );

  return (
    <AccountMenuContext.Provider value={value}>
      {children}
    </AccountMenuContext.Provider>
  );
}

export function useOptionalAccountMenu() {
  return useContext(AccountMenuContext);
}

export function useAccountMenu() {
  const value = useContext(AccountMenuContext);
  if (!value) {
    throw new Error('useAccountMenu must be used inside AccountMenuProvider');
  }
  return value;
}
