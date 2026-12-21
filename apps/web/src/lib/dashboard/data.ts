import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { Database } from '@zenthor/db';
import { TIMEZONE, zonedDayKey } from '@zenthor/core';
import { ptBR } from '@/lib/i18n/pt-BR';

export const dashboardPeriods = ['hoje', 'semana', 'mes'] as const;
export type DashboardPeriod = (typeof dashboardPeriods)[number];

export type DashboardRange = {
  from: string;
  to: string;
};

export type DashboardMonthOption = {
  value: string;
  label: string;
};

export type DashboardSearchParams = {
  demo?: string | string[];
  mes?: string | string[];
  periodo?: string | string[];
};

const dayKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const countSchema = z.number().int().nonnegative();
const nullableNumberSchema = z.number().nullable();
const funnelCountsSchema = z.object({
  leads: countSchema,
  visits: countSchema,
  negotiations: countSchema,
  sales: countSchema,
});

export const dashboardMetricsSchema = z.object({
  range: z.object({ from: dayKeySchema, to: dayKeySchema }),
  scoped: z.boolean(),
  leads: z.object({
    count: countSchema,
    previous_count: countSchema,
  }),
  qualification: z.object({
    leads: countSchema,
    qualified: countSchema,
  }),
  leads_by_source: z.array(
    z.object({
      source_type: z.enum(['seeds', 'nets', 'spears']).nullable(),
      source_detail_id: z.string().uuid().nullable(),
      label: z.string().nullable(),
      count: countSchema,
    }),
  ),
  first_response: z.object({
    count: countSchema,
    median_seconds: nullableNumberSchema,
    avg_seconds: nullableNumberSchema,
  }),
  qualified_response: z.object({
    answered: countSchema,
    pending: countSchema,
    avg_seconds: nullableNumberSchema,
  }),
  funnel: z.object({
    leads: countSchema,
    qualified: countSchema,
    visit_scheduled: countSchema,
    attended: countSchema,
    won: countSchema,
  }),
  visits: z.object({
    scheduled: countSchema,
    attended: countSchema,
    no_show: countSchema,
  }),
  sales: z.object({
    count: countSchema,
    revenue: z.number(),
  }),
  target: z.object({
    sales_target: countSchema.nullable(),
    revenue_target: nullableNumberSchema,
  }),
  visit_to_sale: z.object({
    attended: countSchema,
    won: countSchema,
    last_90_days: z.object({
      attended: countSchema,
      won: countSchema,
    }),
  }),
  forecast_base: z.object({
    current: funnelCountsSchema,
    last_90_days: funnelCountsSchema,
  }),
  losses_by_reason: z.array(
    z.object({
      lost_reason_id: z.string().uuid().nullable(),
      label: z.string().nullable(),
      count: countSchema,
    }),
  ),
  losses_by_model: z.array(
    z.object({
      product_id: z.string().uuid().nullable(),
      label: z.string().nullable(),
      count: countSchema,
    }),
  ),
  sellers: z.array(
    z.object({
      user_id: z.string().uuid(),
      name: z.string(),
      leads: countSchema,
      qualified: countSchema,
      reached_qualified: countSchema,
      response_avg_seconds: nullableNumberSchema,
      response_answered: countSchema,
      active_conversations: countSchema,
      visits: countSchema,
      sales: countSchema,
    }),
  ),
  ai: z
    .object({
      handled: countSchema,
      handed_off: countSchema,
      qualified: countSchema,
      visits: countSchema,
      median_seconds_to_handoff: nullableNumberSchema,
    })
    .nullable(),
});

export type DashboardMetrics = z.infer<typeof dashboardMetricsSchema>;

export const crmCostsSummarySchema = z.object({
  month: dayKeySchema,
  frozen: z.boolean(),
  usd_brl_rate: z.number().positive(),
  ai_budget_usd: z.number().positive(),
  ai: z.object({
    reply: z.object({
      cost_usd: z.number().nonnegative(),
      conversations: countSchema,
    }),
    transcription: z.object({
      cost_usd: z.number().nonnegative(),
      minutes: z.number().nonnegative(),
    }),
    test: z.object({ cost_usd: z.number().nonnegative() }),
    total_usd: z.number().nonnegative(),
    unpriced_calls: countSchema,
  }),
  fixed: z.array(
    z.object({
      id: z.string().uuid(),
      name: z.string(),
      amount: z.number().nonnegative(),
      currency: z.enum(['BRL', 'USD']),
    }),
  ),
});

