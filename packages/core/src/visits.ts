import { TIMEZONE } from './intl.js';
import { zonedLocalDayKey, zonedLocalTimeToDate } from './zoned-time.js';

type TimeOfDay = `${number}${number}:${number}${number}`;

export type VisitConfirmation = {
  code: 'M5';
  scheduledFor: Date;
};

export function planVisitConfirmations({
  startsAt,
  plannedAt,
  m5,
  timeZone = TIMEZONE,
}: {
  startsAt: Date;
  plannedAt: Date;
  m5: { enabled: boolean; at: TimeOfDay };
  timeZone?: string;
}): VisitConfirmation[] {
  if (
    !Number.isFinite(startsAt.getTime()) ||
    !Number.isFinite(plannedAt.getTime())
  ) {
    throw new RangeError('Invalid visit date');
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

  return plan;
}
