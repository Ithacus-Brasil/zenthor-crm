'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  crmCostSummary,
  formatCurrencyBRL,
  reverseFunnelForecast,
} from '@zenthor/core';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { KpiCard } from '@/components/ui/kpi-card';
import { ProgressBar } from '@/components/ui/progress-bar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Toggle } from '@/components/ui/toggle';
import { Tag } from '@/components/ui/tag';
import { ptBR } from '@/lib/i18n/pt-BR';
import {
  formatDashboardComparison,
  getDashboardMonthName,
  type DashboardPageData,
  type DashboardPeriod,
} from '@/lib/dashboard/data';
import { MonthlyTargetDialog } from './monthly-target-dialog';

type DashboardPanelProps = {
  canEditTarget: boolean;
  currentUserId: string;
  data: DashboardPageData;
};

function formatCount(value: number) {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(
    value,
  );
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(
    value,
  );
}

function formatCurrencyBRLWhole(value: number) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(value);
}

function formatCurrencyUSD(value: number) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function percent(numerator: number, denominator: number) {
  return denominator > 0
    ? `${Math.round((numerator / denominator) * 100)}%`
    : ptBR.dashboard.notAvailable;
}

function formatDuration(seconds: number) {
  const roundedSeconds = Math.round(seconds);
  if (roundedSeconds < 60) {
    return ptBR.dashboard.duration.seconds(roundedSeconds);
  }

  const minutes = Math.round(roundedSeconds / 60);
  if (minutes < 60) return ptBR.dashboard.duration.minutes(minutes);

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes > 0
    ? ptBR.dashboard.duration.hoursAndMinutes(hours, remainingMinutes)
    : ptBR.dashboard.duration.hours(hours);
}

function sourceTypeLabel(sourceType: string | null) {
  if (sourceType === 'seeds') return ptBR.dashboard.origins.types.seeds;
  if (sourceType === 'nets') return ptBR.dashboard.origins.types.nets;
  if (sourceType === 'spears') return ptBR.dashboard.origins.types.spears;
  return null;
}

