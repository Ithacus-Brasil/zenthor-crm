import { formatDateBR, formatDateTimeBR, zonedDayKey } from '@zenthor/core';
import { notFound } from 'next/navigation';
import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/app/page-header';
import {
  WhatsappHistoryImportStatus,
  formatReconnectsLast24h,
} from '@/components/settings/whatsapp-channel-stats';
import { WhatsappConnection } from '@/components/settings/whatsapp-connection';
import { requireAccess } from '@/lib/auth/require-access';
import { ptBR } from '@/lib/i18n/pt-BR';
import {
  loadWhatsappChannelStats,
  type WhatsappChannelStats,
} from '@/lib/settings/whatsapp-stats';
import { createClient } from '@/lib/supabase/server';

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

async function loadChannelStats(
  supabase: SupabaseServerClient,
): Promise<WhatsappChannelStats | null> {
  try {
    return await loadWhatsappChannelStats(supabase);
  } catch {
    return null;
  }
}

async function countImportedConversations(supabase: SupabaseServerClient) {
  const conversationIds = new Set<string>();
  const pageSize = 1000;

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from('messages')
      .select('conversation_id')
      .eq('imported', true)
      .order('id')
      .range(offset, offset + pageSize - 1);

    if (error) return { count: null, error };

    for (const message of data ?? []) {
      conversationIds.add(message.conversation_id);
    }

    if (!data || data.length < pageSize) {
      return { count: conversationIds.size, error: null };
    }
  }
}

function dayTimestamp(value: string) {
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  return Date.UTC(year, month - 1, day);
}

function formatLatestInbound(value: string | null | undefined) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';

  const daysAgo =
    (dayTimestamp(zonedDayKey(new Date())) - dayTimestamp(zonedDayKey(date))) /
    86_400_000;
  const time = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'America/Sao_Paulo',
  }).format(date);

  if (daysAgo === 0) return `${ptBR.settings.whatsapp.today}, ${time}`;
  if (daysAgo === 1) return `${ptBR.settings.whatsapp.yesterday}, ${time}`;

  return formatDateTimeBR(date).replace(' ', ', ');
}

function MetricRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-section-subtitle">{label}</dt>
      <dd className="text-right text-label text-marinho">{value}</dd>
    </div>
  );
}

function SettingsCard({
  children,
  title,
}: {
  children: ReactNode;
  title: string;
}) {
  return (
    <Card className="px-6 py-5">
      <h2 className="text-section-title">{title}</h2>
      <div className="mt-3">{children}</div>
    </Card>
  );
}

