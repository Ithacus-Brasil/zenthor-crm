import { describe, expect, it } from 'vitest';
import {
  formatDashboardComparison,
  getDashboardForecastTiming,
  getDashboardMonthOptions,
  getDashboardMonthRange,
  getDashboardRange,
  parseDashboardState,
} from './data';

const now = new Date('2026-12-15T15:00:00.000Z');

describe('dashboard period ranges', () => {
  it('defaults to the current São Paulo month', () => {
    expect(parseDashboardState({}, now)).toMatchObject({
      period: 'mes',
      month: '2026-12',
    });
    expect(getDashboardRange('mes', '2026-12', now)).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
  });

  it('uses the São Paulo day for the today range', () => {
    expect(getDashboardRange('hoje', '2026-12', now)).toEqual({
      from: '2026-12-15',
      to: '2026-12-15',
    });
  });

  it('uses Monday through Sunday for the week containing today', () => {
    expect(getDashboardRange('semana', '2026-12', now)).toEqual({
      from: '2026-12-14',
      to: '2026-12-20',
    });
  });

  it('crosses the month boundary for the São Paulo local day', () => {
    const nearMidnightUtc = new Date('2026-12-01T02:00:00.000Z');

    expect(parseDashboardState({}, nearMidnightUtc).month).toBe('2026-11');
    expect(getDashboardRange('hoje', '2026-11', nearMidnightUtc)).toEqual({
      from: '2026-11-30',
      to: '2026-11-30',
    });
  });

  it('respects month boundaries including leap years', () => {
    expect(getDashboardMonthRange('2026-02')).toEqual({
      from: '2026-02-01',
      to: '2026-02-28',
    });
    expect(getDashboardMonthRange('2024-02')).toEqual({
      from: '2024-02-01',
      to: '2024-02-29',
    });
  });

  it('offers the current month and the previous eleven months', () => {
    expect(getDashboardMonthOptions(now).map(({ value }) => value)).toEqual([
      '2026-12',
      '2026-11',
      '2026-10',
      '2026-09',
      '2026-08',
      '2026-07',
      '2026-06',
      '2026-05',
      '2026-04',
      '2026-03',
      '2026-02',
      '2026-01',
    ]);
  });

  it('uses the full day count for past and future months and elapsed days for this month', () => {
    expect(getDashboardForecastTiming('2026-11', now)).toEqual({
      daysInMonth: 30,
      elapsedDays: 30,
    });
    expect(getDashboardForecastTiming('2026-12', now)).toEqual({
      daysInMonth: 31,
      elapsedDays: 15,
    });
    expect(getDashboardForecastTiming('2027-01', now)).toEqual({
      daysInMonth: 31,
      elapsedDays: 0,
    });
  });
});

describe('dashboard comparisons', () => {
  it('formats a positive month comparison', () => {
    expect(formatDashboardComparison(112, 100, 'mes', '2026-12')).toBe(
      '+12% em relação a novembro',
    );
  });

  it('uses the selected period labels and a signed negative percentage', () => {
    expect(formatDashboardComparison(95, 100, 'semana', '2026-12')).toBe(
      '−5% em relação à semana anterior',
    );
    expect(formatDashboardComparison(95, 100, 'hoje', '2026-12')).toBe(
      '−5% em relação a ontem',
    );
  });

  it('hides comparison when the previous period is zero', () => {
    expect(formatDashboardComparison(3, 0, 'mes', '2026-12')).toBeNull();
  });
});
