import 'server-only';
import { getCurrentUser, type CurrentUser } from '@/lib/auth/current-user';
import { loadNotifications } from '@/lib/notifications/page-data';

export async function loadAppShellData(user?: CurrentUser) {
  const currentUser = user ?? (await getCurrentUser());
  const notifications = await loadNotifications(currentUser.id);

  return {
    user: currentUser,
    initialNotifications: notifications.notifications,
    initialUnreadCount: notifications.unreadCount,
  };
}