export type CrmCostsSummary = z.infer<typeof crmCostsSummarySchema>;

export type DashboardState = {
  includeDemo: boolean;
  period: DashboardPeriod;
  month: string;
  months: DashboardMonthOption[];
};

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function isMonthKey(value: string | undefined): value is string {
  return Boolean(value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value));
}

function monthDate(month: string) {
  if (!isMonthKey(month)) throw new RangeError('Invalid dashboard month');
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year!, monthNumber! - 1, 1, 12));
}

function addMonths(month: string, amount: number) {
  const date = monthDate(month);
  date.setUTCMonth(date.getUTCMonth() + amount);
  return date.toISOString().slice(0, 7);
}

function formatMonthName(month: string, includeYear: boolean) {
  const formatted = new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    ...(includeYear ? { year: 'numeric' as const } : {}),
    timeZone: TIMEZONE,
  }).format(monthDate(month));

  return includeYear
    ? formatted.replace(/^./u, (letter) => letter.toLocaleUpperCase('pt-BR'))
    : formatted;
}

export function getDashboardMonthOptions(
  now = new Date(),
): DashboardMonthOption[] {
  const currentMonth = zonedDayKey(now).slice(0, 7);

  return Array.from({ length: 12 }, (_, index) => {
    const value = addMonths(currentMonth, -index);
    return { value, label: formatMonthName(value, true) };
  });
}

export function parseDashboardState(
  params: DashboardSearchParams,
  now = new Date(),
): DashboardState {
  const months = getDashboardMonthOptions(now);
  const currentMonth = months[0]?.value ?? zonedDayKey(now).slice(0, 7);
  const requestedPeriod = firstParam(params.periodo);
  const requestedMonth = firstParam(params.mes);

  return {
    period: dashboardPeriods.includes(requestedPeriod as DashboardPeriod)
      ? (requestedPeriod as DashboardPeriod)
      : 'mes',
    month:
      isMonthKey(requestedMonth) &&
      months.some(({ value }) => value === requestedMonth)
        ? requestedMonth
        : currentMonth,
    months,
    includeDemo: firstParam(params.demo) !== '0',
  };
}

