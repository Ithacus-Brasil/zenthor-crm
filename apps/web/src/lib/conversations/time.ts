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

function parseDate(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatConversationTime(
  value: string | null | undefined,
  now = new Date(),
) {
  const date = parseDate(value);
  if (!date) return '';

  const daysAgo = Math.floor(
    (localDayTimestamp(now) - localDayTimestamp(date)) / 86_400_000,
  );

  if (daysAgo <= 0) {
    return new Intl.DateTimeFormat('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone,
    }).format(date);
  }
  if (daysAgo === 1) return 'Ontem';
  if (daysAgo < 7) {
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone,
      weekday: 'short',
    }).format(date);
  }

  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    timeZone,
  }).format(date);
}

export function formatMessageTime(value: string | null | undefined) {
  const date = parseDate(value);
  if (!date) return '';

  return new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  }).format(date);
}

export function formatMessageDay(
  value: string | null | undefined,
  now = new Date(),
) {
  const date = parseDate(value);
  if (!date) return '';

  const daysAgo = Math.floor(
    (localDayTimestamp(now) - localDayTimestamp(date)) / 86_400_000,
  );

  if (daysAgo === 0) return 'Hoje';
  if (daysAgo === 1) return 'Ontem';

  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone,
  }).format(date);
}
