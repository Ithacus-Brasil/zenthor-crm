import { TIMEZONE } from './intl.js';
import { zonedLocalDayKey, zonedLocalTimeToDate } from './zoned-time.js';

type TimeOfDay = `${number}${number}:${number}${number}`;

export type VisitConfirmation = {
  code: 'M5' | 'M6';
  scheduledFor: Date;
};

export function planVisitConfirmations({
  startsAt,
  plannedAt,
  sendM6,
  m5,
  m6,
  timeZone = TIMEZONE,
}: {
  startsAt: Date;
  plannedAt: Date;
  sendM6: boolean;
  m5: { enabled: boolean; at: TimeOfDay };
  m6: { minutesBefore: number };
  timeZone?: string;
}): VisitConfirmation[] {
  if (
    !Number.isFinite(startsAt.getTime()) ||
    !Number.isFinite(plannedAt.getTime())
  ) {
    throw new RangeError('Invalid visit date');
  }

  if (sendM6 && (!Number.isInteger(m6.minutesBefore) || m6.minutesBefore < 0)) {
    throw new RangeError('M6 minutesBefore must be a nonnegative integer');
  }

  const plan: VisitConfirmation[] = [];
  const visitDay = zonedLocalDayKey(startsAt, timeZone);
  const plannedDay = zonedLocalDayKey(plannedAt, timeZone);

  if (m5.enabled && visitDay > plannedDay) {
    const scheduledFor = zonedLocalTimeToDate(visitDay, m5.at, timeZone);

    if (scheduledFor.getTime() < startsAt.getTime()) {
      plan.push({ code: 'M5', scheduledFor });
    }
  }

  if (
    sendM6 &&
    startsAt.getTime() - plannedAt.getTime() >= 2 * 60 * 60 * 1000
  ) {
    plan.push({
      code: 'M6',
      scheduledFor: new Date(startsAt.getTime() - m6.minutesBefore * 60 * 1000),
    });
  }

  return plan;
}
