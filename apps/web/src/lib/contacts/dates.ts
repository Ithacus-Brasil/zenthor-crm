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
