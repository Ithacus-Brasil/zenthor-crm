import { ptBR } from '@/lib/i18n/pt-BR';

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

export function formatNotificationTime(
  value: string,
  now = new Date(),
): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const elapsed = Math.max(0, now.getTime() - date.getTime());
  const days = Math.max(
    0,
    Math.floor((localDayTimestamp(now) - localDayTimestamp(date)) / 86_400_000),
  );
  if (days > 1) {
    return ptBR.shell.notificationTime.days.replace('{count}', String(days));
  }
  if (days === 1) return ptBR.shell.notificationTime.day;
  if (elapsed < 60_000) return ptBR.shell.notificationTime.now;

  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 60) {
    return ptBR.shell.notificationTime.minutes.replace(
      '{count}',
      String(minutes),
    );
  }

  const hours = Math.floor(elapsed / 3_600_000);
  return ptBR.shell.notificationTime.hours.replace('{count}', String(hours));
}
