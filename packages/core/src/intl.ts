export const TIMEZONE = 'America/Sao_Paulo';

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function getDateParts(date: Date): {
  day: string;
  month: string;
  year: string;
} {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  return {
    day: parts.find((part) => part.type === 'day')?.value ?? '',
    month: parts.find((part) => part.type === 'month')?.value ?? '',
    year: parts.find((part) => part.type === 'year')?.value ?? '',
  };
}

export function formatCurrencyBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
}

export function parseBRL(input: string): number | null {
  const value = input
    .trim()
    .replace(/^R\$\s*/i, '')
    .trim();

  if (!value || !/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(value)) {
    return null;
  }

  const parsed = Number(value.replace(/\./g, '').replace(',', '.'));

  return Number.isFinite(parsed) ? parsed : null;
}

export function normalizePhoneBR(input: string): string | null {
  if (/\p{L}/u.test(input)) {
    return null;
  }

  const trimmed = input.trim();
  const digits = trimmed.replace(/\D/g, '');
  let normalized: string | null = null;

  if (trimmed.startsWith('+')) {
    if (digits.length >= 8 && digits.length <= 15) {
      normalized = `+${digits}`;
    }
  } else if (digits.length === 10 || digits.length === 11) {
    normalized = `+55${digits}`;
  } else if (
    (digits.length === 12 || digits.length === 13) &&
    digits.startsWith('55')
  ) {
    normalized = `+${digits}`;
  }

  return normalized && /^\+[1-9]\d{7,14}$/.test(normalized) ? normalized : null;
}

export function formatPhoneBR(e164: string): string {
  const match = /^\+55(\d{2})(\d{4,5})(\d{4})$/.exec(e164);

  if (!match) {
    return e164;
  }

  return `(${match[1]}) ${match[2]}-${match[3]}`;
}

export function formatDateBR(value: Date | string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(toDate(value));
}

export function formatDateTimeBR(value: Date | string): string {
  const date = toDate(value);
  const dateText = formatDateBR(date);
  const timeText = new Intl.DateTimeFormat('pt-BR', {
    timeZone: TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);

  return `${dateText} ${timeText}`;
}

export function zonedDayKey(value: Date | string): string {
  const { day, month, year } = getDateParts(toDate(value));

  return `${year}-${month}-${day}`;
}
