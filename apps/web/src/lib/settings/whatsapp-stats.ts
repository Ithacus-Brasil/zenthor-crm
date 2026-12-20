import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@zenthor/db';

export type WhatsappChannelStats = {
  reconnectsLast24h: number;
  accountType: 'business' | 'personal' | null;
  historySync: {
    progress: number | null;
    startedAt: string | null;
    completedAt: string | null;
  };
};

export async function loadWhatsappChannelStats(
  supabase: SupabaseClient<Database>,
): Promise<WhatsappChannelStats> {
  const { data: channel, error: channelError } = await supabase
    .from('channels')
    .select(
      'id, account_type, history_sync_progress, history_sync_started_at, history_sync_completed_at',
    )
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (channelError) throw channelError;
  if (!channel) {
    return {
      reconnectsLast24h: 0,
      accountType: null,
      historySync: {
        progress: null,
        startedAt: null,
        completedAt: null,
      },
    };
  }

  const now = new Date();
  const { count, error: eventError } = await supabase
    .from('channel_connection_events')
    .select('id', { count: 'exact', head: true })
    .eq('channel_id', channel.id)
    .eq('kind', 'reconnected')
    .gte(
      'created_at',
      new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString(),
    )
    .lte('created_at', now.toISOString());

  if (eventError) throw eventError;

  return {
    reconnectsLast24h: count ?? 0,
    accountType:
      channel.account_type === 'business' || channel.account_type === 'personal'
        ? channel.account_type
        : null,
    historySync: {
      progress: channel.history_sync_progress,
      startedAt: channel.history_sync_started_at,
      completedAt: channel.history_sync_completed_at,
    },
  };
}