function addDays(dayKey: string, amount: number) {
  const date = new Date(`${dayKey}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

export function getDashboardMonthRange(month: string): DashboardRange {
  const start = monthDate(month);
  const year = start.getUTCFullYear();
  const monthIndex = start.getUTCMonth();
  const endDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();

  return {
    from: `${month}-01`,
    to: `${month}-${String(endDay).padStart(2, '0')}`,
  };
}

export function getDashboardMonthName(month: string) {
  return formatMonthName(month, false);
}

export function getDashboardForecastTiming(month: string, now = new Date()) {
  const range = getDashboardMonthRange(month);
  const daysInMonth = Number(range.to.slice(-2));
  const currentDay = zonedDayKey(now);
  const currentMonth = currentDay.slice(0, 7);

  return {
    daysInMonth,
    elapsedDays:
      month < currentMonth
        ? daysInMonth
        : month > currentMonth
          ? 0
          : Number(currentDay.slice(-2)),
  };
}

export function getDashboardRange(
  period: DashboardPeriod,
  month: string,
  now = new Date(),
): DashboardRange {
  if (period === 'mes') return getDashboardMonthRange(month);

  const today = zonedDayKey(now);
  if (period === 'hoje') return { from: today, to: today };

  const weekday = new Date(`${today}T12:00:00.000Z`).getUTCDay();
  const monday = addDays(today, -((weekday + 6) % 7));
  return { from: monday, to: addDays(monday, 6) };
}

export function formatDashboardComparison(
  current: number,
  previous: number,
  period: DashboardPeriod,
  month: string,
): string | null {
  if (previous === 0) return null;

  const percentage = Math.round(((current - previous) / previous) * 100);
  const sign = percentage > 0 ? '+' : percentage < 0 ? '−' : '';
  const label =
    period === 'hoje'
      ? ptBR.dashboard.comparison.today
      : period === 'semana'
        ? ptBR.dashboard.comparison.week
        : ptBR.dashboard.comparison.month(
            formatMonthName(addMonths(month, -1), false),
          );

  return `${sign}${Math.abs(percentage)}% ${label}`;
}

function parseDashboardMetrics(value: unknown): DashboardMetrics {
  const result = dashboardMetricsSchema.safeParse(value);
  if (!result.success) {
    throw new Error(ptBR.dashboard.loadError);
  }

  return result.data;
}

export async function loadDashboardPageData(
  supabase: SupabaseClient<Database>,
  params: DashboardSearchParams,
  now = new Date(),
  canManageCosts = false,
) {
  const state = parseDashboardState(params, now);
  const range = getDashboardRange(state.period, state.month, now);
  const monthRange = getDashboardMonthRange(state.month);
  const previousMonthRange =
    state.period === 'mes'
      ? getDashboardMonthRange(addMonths(state.month, -1))
      : null;

  const [
    periodResult,
    monthResult,
    previousMonthResult,
    lostStageResult,
    costsResult,
    hasDemoResult,
  ] = await Promise.all([
    supabase.rpc('dashboard_metrics', {
      p_from: range.from,
      p_to: range.to,
      p_include_demo: state.includeDemo,
    }),
    state.period === 'mes'
      ? Promise.resolve(null)
      : supabase.rpc('dashboard_metrics', {
          p_from: monthRange.from,
          p_to: monthRange.to,
          p_include_demo: state.includeDemo,
        }),
    previousMonthRange
      ? supabase.rpc('dashboard_metrics', {
          p_from: previousMonthRange.from,
          p_to: previousMonthRange.to,
          p_include_demo: state.includeDemo,
        })
      : Promise.resolve(null),
    supabase
      .from('pipeline_stages')
      .select('id')
      .eq('system_kind', 'lost')
      .maybeSingle(),
    canManageCosts
      ? supabase.rpc('crm_costs_summary', {
          p_month: `${state.month}-01`,
          p_include_demo: state.includeDemo,
        })
      : Promise.resolve(null),
    supabase.rpc('has_demo_data'),
  ]);

  if (periodResult.error || !periodResult.data) {
    throw new Error(ptBR.dashboard.loadError);
  }
  if (lostStageResult.error) {
    throw new Error(ptBR.dashboard.loadError);
  }
  if (hasDemoResult.error) {
    throw new Error(ptBR.dashboard.loadError);
  }
  if (
    previousMonthRange &&
    (previousMonthResult?.error || !previousMonthResult?.data)
  ) {
    throw new Error(ptBR.dashboard.loadError);
  }
  if (canManageCosts && (costsResult?.error || !costsResult?.data)) {
    throw new Error(ptBR.dashboard.costs.loadError);
  }

  const periodMetrics = parseDashboardMetrics(periodResult.data);
  const comparisonMetrics = previousMonthResult?.data
    ? parseDashboardMetrics(previousMonthResult.data)
    : null;
  const metrics = comparisonMetrics
    ? {
        ...periodMetrics,
        leads: {
          ...periodMetrics.leads,
          previous_count: comparisonMetrics.leads.count,
        },
      }
    : periodMetrics;
  const forecastMetrics =
    state.period === 'mes'
      ? metrics
      : monthResult && !monthResult.error && monthResult.data
        ? parseDashboardMetrics(monthResult.data)
        : (() => {
            throw new Error(ptBR.dashboard.loadError);
          })();
  const costs = canManageCosts
    ? crmCostsSummarySchema.parse(costsResult?.data)
    : null;

  return {
    ...state,
    range,
    monthRange,
    forecastTiming: getDashboardForecastTiming(state.month, now),
    currentMonth: zonedDayKey(now).slice(0, 7),
    hasDemoData: hasDemoResult.data === true,
    includeDemo: state.includeDemo,
    metrics,
    forecastMetrics,
    canManageCosts,
    costs,
    lostStageId: lostStageResult.data?.id ?? null,
  };
}

export type DashboardPageData = Awaited<
  ReturnType<typeof loadDashboardPageData>
>;
