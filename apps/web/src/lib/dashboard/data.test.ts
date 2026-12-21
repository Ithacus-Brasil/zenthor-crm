import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@zenthor/db';
import { describe, expect, it, vi } from 'vitest';
import {
  formatDashboardComparison,
  getDashboardForecastTiming,
  getDashboardMonthOptions,
  getDashboardMonthRange,
  getDashboardRange,
  loadDashboardPageData,
  parseDashboardState,
} from './data';

const now = new Date('2026-12-15T15:00:00.000Z');

function dashboardMetrics(
  from: string,
  to: string,
  leadsCount: number,
): Record<string, unknown> {
  return {
    range: { from, to },
    scoped: false,
    leads: { count: leadsCount, previous_count: 99 },
    qualification: { leads: leadsCount, qualified: 0 },
    leads_by_source: [],
    first_response: { count: 0, median_seconds: null, avg_seconds: null },
    qualified_response: { answered: 0, pending: 0, avg_seconds: null },
    funnel: {
      leads: leadsCount,
      qualified: 0,
      visit_scheduled: 0,
      attended: 0,
      won: 0,
    },
    visits: { scheduled: 0, attended: 0, no_show: 0 },
    sales: { count: 0, revenue: 0 },
    target: { sales_target: null, revenue_target: null },
    visit_to_sale: {
      attended: 0,
      won: 0,
      last_90_days: { attended: 0, won: 0 },
    },
    forecast_base: {
      current: { leads: leadsCount, visits: 0, negotiations: 0, sales: 0 },
      last_90_days: { leads: 0, visits: 0, negotiations: 0, sales: 0 },
    },
    losses_by_reason: [],
    losses_by_model: [],
    sellers: [],
    ai: null,
  };
}

function crmCostsSummary() {
  return {
    month: '2026-12-01',
    frozen: false,
    usd_brl_rate: 5.4,
    ai_budget_usd: 30,
    ai: {
      reply: { cost_usd: 4.82, conversations: 143 },
      transcription: { cost_usd: 0.87, minutes: 290 },
      test: { cost_usd: 0 },
      total_usd: 5.69,
      unpriced_calls: 0,
    },
    fixed: [
      {
        id: '00000000-0000-4000-8000-000000000501',
        name: 'Servidor (VPS)',
        amount: 79.99,
        currency: 'BRL',
      },
      {
        id: '00000000-0000-4000-8000-000000000502',
        name: 'Banco de dados (Supabase)',
        amount: 25,
        currency: 'USD',
      },
    ],
  };
}

describe('dashboard period ranges', () => {
  it('defaults to the current São Paulo month', () => {
    expect(parseDashboardState({}, now)).toMatchObject({
      includeDemo: true,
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

  it('excludes demo data only when the URL explicitly sets demo=0', () => {
    expect(parseDashboardState({ demo: '0' }, now).includeDemo).toBe(false);
    expect(parseDashboardState({ demo: '1' }, now).includeDemo).toBe(true);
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

describe('loadDashboardPageData', () => {
  it('uses the previous calendar month for monthly lead comparisons', async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({
        data: dashboardMetrics('2026-03-01', '2026-03-31', 12),
        error: null,
      })
      .mockResolvedValueOnce({
        data: dashboardMetrics('2026-02-01', '2026-02-28', 19),
        error: null,
      })
      .mockResolvedValueOnce({
        data: true,
        error: null,
      });
    const maybeSingle = vi.fn().mockResolvedValue({
      data: { id: '00000000-0000-4000-8000-000000000401' },
      error: null,
    });
    const eq = vi.fn(() => ({ maybeSingle }));
    const select = vi.fn(() => ({ eq }));
    const supabase = {
      rpc,
      from: vi.fn(() => ({ select })),
    } as unknown as SupabaseClient<Database>;

    const data = await loadDashboardPageData(
      supabase,
      { periodo: 'mes', mes: '2026-03' },
      new Date('2026-03-15T15:00:00.000Z'),
    );

    expect(rpc.mock.calls).toEqual([
      [
        'dashboard_metrics',
        {
          p_from: '2026-03-01',
          p_to: '2026-03-31',
          p_include_demo: true,
        },
      ],
      [
        'dashboard_metrics',
        {
          p_from: '2026-02-01',
          p_to: '2026-02-28',
          p_include_demo: true,
        },
      ],
      ['has_demo_data'],
    ]);
    expect(data.metrics.leads).toEqual({ count: 12, previous_count: 19 });
    expect(data.canManageCosts).toBe(false);
    expect(data.costs).toBeNull();
  });

  it('loads the costs summary for users who can manage costs', async () => {
    const costs = crmCostsSummary();
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({
        data: dashboardMetrics('2026-12-15', '2026-12-15', 8),
        error: null,
      })
      .mockResolvedValueOnce({
        data: dashboardMetrics('2026-12-01', '2026-12-31', 20),
        error: null,
      })
      .mockResolvedValueOnce({ data: costs, error: null })
      .mockResolvedValueOnce({ data: true, error: null });
    const maybeSingle = vi.fn().mockResolvedValue({
      data: { id: '00000000-0000-4000-8000-000000000401' },
      error: null,
    });
    const eq = vi.fn(() => ({ maybeSingle }));
    const select = vi.fn(() => ({ eq }));
    const supabase = {
      rpc,
      from: vi.fn(() => ({ select })),
    } as unknown as SupabaseClient<Database>;

    const data = await loadDashboardPageData(
      supabase,
      { periodo: 'hoje', mes: '2026-12' },
      now,
      true,
    );

    expect(rpc).toHaveBeenCalledWith('crm_costs_summary', {
      p_month: '2026-12-01',
      p_include_demo: true,
    });
    expect(data.canManageCosts).toBe(true);
    expect(data.costs).toEqual(costs);
  });

  it('passes demo=0 through metrics and CRM costs RPCs', async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({
        data: dashboardMetrics('2026-12-01', '2026-12-31', 0),
        error: null,
      })
      .mockResolvedValueOnce({
        data: dashboardMetrics('2026-11-01', '2026-11-30', 0),
        error: null,
      })
      .mockResolvedValueOnce({ data: crmCostsSummary(), error: null })
      .mockResolvedValueOnce({ data: true, error: null });
    const maybeSingle = vi.fn().mockResolvedValue({
      data: { id: '00000000-0000-4000-8000-000000000401' },
      error: null,
    });
    const eq = vi.fn(() => ({ maybeSingle }));
    const select = vi.fn(() => ({ eq }));
    const supabase = {
      rpc,
      from: vi.fn(() => ({ select })),
    } as unknown as SupabaseClient<Database>;

    const data = await loadDashboardPageData(
      supabase,
      { demo: '0', periodo: 'mes', mes: '2026-12' },
      now,
      true,
    );

    expect(rpc.mock.calls).toEqual([
      [
        'dashboard_metrics',
        {
          p_from: '2026-12-01',
          p_to: '2026-12-31',
          p_include_demo: false,
        },
      ],
      [
        'dashboard_metrics',
        {
          p_from: '2026-11-01',
          p_to: '2026-11-30',
          p_include_demo: false,
        },
      ],
      ['crm_costs_summary', { p_month: '2026-12-01', p_include_demo: false }],
      ['has_demo_data'],
    ]);
    expect(data.includeDemo).toBe(false);
    expect(data.hasDemoData).toBe(true);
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