export default async function WhatsappSettingsPage() {
  const user = await requireAccess('/ajustes');
  if (!user.permissions.includes('whatsapp.manage')) notFound();

  const supabase = await createClient();
  const [
    { data: channel, error: channelError },
    inboundResult,
    queuedResult,
    importedMessagesResult,
    lastImportedResult,
    importedConversationsResult,
    channelStats,
  ] = await Promise.all([
    supabase
      .from('channels')
      .select(
        'id, label, status, phone_e164, qr_code, qr_expires_at, last_connected_at, last_error',
      )
      .order('created_at')
      .limit(1)
      .maybeSingle(),
    supabase
      .from('messages')
      .select('created_at')
      .eq('direction', 'in')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('messages')
      .select('id', { count: 'exact', head: true })
      .in('status', ['queued', 'sending']),
    supabase
      .from('messages')
      .select('id', { count: 'exact', head: true })
      .eq('imported', true),
    supabase
      .from('messages')
      .select('created_at')
      .eq('imported', true)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    countImportedConversations(supabase),
    loadChannelStats(supabase),
  ]);

  const numberFormatter = new Intl.NumberFormat('pt-BR');
  const importedMessageCount = importedMessagesResult.count;
  const hasImportedHistory =
    importedMessageCount !== null && importedMessageCount > 0;
  const importedAt = lastImportedResult.data?.created_at;
  const importedMeta = importedMessagesResult.error
    ? '—'
    : hasImportedHistory && importedAt
      ? ptBR.settings.whatsapp.lastImportedMeta.replace(
          '{datetime}',
          formatDateTimeBR(importedAt).replace(' ', ', '),
        )
      : hasImportedHistory
        ? '—'
        : ptBR.settings.whatsapp.noImportedHistory;
  const metricsError = [
    inboundResult.error,
    queuedResult.error,
    importedMessagesResult.error,
    lastImportedResult.error,
    importedConversationsResult.error,
    channelStats === null,
  ].some(Boolean);

  return (
    <div className="w-full space-y-4">
      <PageHeader
        className="mb-4"
        subtitle={ptBR.settings.whatsapp.description}
        title={ptBR.settings.whatsapp.title}
      />
      {channelError || !channel ? (
        <Card className="border-alerta-borda bg-alerta-fundo px-6 py-4 text-label text-alerta">
          {ptBR.settings.whatsapp.loadError}
        </Card>
      ) : (
        <WhatsappConnection
          accountType={channelStats?.accountType ?? null}
          canManage={user.permissions.includes('whatsapp.manage')}
          channelId={channel.id}
          channelLabel={channel.label}
          lastError={channel.last_error}
          phone={channel.phone_e164}
          qrCode={channel.qr_code}
          qrExpiresAt={channel.qr_expires_at}
          status={channel.status}
        />
      )}

      {metricsError ? (
        <Card className="border-alerta-borda bg-alerta-fundo px-6 py-3 text-label text-alerta">
          {ptBR.settings.whatsapp.metricsLoadError}
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <SettingsCard title={ptBR.settings.whatsapp.connectionHealth}>
          <dl className="space-y-2">
            <MetricRow
              label={ptBR.settings.whatsapp.lastInbound}
              value={
                inboundResult.error
                  ? '—'
                  : formatLatestInbound(inboundResult.data?.created_at)
              }
            />
            <MetricRow
              label={ptBR.settings.whatsapp.queuedMessages}
              value={
                queuedResult.error
                  ? '—'
                  : numberFormatter.format(queuedResult.count ?? 0)
              }
            />
            <MetricRow
              label={ptBR.settings.whatsapp.reconnectsLast24h}
              value={formatReconnectsLast24h(channelStats?.reconnectsLast24h)}
            />
            <MetricRow
              label={ptBR.settings.whatsapp.connectedSince}
              value={
                channel?.last_connected_at
                  ? formatDateBR(channel.last_connected_at)
                  : '—'
              }
            />
          </dl>
        </SettingsCard>

        <SettingsCard title={ptBR.settings.whatsapp.historyImport}>
          <dl className="space-y-2">
            <MetricRow
              label={ptBR.settings.whatsapp.importedConversations}
              value={
                importedConversationsResult.error
                  ? '—'
                  : numberFormatter.format(
                      importedConversationsResult.count ?? 0,
                    )
              }
            />
            <MetricRow
              label={ptBR.settings.whatsapp.importedMessages}
              value={
                importedMessagesResult.error
                  ? '—'
                  : numberFormatter.format(importedMessageCount ?? 0)
              }
            />
          </dl>
          <WhatsappHistoryImportStatus
            fallbackMeta={importedMeta}
            historySync={channelStats?.historySync ?? null}
          />
        </SettingsCard>
      </div>

      <SettingsCard title={ptBR.settings.whatsapp.goodToKnow}>
        <ul className="space-y-2.5">
          {ptBR.settings.whatsapp.goodToKnowItems.map((item) => (
            <li className="flex items-start gap-2.5" key={item}>
              <Check
                aria-hidden="true"
                className="mt-px shrink-0 stroke-verde"
                size={16}
                strokeWidth={2}
              />
              <span className="text-card-body text-marinho">{item}</span>
            </li>
          ))}
        </ul>
      </SettingsCard>
    </div>
  );
}
