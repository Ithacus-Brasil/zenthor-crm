import { describe, expect, it } from 'vitest';
import {
  agendaRange,
  agendaViewQueryValue,
  buildMonthDays,
  buildWeekDays,
  formatAgendaDayHeader,
  formatAgendaRange,
  generateVisitSlots,
  layoutVisitOverlaps,
  monthColumnWidths,
  parseAgendaUrlState,
  timeGridBounds,
  timeGridSizing,
  visitAppearance,
} from './calendar';
import type { AgendaHoliday } from './calendar';

const hours = [
  { weekday: 0 as const, opensAt: null, closesAt: null, closed: true },
  ...[1, 2, 3, 4, 5].map((weekday) => ({
    weekday: weekday as 1 | 2 | 3 | 4 | 5,
    opensAt: '08:00' as const,
    closesAt: '18:00' as const,
    closed: false,
  })),
  {
    weekday: 6 as const,
    opensAt: '08:00' as const,
    closesAt: '12:00' as const,
    closed: false,
  },
];

describe('agenda calendar ranges', () => {
  it('defaults to week, today in São Paulo, and all sellers', () => {
    expect(
      parseAgendaUrlState({}, new Date('2026-12-13T03:00:00.000Z')),
    ).toEqual({
      view: 'week',
      date: '2026-12-13',
      seller: 'todos',
    });
  });

  it('parses Portuguese URL view values', () => {
    expect(parseAgendaUrlState({ visao: 'mes' }).view).toBe('month');
    expect(agendaViewQueryValue('day')).toBe('dia');
    expect(agendaViewQueryValue('week')).toBe('semana');
    expect(agendaViewQueryValue('month')).toBe('mes');
  });

  it('rejects invalid URL values', () => {
    expect(
      parseAgendaUrlState({
        data: '2026-02-30',
        vendedor: 'not-a-uuid',
        visao: 'year',
      }),
    ).toMatchObject({ view: 'week', seller: 'todos' });
  });

  it('builds a Monday-to-Sunday range for a week', () => {
    expect(agendaRange('week', '2026-12-16')).toEqual({
      start: '2026-12-14',
      end: '2026-12-21',
    });
  });

  it('hides closed weekdays from the week but keeps holidays', () => {
    const holidays: AgendaHoliday[] = [
      { date: '2026-12-15', label: 'Feriado local' },
    ];
    const days = buildWeekDays('2026-12-16', hours, holidays);
    expect(days.map(({ date }) => date)).toEqual([
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
    ]);
    expect(days[1]).toMatchObject({
      holidayLabel: 'Feriado local',
      window: null,
    });
  });

  it('uses the earliest opening and latest closing across visible days', () => {
    const mixedOpeningHours = hours.map((day) =>
      day.weekday === 2 ? { ...day, opensAt: '10:00' as const } : day,
    );
    const days = buildWeekDays('2026-12-14', mixedOpeningHours, []);
    const closedHours = hours.map((day) => ({
      ...day,
      closed: true,
      opensAt: null,
      closesAt: null,
    }));
    const closedDays = buildWeekDays('2026-12-14', closedHours, []);

    expect(timeGridBounds(days)).toEqual({ startHour: 8, endHour: 18 });
    expect(timeGridBounds(closedDays)).toEqual({ startHour: 8, endHour: 18 });
    expect(
      timeGridBounds(days, [
        { starts_at: '2026-12-14T10:00:00.000Z', duration_min: 60 },
        { starts_at: '2026-12-19T22:30:00.000Z', duration_min: 90 },
      ]),
    ).toEqual({ startHour: 7, endHour: 21 });
  });

  it('fits the hour scale to available height with a 40px minimum', () => {
    expect(timeGridSizing(646, 10)).toEqual({
      height: 646,
      pixelsPerHour: 60,
    });
    expect(timeGridSizing(400, 10)).toEqual({
      height: 446,
      pixelsPerHour: 40,
    });
  });

  it('builds a Monday-first month grid including adjacent dates', () => {
    const days = buildMonthDays('2026-12-14');
    expect(days[0]?.date).toBe('2026-11-30');
    expect(days.at(-1)?.date).toBe('2027-01-03');
    expect(days).toHaveLength(35);
    expect(days.find(({ date }) => date === '2026-12-01')?.inMonth).toBe(true);
    expect(days[0]?.inMonth).toBe(false);
  });

  it('narrows recurring closed weekdays in the month columns', () => {
    expect(monthColumnWidths(hours)).toEqual([
      'minmax(0, 1fr)',
      'minmax(0, 1fr)',
      'minmax(0, 1fr)',
      'minmax(0, 1fr)',
      'minmax(0, 1fr)',
      'minmax(0, 1fr)',
      '36px',
    ]);
  });

  it('formats the week and day headers in Brazilian Portuguese', () => {
    const days = buildWeekDays('2026-12-16', hours, []);
    expect(formatAgendaRange('week', '2026-12-16', days)).toBe(
      '14 a 19 de dezembro de 2026',
    );
    expect(formatAgendaRange('day', '2026-12-14')).toBe(
      'segunda, 14 de dezembro de 2026',
    );
    expect(formatAgendaDayHeader('2026-12-14')).toBe('Seg 14');
  });
});

