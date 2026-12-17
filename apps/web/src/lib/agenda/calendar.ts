import {
  isWithinOpeningHours,
  openingWindow,
  TIMEZONE,
  zonedLocalDayKey,
} from '@zenthor/core';
import type { Holiday, OpeningHours } from '@zenthor/core';

export type AgendaView = 'day' | 'week' | 'month';

export type AgendaUrlState = {
  date: string;
  seller: string;
  view: AgendaView;
};

export type AgendaHoliday = Holiday & {
  label: string;
};

export type AgendaDay = {
  date: string;
  holidayLabel: string | null;
  inMonth?: boolean;
  window: ReturnType<typeof openingWindow>;
};

export type VisitSlot = {
  startsAt: Date;
  endsAt: Date;
  time: string;
};

export type VisitAppearance = 'confirmed' | 'awaiting' | 'attended' | 'no-show';

export type VisitForLayout = {
  durationMin: number;
  id: string;
  startsAt: string;
};

export type VisitLayout = VisitForLayout & {
  columnCount: number;
  columnIndex: number;
};

const VIEW_VALUES: Record<string, AgendaView> = {
  dia: 'day',
  semana: 'week',
  mes: 'month',
};
const VIEW_QUERY_VALUES: Record<AgendaView, string> = {
  day: 'dia',
  week: 'semana',
  month: 'mes',
};
const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HALF_HOUR_MS = 30 * 60 * 1000;

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export function isValidAgendaDateKey(
  value: string | undefined,
): value is string {
  if (!value || !DAY_KEY_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

export function parseAgendaUrlState(
  params: {
    data?: string | string[];
    vendedor?: string | string[];
    visao?: string | string[];
  },
  now = new Date(),
): AgendaUrlState {
  const viewValue = firstParam(params.visao);
  const sellerValue = firstParam(params.vendedor);
  const dateValue = firstParam(params.data);

  return {
    view: VIEW_VALUES[viewValue ?? ''] ?? 'week',
    date: isValidAgendaDateKey(dateValue)
      ? dateValue
      : zonedLocalDayKey(now, TIMEZONE),
    seller:
      sellerValue === 'todos' || !sellerValue
        ? 'todos'
        : UUID_PATTERN.test(sellerValue)
          ? sellerValue
          : 'todos',
  };
}

export function agendaViewQueryValue(view: AgendaView) {
  return VIEW_QUERY_VALUES[view];
}

function dateFromKey(dayKey: string) {
  if (!isValidAgendaDateKey(dayKey)) throw new RangeError('Invalid day key');
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(Date.UTC(year!, month! - 1, day!));
}

export function addDays(dayKey: string, amount: number) {
  const date = dateFromKey(dayKey);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function addMonths(dayKey: string, amount: number) {
  const date = dateFromKey(dayKey);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + amount);
  const monthEnd = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate();
  date.setUTCDate(Math.min(day, monthEnd));
  return date.toISOString().slice(0, 10);
}

function weekday(dayKey: string) {
  return dateFromKey(dayKey).getUTCDay();
}

function mondayOfWeek(dayKey: string) {
  return addDays(dayKey, -((weekday(dayKey) + 6) % 7));
}

export function getAdjacentAgendaDate(
  view: AgendaView,
  dayKey: string,
  direction: -1 | 1,
) {
  if (view === 'day') return addDays(dayKey, direction);
  if (view === 'week') return addDays(dayKey, direction * 7);
  return addMonths(dayKey, direction);
}

export function buildWeekDays(
  dayKey: string,
  hours: OpeningHours,
  holidays: AgendaHoliday[],
  timeZone = TIMEZONE,
): AgendaDay[] {
  const start = mondayOfWeek(dayKey);

  return Array.from({ length: 7 }, (_, index) => {
    const date = addDays(start, index);
    const holiday = holidays.find((item) => item.date === date);
    return {
      date,
      holidayLabel: holiday?.label ?? null,
      window: openingWindow(date, hours, holidays, timeZone),
    };
  }).filter((day) => day.holidayLabel !== null || day.window !== null);
}

export function buildMonthDays(dayKey: string): AgendaDay[] {
  const date = dateFromKey(dayKey);
  const first = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-01`;
  const last = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  );
  const start = mondayOfWeek(first);
  const end = addDays(
    last.toISOString().slice(0, 10),
    7 - ((last.getUTCDay() + 6) % 7),
  );
  const days: AgendaDay[] = [];

  for (let current = start; current < end; current = addDays(current, 1)) {
    days.push({
      date: current,
      holidayLabel: null,
      inMonth: current.slice(0, 7) === dayKey.slice(0, 7),
      window: null,
    });
  }

  return days;
}

export function monthColumnWidths(hours: OpeningHours) {
  return Array.from({ length: 7 }, (_, columnIndex) => {
    const weekdayIndex = (columnIndex + 1) % 7;
    const opening = hours.find(({ weekday: value }) => value === weekdayIndex);
    return opening &&
      !opening.closed &&
      opening.opensAt !== null &&
      opening.closesAt !== null
      ? 'minmax(0, 1fr)'
      : '36px';
  });
}

export function agendaRange(view: AgendaView, dayKey: string) {
  if (view === 'day') {
    return { start: dayKey, end: addDays(dayKey, 1) };
  }
  if (view === 'week') {
    const start = mondayOfWeek(dayKey);
    return { start, end: addDays(start, 7) };
  }

  const days = buildMonthDays(dayKey);
  const first = days[0]?.date ?? dayKey;
  const last = days.at(-1)?.date ?? dayKey;
  return { start: first, end: addDays(last, 1) };
}

function dateAtNoon(dayKey: string) {
  return new Date(`${dayKey}T12:00:00Z`);
}

function localizedDate(dayKey: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('pt-BR', {
    ...options,
    timeZone: 'UTC',
  }).format(dateAtNoon(dayKey));
}

export function formatAgendaRange(
  view: AgendaView,
  dayKey: string,
  weekDays?: AgendaDay[],
) {
  if (view === 'day') {
    const weekdayLabel = localizedDate(dayKey, { weekday: 'long' }).replace(
      '-feira',
      '',
    );
    return `${weekdayLabel}, ${localizedDate(dayKey, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })}`;
  }

  if (view === 'month') {
    return localizedDate(dayKey, { month: 'long', year: 'numeric' });
  }

  const start = weekDays?.[0]?.date ?? mondayOfWeek(dayKey);
  const end = weekDays?.at(-1)?.date ?? addDays(start, 6);
  if (start === end) {
    return localizedDate(start, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }

  const startDate = dateFromKey(start);
  const endDate = dateFromKey(end);
  const startDay = startDate.getUTCDate();
  const endDay = endDate.getUTCDate();
  const endMonthYear = localizedDate(end, { month: 'long', year: 'numeric' });

  if (
    startDate.getUTCMonth() === endDate.getUTCMonth() &&
    startDate.getUTCFullYear() === endDate.getUTCFullYear()
  ) {
    return `${startDay} a ${endDay} de ${endMonthYear}`;
  }

  return `${localizedDate(start, {
    day: 'numeric',
    month: 'long',
  })} a ${endDay} de ${endMonthYear}`;
}

export function formatAgendaDayHeader(dayKey: string) {
  const parts = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).formatToParts(dateAtNoon(dayKey));
  const weekdayLabel = parts
    .find((part) => part.type === 'weekday')
    ?.value.replace('.', '');
  const day = parts.find((part) => part.type === 'day')?.value;
  return `${weekdayLabel?.charAt(0).toLocaleUpperCase('pt-BR')}${weekdayLabel?.slice(1)} ${day}`;
}

export function formatAgendaTime(value: Date | string) {
  const date = typeof value === 'string' ? new Date(value) : value;
  const parts = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: TIMEZONE,
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === 'hour')?.value);
  const minute = parts.find((part) => part.type === 'minute')?.value ?? '00';
  return `${hour}h${minute === '00' ? '' : minute}`;
}

export function agendaMinuteOfDay(value: Date | string) {
  const date = typeof value === 'string' ? new Date(value) : value;
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: TIMEZONE,
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === 'hour')?.value);
  const minute = Number(parts.find((part) => part.type === 'minute')?.value);
  return hour * 60 + minute;
}

export function timeGridBounds(
  days: AgendaDay[],
  visits: { duration_min: number; starts_at: string }[] = [],
) {
  const windows = days.flatMap((day) =>
    day.window
      ? [
          {
            open: day.window.opensAt,
            close: day.window.closesAt,
          },
        ]
      : [],
  );
  const opens = windows.map(({ open }) => agendaMinuteOfDay(open));
  const closes = windows.map(({ close }) => agendaMinuteOfDay(close));
  const visibleDays = new Set(days.map(({ date }) => date));
  const visibleVisits = visits.filter((visit) =>
    visibleDays.has(zonedLocalDayKey(new Date(visit.starts_at), TIMEZONE)),
  );
  const openingStartHour =
    opens.length > 0 ? Math.floor(Math.min(...opens) / 60) : 8;
  const openingEndHour =
    closes.length > 0 ? Math.ceil(Math.max(...closes) / 60) : 18;

  if (visibleVisits.length === 0) {
    return { startHour: openingStartHour, endHour: openingEndHour };
  }

  const visitStarts = visibleVisits.map((visit) =>
    agendaMinuteOfDay(visit.starts_at),
  );
  const visitEnds = visibleVisits.map(
    (visit) => agendaMinuteOfDay(visit.starts_at) + visit.duration_min,
  );

  return {
    startHour: Math.min(
      openingStartHour,
      Math.floor(Math.min(...visitStarts) / 60),
    ),
    endHour: Math.max(openingEndHour, Math.ceil(Math.max(...visitEnds) / 60)),
  };
}

const MIN_TIME_GRID_PIXELS_PER_HOUR = 40;
const TIME_GRID_HEADER_AND_BORDER_HEIGHT = 46;

export function timeGridSizing(availableHeight: number, hourCount: number) {
  const hours = Math.max(1, hourCount);
  const pixelsPerHour = Math.max(
    MIN_TIME_GRID_PIXELS_PER_HOUR,
    Math.floor((availableHeight - TIME_GRID_HEADER_AND_BORDER_HEIGHT) / hours),
  );
  const height = Math.max(
    availableHeight,
    TIME_GRID_HEADER_AND_BORDER_HEIGHT + hours * pixelsPerHour,
  );
  return { height, pixelsPerHour };
}

export function generateVisitSlots({
  day,
  durationMin,
  hours,
  holidays,
  now = new Date(),
  timeZone = TIMEZONE,
}: {
  day: string;
  durationMin: number;
  hours: OpeningHours;
  holidays: AgendaHoliday[];
  now?: Date;
  timeZone?: string;
}): VisitSlot[] {
  const window = openingWindow(day, hours, holidays, timeZone);
  if (!window || durationMin <= 0) return [];

  const slots: VisitSlot[] = [];
  for (
    let start = window.opensAt.getTime();
    start + durationMin * 60_000 <= window.closesAt.getTime();
    start += HALF_HOUR_MS
  ) {
    if (start <= now.getTime()) continue;
    const startsAt = new Date(start);
    const endsAt = new Date(start + durationMin * 60_000);
    if (!isWithinOpeningHours(startsAt, endsAt, hours, holidays, timeZone)) {
      continue;
    }
    slots.push({
      startsAt,
      endsAt,
      time: new Intl.DateTimeFormat('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone,
      }).format(startsAt),
    });
  }
  return slots;
}

export function visitAppearance(
  status: string,
  confirmedAt: string | null,
): VisitAppearance | null {
  if (status === 'scheduled') return confirmedAt ? 'confirmed' : 'awaiting';
  if (status === 'attended') return 'attended';
  if (status === 'no_show') return 'no-show';
  return null;
}

export function layoutVisitOverlaps(visits: VisitForLayout[]): VisitLayout[] {
  const sorted = [...visits].sort(
    (left, right) =>
      new Date(left.startsAt).getTime() - new Date(right.startsAt).getTime(),
  );
  const clusters: VisitForLayout[][] = [];
  let current: VisitForLayout[] = [];
  let clusterEnd = Number.NEGATIVE_INFINITY;

  for (const visit of sorted) {
    const start = new Date(visit.startsAt).getTime();
    const end = start + visit.durationMin * 60_000;
    if (current.length > 0 && start >= clusterEnd) {
      clusters.push(current);
      current = [];
      clusterEnd = Number.NEGATIVE_INFINITY;
    }
    current.push(visit);
    clusterEnd = Math.max(clusterEnd, end);
  }
  if (current.length > 0) clusters.push(current);

  return clusters.flatMap((cluster) => {
    const columnsEnd: number[] = [];
    const assignments = cluster.map((visit) => {
      const start = new Date(visit.startsAt).getTime();
      const end = start + visit.durationMin * 60_000;
      let columnIndex = columnsEnd.findIndex((columnEnd) => columnEnd <= start);
      if (columnIndex < 0) columnIndex = columnsEnd.length;
      columnsEnd[columnIndex] = end;
      return { visit, columnIndex };
    });
    return assignments.map(({ visit, columnIndex }) => ({
      ...visit,
      columnCount: columnsEnd.length,
      columnIndex,
    }));
  });
}
