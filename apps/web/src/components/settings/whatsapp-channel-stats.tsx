import { formatDateTimeBR } from '@zenthor/core';
import { ProgressBar } from '@/components/ui/progress-bar';
import { ptBR } from '@/lib/i18n/pt-BR';

type WhatsappAccountType = 'business' | 'personal' | null | undefined;

export type WhatsappHistorySync = {
  progress: number | null;
  startedAt: string | null;
  completedAt: string | null;
};

const copy = ptBR.settings.whatsapp;
const numberFormatter = new Intl.NumberFormat('pt-BR');

export function whatsappAccountTypeLabel(accountType: WhatsappAccountType) {
  if (accountType === 'business') return copy.accountType.business;
  if (accountType === 'personal') return copy.accountType.personal;
  return copy.accountType.unknown;
}

export function formatReconnectsLast24h(count: number | null | undefined) {
  if (count === null || count === undefined) return '—';
  if (count <= 0) return numberFormatter.format(0);

  const template =
    count === 1 ? copy.reconnectsAutomatic.one : copy.reconnectsAutomatic.other;
  return template.replace('{count}', numberFormatter.format(count));
}

function clampProgress(value: number | null) {
  if (value === null || !Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function WhatsappHistoryImportStatus({
  fallbackMeta,
  historySync,
}: {
  fallbackMeta: string;
  historySync: WhatsappHistorySync | null;
}) {
  const completedAt = historySync?.completedAt ?? null;
  const startedAt = historySync?.startedAt ?? null;

  if (!completedAt && !startedAt) {
    return <p className="mt-3 text-meta">{fallbackMeta}</p>;
  }

  const progress = completedAt
    ? 100
    : clampProgress(historySync?.progress ?? null);
  const meta = completedAt
    ? copy.historySyncCompleted.replace(
        '{datetime}',
        formatDateTimeBR(completedAt).replace(' ', ', '),
      )
    : copy.historySyncInProgress.replace('{progress}', String(progress));

  return (
    <div className="mt-3 space-y-2">
      <ProgressBar label={copy.historySyncProgressLabel} value={progress} />
      <p className="text-meta">{meta}</p>
    </div>
  );
}
