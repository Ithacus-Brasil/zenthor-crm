const saoPauloTimeZone = 'America/Sao_Paulo';
const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  day: '2-digit',
  month: '2-digit',
  timeZone: saoPauloTimeZone,
  year: 'numeric',
});
const dateTimeFormatter = new Intl.DateTimeFormat('en-US', {
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
  minute: '2-digit',
  month: '2-digit',
  second: '2-digit',
  timeZone: saoPauloTimeZone,
  year: 'numeric',
});

export const STALLED_DAYS = 3;

export function groupPipelineCards<T extends { stageId: string }>(
  cards: readonly T[],
) {
  const grouped = new Map<string, T[]>();
  for (const card of cards) {
    const stageCards = grouped.get(card.stageId) ?? [];
    stageCards.push(card);
    grouped.set(card.stageId, stageCards);
  }
  return grouped;
}

export function countPipelineCards<T extends { stageId: string }>(
  cards: readonly T[],
) {
  const counts = new Map<string, number>();
  for (const card of cards) {
    counts.set(card.stageId, (counts.get(card.stageId) ?? 0) + 1);
  }
  return counts;
}

export function hasPipelineConversation(
  contactId: string,
  conversations: readonly { contact_id: string; inbox: string }[],
) {
  const contactConversations = conversations.filter(
    (conversation) => conversation.contact_id === contactId,
  );
  return (
    contactConversations.length === 0 ||
    contactConversations.some(({ inbox }) => inbox === 'sales')
  );
}

function dateParts(value: Date) {
  const parts = dateFormatter.formatToParts(value);
  return {
    day: Number(parts.find(({ type }) => type === 'day')?.value),
    month: Number(parts.find(({ type }) => type === 'month')?.value),
    year: Number(parts.find(({ type }) => type === 'year')?.value),
  };
}

function zonedMidnightUtc(year: number, month: number, day: number) {
  const target = Date.UTC(year, month - 1, day);
  let guess = target;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = dateTimeFormatter.formatToParts(new Date(guess));
    const localAsUtc = Date.UTC(
      Number(parts.find(({ type }) => type === 'year')?.value),
      Number(parts.find(({ type }) => type === 'month')?.value) - 1,
      Number(parts.find(({ type }) => type === 'day')?.value),
      Number(parts.find(({ type }) => type === 'hour')?.value),
      Number(parts.find(({ type }) => type === 'minute')?.value),
      Number(parts.find(({ type }) => type === 'second')?.value),
    );
    guess += target - localAsUtc;
  }

  return new Date(guess);
}

export function saoPauloDate(value: Date | string) {
  const parts = dateParts(typeof value === 'string' ? new Date(value) : value);
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

export function saoPauloToday(now = new Date()) {
  return saoPauloDate(now);
}

export function saoPauloMonthStart(now = new Date()) {
  const { year, month } = dateParts(now);
  return zonedMidnightUtc(year, month, 1).toISOString();
}

export function formatRelativeMessageTime(value: string, now = new Date()) {
  const elapsedMinutes = Math.max(
    0,
    Math.floor((now.getTime() - new Date(value).getTime()) / 60_000),
  );

  if (elapsedMinutes < 1) return 'agora';
  if (elapsedMinutes < 60) return `há ${elapsedMinutes} min`;

  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) return `há ${elapsedHours} h`;

  const days = Math.floor(elapsedHours / 24);
  return `há ${days} ${days === 1 ? 'dia' : 'dias'}`;
}

export function nextActionLabel(
  direction: 'in' | 'out' | null,
  lastMessageAt: string | null,
  now = new Date(),
) {
  if (!direction || !lastMessageAt) return 'Sem mensagens';

  const action =
    direction === 'in' ? 'Responder cliente' : 'Aguardando resposta';
  return `${action} · ${formatRelativeMessageTime(lastMessageAt, now)}`;
}

export function stalledDays(stageEnteredAt: string | null, now = new Date()) {
  if (!stageEnteredAt) return null;

  const start = dateParts(new Date(stageEnteredAt));
  const end = dateParts(now);
  const startDay = Date.UTC(start.year, start.month - 1, start.day);
  const endDay = Date.UTC(end.year, end.month - 1, end.day);
  const days = Math.floor((endDay - startDay) / 86_400_000);

  return days >= STALLED_DAYS ? days : null;
}

function shortDate(value: string) {
  const [, month, day] = value.split('-');
  return `${day}/${month}`;
}

export function wonCardDateLabel(
  sale: { delivery_date: string | null; sold_at: string },
  today = saoPauloToday(),
) {
  if (sale.delivery_date) {
    const deliveryLabel =
      sale.delivery_date > today ? 'Entrega em' : 'Entregue em';
    return `${deliveryLabel} ${shortDate(sale.delivery_date)}`;
  }

  return `Vendido em ${shortDate(saoPauloDate(sale.sold_at))}`;
}
