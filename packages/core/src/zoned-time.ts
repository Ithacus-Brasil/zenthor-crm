import { TIMEZONE, zonedDayKey } from './intl.js';

export function zonedLocalDayKey(value: Date, timeZone = TIMEZONE): string {
  if (timeZone === TIMEZONE) {
    return zonedDayKey(value);
  }

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value);
  const day = parts.find((part) => part.type === 'day')?.value ?? '';
  const month = parts.find((part) => part.type === 'month')?.value ?? '';
  const year = parts.find((part) => part.type === 'year')?.value ?? '';

  return `${year}-${month}-${day}`;
}

export function zonedLocalTimeToDate(
  dayKey: string,
  time: string,
  timeZone = TIMEZONE,
): Date {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  const timeMatch = /^([0-1]\d|2[0-3]):([0-5]\d)$/.exec(time);

  if (!dateMatch || !timeMatch) {
    throw new RangeError('Invalid local date or time');
  }

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const localDate = new Date(Date.UTC(year, month - 1, day));

  if (
    localDate.getUTCFullYear() !== year ||
    localDate.getUTCMonth() + 1 !== month ||
    localDate.getUTCDate() !== day
  ) {
    throw new RangeError('Invalid local date or time');
  }

  const target = Date.UTC(year, month - 1, day, hour, minute);
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  let instant = target;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = formatter.formatToParts(new Date(instant));
    const localYear = Number(parts.find((part) => part.type === 'year')?.value);
    const localMonth = Number(
      parts.find((part) => part.type === 'month')?.value,
    );
    const localDay = Number(parts.find((part) => part.type === 'day')?.value);
    const localHour = Number(parts.find((part) => part.type === 'hour')?.value);
    const localMinute = Number(
      parts.find((part) => part.type === 'minute')?.value,
    );
    const represented = Date.UTC(
      localYear,
      localMonth - 1,
      localDay,
      localHour,
      localMinute,
    );
    const adjustment = target - represented;

    if (adjustment === 0) {
      return new Date(instant);
    }

    instant += adjustment;
  }

  throw new RangeError('Local date and time do not exist in this time zone');
}