describe('agenda visit slots', () => {
  it('fits durations inside Saturday opening hours ending at noon', () => {
    const slots = generateVisitSlots({
      day: '2026-12-19',
      durationMin: 60,
      hours,
      holidays: [],
      now: new Date('2026-12-18T12:00:00.000Z'),
    });
    expect(slots.map(({ time }) => time)).toEqual([
      '08:00',
      '08:30',
      '09:00',
      '09:30',
      '10:00',
      '10:30',
      '11:00',
    ]);
  });

  it('omits past slots and holidays', () => {
    expect(
      generateVisitSlots({
        day: '2026-12-19',
        durationMin: 30,
        hours,
        holidays: [{ date: '2026-12-19', label: 'Feriado' }],
        now: new Date('2026-12-18T12:00:00.000Z'),
      }),
    ).toEqual([]);
    expect(
      generateVisitSlots({
        day: '2026-12-19',
        durationMin: 30,
        hours,
        holidays: [],
        now: new Date('2026-12-19T15:00:00.000Z'),
      }),
    ).toEqual([]);
  });
});

describe('agenda visits', () => {
  it('maps status and confirmation state to calendar colors', () => {
    expect(visitAppearance('scheduled', '2026-12-14T12:00:00.000Z')).toBe(
      'confirmed',
    );
    expect(visitAppearance('scheduled', null)).toBe('awaiting');
    expect(visitAppearance('attended', null)).toBe('attended');
    expect(visitAppearance('no_show', null)).toBe('no-show');
    expect(visitAppearance('cancelled', null)).toBeNull();
  });

  it('splits overlapping visits into columns while reusing free columns', () => {
    const layout = layoutVisitOverlaps([
      {
        id: 'first',
        startsAt: '2026-12-14T12:00:00.000Z',
        durationMin: 60,
      },
      {
        id: 'second',
        startsAt: '2026-12-14T12:00:00.000Z',
        durationMin: 30,
      },
      {
        id: 'third',
        startsAt: '2026-12-14T12:30:00.000Z',
        durationMin: 30,
      },
    ]);
    expect(layout).toEqual([
      {
        id: 'first',
        startsAt: '2026-12-14T12:00:00.000Z',
        durationMin: 60,
        columnIndex: 0,
        columnCount: 2,
      },
      {
        id: 'second',
        startsAt: '2026-12-14T12:00:00.000Z',
        durationMin: 30,
        columnIndex: 1,
        columnCount: 2,
      },
      {
        id: 'third',
        startsAt: '2026-12-14T12:30:00.000Z',
        durationMin: 30,
        columnIndex: 1,
        columnCount: 2,
      },
    ]);
  });
});