function ForecastCard({
  canEditTarget,
  data,
  onEditTarget,
}: {
  canEditTarget: boolean;
  data: DashboardPageData;
  onEditTarget: () => void;
}) {
  const forecastMetrics = data.forecastMetrics;
  const target = forecastMetrics.target.sales_target;
  const current = forecastMetrics.forecast_base.current;
  const forecast = reverseFunnelForecast({
    target,
    current,
    base: forecastMetrics.forecast_base.last_90_days,
    ...data.forecastTiming,
  });
  const isPastMonth = data.month < data.currentMonth;
  const leadsRate =
    forecast.steps.find(({ key }) => key === 'leads')?.rateToSale ?? null;
  const leadsRateAvailable = leadsRate !== null && leadsRate > 0;
  const summary =
    target === null
      ? null
      : isPastMonth
        ? ptBR.dashboard.forecast.monthClosed(
            getDashboardMonthName(data.month),
            current.sales,
          )
        : current.sales >= target
          ? ptBR.dashboard.forecast.targetReached(target)
          : !leadsRateAvailable
            ? ptBR.dashboard.forecast.missingRates
            : forecast.projectedSales === null ||
                forecast.leadsPerDayNeeded === null
              ? null
              : [
                  ptBR.dashboard.forecast.projection(
                    getDashboardMonthName(data.month),
                    forecast.projectedSales,
                  ),
                  ptBR.dashboard.forecast.leadsPerDay(
                    target,
                    forecast.leadsPerDayNeeded,
                  ),
                ].join(' ');

  return (
    <Card className="min-h-dashboard-card-tall border-fio bg-branco p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-size-card-subtitle font-semibold text-marinho">
          {ptBR.dashboard.forecast.title}
        </h2>
        <div className="flex items-center gap-2">
          {target === null ? null : (
            <p className="text-meta">
              {isPastMonth
                ? ptBR.dashboard.forecast.targetOnly(target)
                : ptBR.dashboard.forecast.targetAndDays(
                    target,
                    forecast.remainingDays,
                  )}
            </p>
          )}
          {target !== null && canEditTarget ? (
            <Button
              onClick={onEditTarget}
              size="sm"
              type="button"
              variant="ghost"
            >
              {ptBR.dashboard.forecast.editTarget}
            </Button>
          ) : null}
        </div>
      </div>
      {target === null ? (
        <div className="flex min-h-dashboard-chart-short flex-col items-center justify-center gap-3 text-center">
          <p className="max-w-md text-size-label text-texto2">
            {ptBR.dashboard.forecast.noTarget}
          </p>
          {canEditTarget ? (
            <Button onClick={onEditTarget} type="button" variant="secondary">
              {ptBR.dashboard.forecast.defineTarget}
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <p className="max-w-2xl text-meta">
            {ptBR.dashboard.forecast.description}
          </p>
          <div className="space-y-3">
            {forecast.steps.map((step) => {
              const required = step.required;
              const barValue =
                required === null
                  ? 0
                  : required === 0
                    ? step.current > 0
                      ? 100
                      : 0
                    : (step.current / required) * 100;
              const stepLabel = ptBR.dashboard.forecast.steps[step.key];

              return (
                <div
                  className="grid grid-cols-dashboard-sales-row items-center gap-x-2 gap-y-1 sm:grid-cols-dashboard-sales-row-wide sm:gap-3 xl:grid-cols-dashboard-sales-row-large"
                  key={step.key}
                >
                  <span className="text-size-label font-medium text-marinho">
                    {stepLabel}
                  </span>
                  <ProgressBar
                    aria-label={stepLabel}
                    className="h-2 min-w-0"
                    label={stepLabel}
                    tone={step.key === 'sales' ? 'sales' : 'default'}
                    value={barValue}
                  />
                  <span className="text-right text-size-caption font-semibold tabular-nums text-marinho">
                    {ptBR.dashboard.forecast.progressCount(
                      formatCount(step.current),
                      required === null
                        ? ptBR.dashboard.notAvailable
                        : formatCount(required),
                    )}
                  </span>
                  <span className="col-start-2 col-span-2 text-right text-meta sm:col-start-4 sm:col-span-1">
                    {step.rateToSale === null || step.key === 'sales'
                      ? ''
                      : ptBR.dashboard.forecast.rateToSale(
                          Math.round(step.rateToSale * 100),
                        )}
                  </span>
                </div>
              );
            })}
          </div>
          {summary ? (
            <p className="rounded-control bg-faixa px-3 py-2.5 text-size-label text-marinho">
              {summary}
            </p>
          ) : null}
        </div>
      )}
    </Card>
  );
}

function OriginsCard({ data }: { data: DashboardPageData }) {
  const rows = data.metrics.leads_by_source.slice(0, 6);
  const largestCount = Math.max(0, ...rows.map(({ count }) => count));

  return (
    <Card className="min-h-dashboard-card-tall border-fio bg-branco p-5">
      <h2 className="text-size-card-subtitle font-semibold text-marinho">
        {ptBR.dashboard.origins.title}
      </h2>
      {rows.length === 0 ? (
        <p className="mt-4 text-size-label text-texto2">
          {ptBR.dashboard.origins.empty}
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          {rows.map((row) => {
            const label =
              row.source_type !== null && row.source_detail_id === null
                ? ptBR.dashboard.origins.notDetailed
                : row.source_type === null && row.source_detail_id === null
                  ? ptBR.dashboard.origins.noOrigin
                  : (row.label ?? ptBR.dashboard.origins.noOrigin);
            const typeLabel = sourceTypeLabel(row.source_type);

            return (
              <div
                className="space-y-1.5"
                key={`${row.source_type}:${row.source_detail_id}:${label}`}
              >
                <div className="flex min-w-0 items-center gap-2 text-size-label">
                  <span className="min-w-0 flex-1 truncate text-marinho">
                    {label}
                  </span>
                  {typeLabel ? <Tag>{typeLabel}</Tag> : null}
                  <span className="font-semibold tabular-nums text-marinho">
                    {formatCount(row.count)}
                  </span>
                </div>
                <ProgressBar
                  aria-label={label}
                  className="h-dashboard-chart-bar"
                  label={label}
                  value={
                    largestCount > 0 ? (row.count / largestCount) * 100 : 0
                  }
                />
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function LossesCard({ data }: { data: DashboardPageData }) {
  const rows = data.metrics.losses_by_reason.slice(0, 5);
  const largestCount = Math.max(0, ...rows.map(({ count }) => count));

  return (
    <Card className="min-h-dashboard-card-short border-fio bg-branco p-5">
      <h2 className="text-size-card-subtitle font-semibold text-marinho">
        {ptBR.dashboard.losses.title}
      </h2>
      {rows.length === 0 ? (
        <p className="mt-4 text-size-label text-texto2">
          {ptBR.dashboard.losses.empty}
        </p>
      ) : (
        <div className="mt-3 space-y-2.5">
          {rows.map((row) => {
            const label = row.label ?? ptBR.dashboard.losses.noReason;

            return (
              <div
                className="grid grid-cols-dashboard-loss-row items-center gap-2 text-size-label"
                key={row.lost_reason_id ?? label}
              >
                <span className="min-w-0 text-marinho">{label}</span>
                <ProgressBar
                  aria-label={label}
                  className="h-dashboard-chart-bar bg-faixa [&>div]:bg-texto2"
                  label={label}
                  value={
                    largestCount > 0 ? (row.count / largestCount) * 100 : 0
                  }
                />
                <span className="text-right font-semibold tabular-nums text-marinho">
                  {formatCount(row.count)}
                </span>
              </div>
            );
          })}
        </div>
      )}
      {data.lostStageId ? (
        <Link
          className="mt-4 inline-flex text-size-label font-medium text-marinho hover:underline"
          href={`/contatos?etapa=${encodeURIComponent(data.lostStageId)}`}
        >
          {ptBR.dashboard.losses.openRecovery}
        </Link>
      ) : null}
    </Card>
  );
}

function SellersCard({
  currentUserId,
  data,
}: {
  currentUserId: string;
  data: DashboardPageData;
}) {
  const sellers = data.metrics.scoped
    ? data.metrics.sellers.filter(({ user_id }) => user_id === currentUserId)
    : data.metrics.sellers;
  const showAi = !data.metrics.scoped && data.metrics.ai !== null;

  return (
    <Card className="min-h-dashboard-card-short border-fio bg-branco p-5">
      <h2 className="text-size-card-subtitle font-semibold text-marinho">
        {ptBR.dashboard.sellers.title}
      </h2>
      {sellers.length === 0 && !showAi ? (
        <p className="mt-4 text-size-label text-texto2">
          {ptBR.dashboard.sellers.empty}
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-dashboard-table border-collapse text-left text-size-caption">
            <thead>
              <tr className="border-b border-fio text-texto2">
                <th className="pb-2 pr-3 font-medium">
                  {ptBR.dashboard.sellers.columns.seller}
                </th>
                <th className="pb-2 px-2 text-right font-medium">
                  {ptBR.dashboard.sellers.columns.leads}
                </th>
                <th className="pb-2 px-2 text-right font-medium">
                  {ptBR.dashboard.sellers.columns.visits}
                </th>
                <th className="pb-2 px-2 text-right font-medium">
                  {ptBR.dashboard.sellers.columns.sales}
                </th>
                <th className="pb-2 pl-2 text-right font-medium">
                  {ptBR.dashboard.sellers.columns.conversion}
                </th>
              </tr>
            </thead>
            <tbody>
              {sellers.map((seller) => (
                <tr
                  className="border-b border-fio last:border-0"
                  key={seller.user_id}
                >
                  <td className="py-2.5 pr-3 font-medium text-marinho">
                    {seller.name}
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-marinho">
                    {formatCount(seller.leads)}
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-marinho">
                    {formatCount(seller.visits)}
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-marinho">
                    {formatCount(seller.sales)}
                  </td>
                  <td className="pl-2 py-2.5 text-right tabular-nums text-marinho">
                    {percent(seller.sales, seller.leads)}
                  </td>
                </tr>
              ))}
              {showAi && data.metrics.ai ? (
                <tr className="border-b border-fio last:border-0">
                  <td className="py-2.5 pr-3 font-medium text-marinho">
                    {ptBR.dashboard.sellers.ai}
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-marinho">
                    {formatCount(data.metrics.ai.handled)}
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-marinho">
                    {formatCount(data.metrics.ai.visits)}
                  </td>
                  <td className="px-2 py-2.5 text-right text-marinho">
                    {ptBR.dashboard.notAvailable}
                  </td>
                  <td className="pl-2 py-2.5 text-right text-marinho">
                    {ptBR.dashboard.notAvailable}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function CostsCard({ data }: { data: DashboardPageData }) {
  const costs = data.costs;
  if (!costs) {
    return (
      <Card className="min-h-dashboard-card-short border-fio bg-branco p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-size-card-subtitle font-semibold text-marinho">
            {ptBR.dashboard.costs.title}
          </h2>
          <Tag>{ptBR.dashboard.costs.adminOnly}</Tag>
        </div>
        <p className="mt-4 text-size-caption text-texto2">
          {ptBR.dashboard.costs.loadError}
        </p>
      </Card>
    );
  }

  const totals = crmCostSummary({
    aiUsdToDate: costs.ai.total_usd,
    fixed: costs.fixed,
    usdBrlRate: costs.usd_brl_rate,
    budgetUsd: costs.ai_budget_usd,
    ...data.forecastTiming,
  });
  const monthName = getDashboardMonthName(data.month);
  const isPastMonth = data.month < data.currentMonth;
  const total = isPastMonth ? totals.toDateBrl : totals.projectedBrl;
  const periodLine = isPastMonth
    ? costs.frozen
      ? ptBR.dashboard.costs.closedMonth(monthName)
      : ptBR.dashboard.costs.monthTotal(monthName)
    : data.month === data.currentMonth
      ? ptBR.dashboard.costs.projection(
          monthName,
          formatCurrencyBRLWhole(totals.toDateBrl),
        )
      : ptBR.dashboard.costs.futureProjection(monthName);
  const budgetPercentage = Math.round(totals.budgetShare * 100);
  const budgetBarClass =
    totals.budgetShare >= 1
      ? '[&>div]:bg-alerta'
      : totals.budgetShare >= 0.8
        ? '[&>div]:bg-atencao'
        : '';
  const averageReplyCost =
    costs.ai.reply.conversations > 0
      ? formatCurrencyUSD(
          costs.ai.reply.cost_usd / costs.ai.reply.conversations,
        )
      : ptBR.dashboard.notAvailable;

  return (
    <Card className="min-h-dashboard-card-short border-fio bg-branco p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-size-card-subtitle font-semibold text-marinho">
          {ptBR.dashboard.costs.title}
        </h2>
        <Tag className="shrink-0">{ptBR.dashboard.costs.adminOnly}</Tag>
      </div>
      <p className="mt-1.5 text-kpi text-marinho">
        ≈ {formatCurrencyBRLWhole(total)}
      </p>
      <p className="text-meta">{periodLine}</p>

      <section aria-label={ptBR.dashboard.costs.aiSection} className="mt-3">
        <h3 className="text-meta font-semibold uppercase tracking-wide text-texto2">
          {ptBR.dashboard.costs.aiSection}
        </h3>
        <div className="mt-1.5 space-y-1">
          <div className="grid grid-cols-label-value gap-2 text-size-caption">
            <span className="min-w-0 text-texto2">
              {ptBR.dashboard.costs.replies(costs.ai.reply.conversations)}
            </span>
            <span className="whitespace-nowrap font-semibold tabular-nums text-marinho">
              {formatCurrencyUSD(costs.ai.reply.cost_usd)}
            </span>
          </div>
          <div className="grid grid-cols-label-value gap-2 text-size-caption">
            <span className="min-w-0 text-texto2">
              {ptBR.dashboard.costs.transcription(
                formatNumber(costs.ai.transcription.minutes),
              )}
            </span>
            <span className="whitespace-nowrap font-semibold tabular-nums text-marinho">
              {formatCurrencyUSD(costs.ai.transcription.cost_usd)}
            </span>
          </div>
          {costs.ai.test.cost_usd > 0 ? (
            <div className="grid grid-cols-label-value gap-2 text-size-caption">
              <span className="min-w-0 text-texto2">
                {ptBR.dashboard.costs.tests}
              </span>
              <span className="whitespace-nowrap font-semibold tabular-nums text-marinho">
                {formatCurrencyUSD(costs.ai.test.cost_usd)}
              </span>
            </div>
          ) : null}
          <div className="grid grid-cols-label-value gap-2 text-size-caption">
            <span className="min-w-0 text-texto2">
              {ptBR.dashboard.costs.averagePerConversation}
            </span>
            <span className="whitespace-nowrap font-semibold tabular-nums text-marinho">
              {averageReplyCost}
            </span>
          </div>
        </div>
      </section>

      <section className="mt-2.5">
        <div className="flex items-center justify-between gap-2 text-size-caption">
          <h3 className="font-medium text-marinho">
            {ptBR.dashboard.costs.monthlyLimit}
          </h3>
          <span className="whitespace-nowrap text-texto2">
            {ptBR.dashboard.costs.limitValue(
              formatCurrencyUSD(costs.ai.total_usd),
              formatNumber(costs.ai_budget_usd),
              budgetPercentage,
            )}
          </span>
        </div>
        <ProgressBar
          aria-label={ptBR.dashboard.costs.monthlyLimit}
          className={`mt-1 h-dashboard-chart-bar ${budgetBarClass}`}
          label={ptBR.dashboard.costs.monthlyLimit}
          value={totals.budgetShare * 100}
        />
      </section>

      <section className="mt-2.5">
        <h3 className="text-meta font-semibold uppercase tracking-wide text-texto2">
          {ptBR.dashboard.costs.fixed}
        </h3>
        {costs.fixed.length === 0 ? (
          <p className="mt-1 text-size-caption text-texto2">
            {ptBR.dashboard.costs.emptyFixed} —{' '}
            <Link
              className="underline underline-offset-2"
              href="/ajustes/custos"
            >
              {ptBR.dashboard.costs.manageFixed}
            </Link>
          </p>
        ) : (
          <div className="mt-1 space-y-1">
            {costs.fixed.map((cost) => (
              <div
                className="grid grid-cols-label-value gap-2 text-size-caption"
                key={cost.id}
              >
                <span className="min-w-0 truncate text-texto2">
                  {cost.name}
                </span>
                <span className="whitespace-nowrap font-semibold tabular-nums text-marinho">
                  {cost.currency === 'BRL'
                    ? formatCurrencyBRL(cost.amount)
                    : formatCurrencyUSD(cost.amount)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {costs.ai.unpriced_calls > 0 ? (
        <p className="mt-2 text-size-caption text-texto2">
          {ptBR.dashboard.costs.unpricedCalls(
            formatCount(costs.ai.unpriced_calls),
          )}
        </p>
      ) : null}
    </Card>
  );
}

function formatExtras(data: DashboardPageData) {
  const segments: string[] = [];
  const response = data.metrics.first_response;

  if (
    response.count > 0 &&
    response.median_seconds !== null &&
    response.avg_seconds !== null
  ) {
    segments.push(
      ptBR.dashboard.details.firstResponse(
        formatDuration(response.median_seconds),
        formatDuration(response.avg_seconds),
      ),
    );
  }

  const completedVisits = data.metrics.visits.attended;
  const totalVisits = completedVisits + data.metrics.visits.no_show;
  if (totalVisits > 0) {
    segments.push(
      ptBR.dashboard.details.visitAttendance(
        Math.round((completedVisits / totalVisits) * 100),
      ),
    );
  }

  const ai = data.metrics.ai;
  if (
    !data.metrics.scoped &&
    ai &&
    (ai.handled > 0 || ai.handed_off > 0 || ai.qualified > 0)
  ) {
    segments.push(
      ai.median_seconds_to_handoff === null
        ? ptBR.dashboard.details.aiWithoutMedian(
            formatCount(ai.handled),
            formatCount(ai.handed_off),
            formatCount(ai.qualified),
          )
        : ptBR.dashboard.details.aiWithMedian(
            formatCount(ai.handled),
            formatCount(ai.handed_off),
            formatCount(ai.qualified),
            formatDuration(ai.median_seconds_to_handoff),
          ),
    );
  }

  return segments;
}

export function DashboardPanel({
  canEditTarget,
  currentUserId,
  data,
}: DashboardPanelProps) {
  const router = useRouter();
  const [targetDialogOpen, setTargetDialogOpen] = useState(false);
  const comparison = formatDashboardComparison(
    data.metrics.leads.count,
    data.metrics.leads.previous_count,
    data.period,
    data.month,
  );
  const scheduledShare =
    data.metrics.funnel.leads > 0
      ? ptBR.dashboard.kpis.visitShare(
          Math.round(
            (data.metrics.funnel.visit_scheduled / data.metrics.funnel.leads) *
              100,
          ),
        )
      : '';
  const target = data.metrics.target.sales_target;
  const visits90 = data.metrics.visit_to_sale.last_90_days;
  const monthLabel =
    data.months.find(({ value }) => value === data.month)?.label ?? data.month;
  const extras = formatExtras(data);

  function dashboardHref(period: DashboardPeriod, month: string) {
    const params = new URLSearchParams({ periodo: period, mes: month });
    if (!data.includeDemo) params.set('demo', '0');
    return `/painel?${params.toString()}`;
  }

  function updatePeriod(period: string) {
    if (!['hoje', 'semana', 'mes'].includes(period)) return;
    router.push(dashboardHref(period as DashboardPeriod, data.month));
  }

  function updateMonth(month: string) {
    router.push(dashboardHref('mes', month));
  }

  function updateDemo(includeDemo: boolean) {
    const params = new URLSearchParams({
      periodo: data.period,
      mes: data.month,
    });
    if (!includeDemo) params.set('demo', '0');
    router.push(`/painel?${params.toString()}`);
  }

  return (
    <div className="w-full space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <h1 className="text-2xl font-bold text-marinho">
          {ptBR.dashboard.title}
        </h1>
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl
            aria-label={ptBR.dashboard.periods.ariaLabel}
            onValueChange={updatePeriod}
            options={[
              { value: 'hoje', label: ptBR.dashboard.periods.today },
              { value: 'semana', label: ptBR.dashboard.periods.week },
              { value: 'mes', label: ptBR.dashboard.periods.month },
            ]}
            value={data.period}
          />
          <Select onValueChange={updateMonth} value={data.month}>
            <SelectTrigger
              aria-label={ptBR.dashboard.monthSelect}
              className="!w-dashboard-month-select shrink-0 bg-branco"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {data.months.map((month) => (
                <SelectItem key={month.value} value={month.value}>
                  {month.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {data.hasDemoData ? (
            <label className="flex items-center gap-2 text-meta text-texto2">
              <span id="dashboard-include-demo-label">
                {ptBR.dashboard.includeDemo}
              </span>
              <Toggle
                aria-labelledby="dashboard-include-demo-label"
                checked={data.includeDemo}
                onCheckedChange={updateDemo}
              />
            </label>
          ) : null}
        </div>
      </header>

      <section
        aria-label={ptBR.dashboard.kpis.sectionLabel}
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <KpiCard
          className="min-h-dashboard-kpi-card"
          comparison={comparison ?? ''}
          label={ptBR.dashboard.kpis.leads}
          value={formatCount(data.metrics.leads.count)}
        />
        <KpiCard
          className="min-h-dashboard-kpi-card"
          comparison={scheduledShare}
          label={ptBR.dashboard.kpis.visits}
          value={formatCount(data.metrics.visits.scheduled)}
        />
        <KpiCard
          className="min-h-dashboard-kpi-card"
          comparison={
            data.period === 'mes' && target !== null
              ? data.metrics.target.revenue_target === null
                ? ptBR.dashboard.kpis.target(target)
                : ptBR.dashboard.kpis.targetWithRevenue(
                    target,
                    formatCurrencyBRL(data.metrics.sales.revenue),
                    formatCurrencyBRL(data.metrics.target.revenue_target),
                  )
              : ''
          }
          label={
            data.period === 'hoje'
              ? ptBR.dashboard.kpis.salesToday
              : data.period === 'semana'
                ? ptBR.dashboard.kpis.salesWeek
                : ptBR.dashboard.kpis.salesMonth
          }
          value={formatCount(data.metrics.sales.count)}
        />
        <KpiCard
          className="min-h-dashboard-kpi-card"
          comparison={ptBR.dashboard.kpis.last90Days(
            percent(visits90.won, visits90.attended),
          )}
          label={ptBR.dashboard.kpis.visitConversion}
          value={percent(
            data.metrics.visit_to_sale.won,
            data.metrics.visit_to_sale.attended,
          )}
        />
      </section>

      <section className="grid gap-4 xl:grid-cols-dashboard-main">
        <ForecastCard
          canEditTarget={canEditTarget}
          data={data}
          onEditTarget={() => setTargetDialogOpen(true)}
        />
        <OriginsCard data={data} />
      </section>

      <section
        className={
          data.canManageCosts
            ? 'grid gap-4 xl:grid-cols-dashboard-forecast'
            : 'grid gap-4 xl:grid-cols-dashboard-reports'
        }
      >
        <LossesCard data={data} />
        <SellersCard currentUserId={currentUserId} data={data} />
        {data.canManageCosts ? <CostsCard data={data} /> : null}
      </section>

      {extras.length > 0 ? (
        <p className="text-meta leading-relaxed text-texto2">
          {extras.join(' · ')}
        </p>
      ) : null}

      <MonthlyTargetDialog
        month={data.month}
        monthLabel={monthLabel}
        onOpenChange={setTargetDialogOpen}
        open={targetDialogOpen}
        revenueTarget={data.forecastMetrics.target.revenue_target}
        salesTarget={data.forecastMetrics.target.sales_target}
      />
    </div>
  );
}
