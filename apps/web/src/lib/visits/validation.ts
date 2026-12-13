import {
  isWithinOpeningHours,
  openingWindow,
  TIMEZONE,
  zonedLocalDayKey,
  zonedLocalTimeToDate,
} from '@zenthor/core';
import type { OpeningHours } from '@zenthor/core';
import type { AgendaHoliday } from '@/lib/agenda/calendar';

export function validateVisitSlot({
  date,
  durationMin,
  holidays,
  hours,
  now = new Date(),
  time,
}: {
  date: string;
  durationMin: number;
  holidays: AgendaHoliday[];
  hours: OpeningHours;
  now?: Date;
  time: string;
}) {
  const window = openingWindow(date, hours, holidays, TIMEZONE);
  if (!window) return 'Loja fechada neste dia.';

  let startsAt: Date;
  try {
    startsAt = zonedLocalTimeToDate(date, time, TIMEZONE);
  } catch {
    return 'Selecione uma data e horário válidos.';
  }
  const endsAt = new Date(startsAt.getTime() + durationMin * 60_000);
  if (startsAt.getTime() <= now.getTime()) {
    return 'Escolha um horário futuro.';
  }
  if (
    zonedLocalDayKey(startsAt, TIMEZONE) !== date ||
    !isWithinOpeningHours(startsAt, endsAt, hours, holidays, TIMEZONE)
  ) {
    return 'A loja está fechada neste horário. Escolha outro dia ou horário.';
  }
  return null;
}
