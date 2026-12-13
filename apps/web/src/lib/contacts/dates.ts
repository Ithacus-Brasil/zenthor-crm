const timeZone = 'America/Sao_Paulo';

function localDayTimestamp(date: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    day: '2-digit',
    month: '2-digit',
    timeZone,
    year: 'numeric',
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );

  return Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day),
  );
}

function dateOnlyTimestamp(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const timestamp = Date.UTC(year!, month! - 1, day!);
  return new Date(timestamp).toISOString().slice(0, 10) === value
    ? timestamp
    : null;
}

export type RecoveryDateStatus =
  | { kind: 'none' }
  | { kind: 'overdue'; days: number }
  | { kind: 'today' }
  | { kind: 'future'; days: number };

export function recoveryDateStatus(
  value: string | null | undefined,
  now = new Date(),
): RecoveryDateStatus {
  if (!value) return { kind: 'none' };

  const recoveryTimestamp = dateOnlyTimestamp(value);
  if (recoveryTimestamp === null) return { kind: 'none' };

  const days = Math.round(
    (recoveryTimestamp - localDayTimestamp(now)) / 86_400_000,
  );
  if (days < 0) return { kind: 'overdue', days: Math.abs(days) };
  if (days === 0) return { kind: 'today' };
  return { kind: 'future', days };
}

export function formatContactInteractionDate(
  value: string | null | undefined,
  now = new Date(),
) {
  if (!value) return '—';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';

  const daysAgo = Math.floor(
    (localDayTimestamp(now) - localDayTimestamp(date)) / 86_400_000,
  );

  if (daysAgo === 0) return 'hoje';
  if (daysAgo === 1) return 'ontem';
  if (daysAgo > 1 && daysAgo < 7) return `há ${daysAgo} dias`;

  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    timeZone,
  }).format(date);
}
