import { TIMEZONE } from './intl.js';
import { zonedLocalDayKey, zonedLocalTimeToDate } from './zoned-time.js';

type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
type LocalTime = `${number}${number}:${number}${number}`;

export type OpeningHours = Array<{
  weekday: Weekday;
  opensAt: LocalTime | null;
  closesAt: LocalTime | null;
  closed: boolean;
}>;

export type Holiday = {
  date: `${number}${number}${number}${number}-${number}${number}-${number}${number}`;
};

function dayDate(dayKey: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);

  if (!match) {
    throw new RangeError('Invalid day key');
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() + 1 !== month ||
    date.getUTCDate() !== day
  ) {
    throw new RangeError('Invalid day key');
  }

  return date;
}

function addDays(dayKey: string, days: number): string {
  const date = dayDate(dayKey);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function openingWindow(
  dayKey: string,
  hours: OpeningHours,
  holidays: Holiday[],
  timeZone = TIMEZONE,
): { opensAt: Date; closesAt: Date } | null {
  const date = dayDate(dayKey);

  if (holidays.some((holiday) => holiday.date === dayKey)) {
    return null;
  }

  const weekday = date.getUTCDay() as Weekday;
  const window = hours.find((entry) => entry.weekday === weekday);

  if (!window || window.closed || !window.opensAt || !window.closesAt) {
    return null;
  }

  return {
    opensAt: zonedLocalTimeToDate(dayKey, window.opensAt, timeZone),
    closesAt: zonedLocalTimeToDate(dayKey, window.closesAt, timeZone),
  };
}

export function isWithinOpeningHours(
  start: Date,
  end: Date,
  hours: OpeningHours,
  holidays: Holiday[],
  timeZone = TIMEZONE,
): boolean {
  if (
    !Number.isFinite(start.getTime()) ||
    !Number.isFinite(end.getTime()) ||
    start.getTime() >= end.getTime()
  ) {
    return false;
  }

  const startDay = zonedLocalDayKey(start, timeZone);

  if (startDay !== zonedLocalDayKey(end, timeZone)) {
    return false;
  }

  const window = openingWindow(startDay, hours, holidays, timeZone);

  return (
    window !== null &&
    start.getTime() >= window.opensAt.getTime() &&
    end.getTime() <= window.closesAt.getTime()
  );
}

export function nextOpeningTime(
  from: Date,
  hours: OpeningHours,
  holidays: Holiday[],
  timeZone = TIMEZONE,
): Date {
  if (!Number.isFinite(from.getTime())) {
    throw new RangeError('Invalid date');
  }

  const fromTime = from.getTime();
  let dayKey = zonedLocalDayKey(from, timeZone);

  for (let dayOffset = 0; dayOffset <= 14; dayOffset += 1) {
    const window = openingWindow(dayKey, hours, holidays, timeZone);

    if (window) {
      if (fromTime <= window.opensAt.getTime()) {
        return window.opensAt;
      }

      if (fromTime < window.closesAt.getTime()) {
        return from;
      }
    }

    dayKey = addDays(dayKey, 1);
  }

  throw new RangeError('No opening time found within 14 days');
}
