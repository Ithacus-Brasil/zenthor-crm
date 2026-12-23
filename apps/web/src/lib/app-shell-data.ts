import 'server-only';
import { getCurrentUser, type CurrentUser } from '@/lib/auth/current-user';
import { loadNotifications } from '@/lib/notifications/page-data';
import { createClient } from '@/lib/supabase/server';

export async function loadAppShellData(user?: CurrentUser) {
  const currentUser = user ?? (await getCurrentUser());
  const [notifications, supabase] = await Promise.all([
    loadNotifications(currentUser.id),
    createClient(),
  ]);
  const [{ data: channel }, { data: qualifiedStage }] = await Promise.all([
    supabase
      .from('channels_public')
      .select('status')
      .order('id')
      .limit(1)
      .maybeSingle(),
    supabase
      .from('pipeline_stages')
      .select('id')
      .eq('system_kind', 'qualified')
      .eq('active', true)
      .order('position')
      .order('id')
      .limit(1)
      .maybeSingle(),
  ]);

  return {
    user: currentUser,
    initialNotifications: notifications.notifications,
    initialUnreadCount: notifications.unreadCount,
    initialWhatsAppStatus: channel?.status ?? 'disconnected',
    qualifiedStageId: qualifiedStage?.id ?? null,
  };
}
