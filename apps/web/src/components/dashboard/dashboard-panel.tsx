'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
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

function CardTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="text-size-card-subtitle font-semibold text-marinho">
      {children}
    </h2>
  );
}

function CardEmptyState({
  children,
  message,
}: {
  children?: ReactNode;
  message: string;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 py-6 text-center">
      <p className="max-w-xs text-size-label text-texto2">{message}</p>
      {children}
    </div>
  );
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
    <Card className="flex min-h-dashboard-card-tall flex-col gap-3.5 px-6 py-5">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <CardTitle>{ptBR.dashboard.forecast.title}</CardTitle>
        {target === null ? null : (
          <div className="flex items-center gap-2">
            <p className="text-meta">
              {isPastMonth
                ? ptBR.dashboard.forecast.targetOnly(target)
                : ptBR.dashboard.forecast.targetAndDays(
                    target,
                    forecast.remainingDays,
                  )}
            </p>
            {canEditTarget ? (
              <Button
                className="-my-1.5"
                onClick={onEditTarget}
                size="sm"
                type="button"
                variant="ghost"
              >
                {ptBR.dashboard.forecast.editTarget}
              </Button>
            ) : null}
          </div>
        )}
      </div>
      <p className="max-w-140 text-size-label text-texto2">
        {ptBR.dashboard.forecast.description}
      </p>
      {target === null ? (
        <CardEmptyState message={ptBR.dashboard.forecast.noTarget}>
          {canEditTarget ? (
            <Button
              onClick={onEditTarget}
              size="sm"
              type="button"
              variant="secondary"
            >
              {ptBR.dashboard.forecast.defineTarget}
            </Button>
          ) : null}
        </CardEmptyState>
      ) : (
        <>
          <div className="space-y-3.5">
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
              const rate =
                step.rateToSale === null || step.key === 'sales'
                  ? null
                  : ptBR.dashboard.forecast.rateToSale(
                      Math.round(step.rateToSale * 100),
                    );

              return (
                <div
                  className="grid grid-cols-dashboard-funnel-row-compact items-center gap-x-3.5 gap-y-1 sm:grid-cols-dashboard-funnel-row"
                  key={step.key}
                >
                  <span className="text-size-label font-medium text-marinho">
                    {stepLabel}
                  </span>
                  <ProgressBar
                    aria-label={stepLabel}
                    className="min-w-0"
                    label={stepLabel}
                    tone={step.key === 'sales' ? 'sales' : 'default'}
                    value={barValue}
                  />
                  <span className="whitespace-nowrap text-size-label font-semibold tabular-nums text-marinho">
                    {ptBR.dashboard.forecast.progressCount(
                      formatCount(step.current),
                      required === null
                        ? ptBR.dashboard.notAvailable
                        : formatCount(required),
                    )}
                  </span>
                  {rate ? (
                    <span className="col-span-2 col-start-2 whitespace-nowrap text-right text-meta sm:col-span-1 sm:col-start-4">
                      {rate}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
          {summary ? (
            <div className="rounded-control bg-faixa px-3.5 py-2.5">
              <p className="max-w-150 text-size-label font-medium text-marinho">
                {summary}
              </p>
            </div>
          ) : null}
        </>
      )}
    </Card>
  );
}

function OriginsCard({ data }: { data: DashboardPageData }) {
  const rows = data.metrics.leads_by_source.slice(0, 6);
  const largestCount = Math.max(0, ...rows.map(({ count }) => count));

  return (
    <Card className="flex min-h-dashboard-card-tall flex-col gap-3 px-6 py-5">
      <CardTitle>{ptBR.dashboard.origins.title}</CardTitle>
      {rows.length === 0 ? (
        <CardEmptyState message={ptBR.dashboard.origins.empty} />
      ) : (
        <div className="space-y-3">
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
                <div className="flex min-w-0 items-center gap-1.5 text-size-label">
                  <span className="min-w-0 truncate font-medium text-marinho">
                    {label}
                  </span>
                  {typeLabel ? (
                    <Tag className="shrink-0">{typeLabel}</Tag>
                  ) : null}
                  <span className="ml-auto shrink-0 pl-2 font-semibold tabular-nums text-marinho">
                    {formatCount(row.count)}
                  </span>
                </div>
                <ProgressBar
                  aria-label={label}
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
    <Card className="flex min-h-dashboard-card-short flex-col gap-2.5 px-6 py-5">
      <CardTitle>{ptBR.dashboard.losses.title}</CardTitle>
      {rows.length === 0 ? (
        <CardEmptyState message={ptBR.dashboard.losses.empty} />
      ) : (
        <div className="space-y-2.5">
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
                  className="[&>div]:bg-texto2"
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
          className="inline-flex items-center gap-1 self-start rounded-control text-size-label font-semibold text-marinho underline-offset-4 hover:underline focus-visible:shadow-focus focus-visible:outline-none"
          href={`/contatos?etapa=${encodeURIComponent(data.lostStageId)}`}
        >
          {ptBR.dashboard.losses.openRecovery}
          <ArrowRight aria-hidden="true" size={14} strokeWidth={2} />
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

  const rows = [
    ...sellers.map((seller) => ({
      conversion: percent(seller.sales, seller.qualified),
      key: seller.user_id,
      leads: formatCount(seller.leads),
      name: seller.name,
      reachedQualified: percent(seller.reached_qualified, seller.leads),
      response:
        seller.response_avg_seconds === null
          ? ptBR.dashboard.notAvailable
          : formatDuration(seller.response_avg_seconds),
      sales: formatCount(seller.sales),
      visits: formatCount(seller.visits),
    })),
    ...(showAi && data.metrics.ai
      ? [
          {
            conversion: ptBR.dashboard.notAvailable,
            key: 'ai',
            leads: formatCount(data.metrics.ai.handled),
            name: ptBR.dashboard.sellers.ai,
            reachedQualified: ptBR.dashboard.notAvailable,
            response: ptBR.dashboard.notAvailable,
            sales: ptBR.dashboard.notAvailable,
            visits: formatCount(data.metrics.ai.visits),
          },
        ]
      : []),
  ];
  const numberCellClassName = 'py-2.5 pl-2 text-right tabular-nums';

  return (
    <Card className="flex min-h-dashboard-card-short flex-col px-6 py-5">
      <CardTitle>{ptBR.dashboard.sellers.title}</CardTitle>
      {rows.length === 0 ? (
        <CardEmptyState message={ptBR.dashboard.sellers.empty} />
      ) : (
        <div className="mt-2.5 overflow-x-auto">
          <table className="w-full min-w-dashboard-table table-fixed border-collapse text-left text-size-label text-marinho">
            <colgroup>
              <col className="w-1/4" />
              <col className="w-1/12" />
              <col className="w-1/12" />
              <col className="w-1/6" />
              <col className="w-1/12" />
              <col className="w-1/12" />
              <col className="w-1/8" />
              <col />
            </colgroup>
            <thead>
              <tr className="text-caption">
                <th className="py-2.5 pr-3 font-medium" scope="col">
                  {ptBR.dashboard.sellers.columns.seller}
                </th>
                <th
                  className={`${numberCellClassName} font-medium`}
                  scope="col"
                >
                  {ptBR.dashboard.sellers.columns.leads}
                </th>
                <th
                  className={`${numberCellClassName} font-medium`}
                  scope="col"
                >
                  {ptBR.dashboard.sellers.columns.qualification}
                </th>
                <th
                  className={`${numberCellClassName} font-medium`}
                  scope="col"
                >
                  {ptBR.dashboard.sellers.columns.responseTime}
                </th>
                <th
                  className={`${numberCellClassName} font-medium`}
                  scope="col"
                >
                  {ptBR.dashboard.sellers.columns.visits}
                </th>
                <th
                  className={`${numberCellClassName} font-medium`}
                  scope="col"
                >
                  {ptBR.dashboard.sellers.columns.sales}
                </th>
                <th
                  className={`${numberCellClassName} font-medium`}
                  scope="col"
                >
                  {ptBR.dashboard.sellers.columns.conversion}
                </th>
                <td aria-hidden="true" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr className="border-t border-fio" key={row.key}>
                  <td className="py-2.5 pr-3 font-medium">{row.name}</td>
                  <td className={numberCellClassName}>{row.leads}</td>
                  <td className={numberCellClassName}>
                    {row.reachedQualified}
                  </td>
                  <td className={numberCellClassName}>{row.response}</td>
                  <td className={numberCellClassName}>{row.visits}</td>
                  <td className={numberCellClassName}>{row.sales}</td>
                  <td className={numberCellClassName}>{row.conversion}</td>
                  <td aria-hidden="true" />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function CostsHeader() {
  return (
    <div className="flex items-center justify-between gap-2">
      <CardTitle>{ptBR.dashboard.costs.title}</CardTitle>
      <Tag className="shrink-0">{ptBR.dashboard.costs.adminOnly}</Tag>
    </div>
  );
}

function CostRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-label-value gap-2 text-size-label">
      <span className="min-w-0 truncate text-texto2">{label}</span>
      <span className="whitespace-nowrap font-semibold tabular-nums text-marinho">
        {value}
      </span>
    </div>
  );
}

function CostsCard({ data }: { data: DashboardPageData }) {
  const costs = data.costs;
  if (!costs) {
    return (
      <Card className="flex min-h-dashboard-card-short flex-col gap-2 px-6 py-5">
        <CostsHeader />
        <CardEmptyState message={ptBR.dashboard.costs.loadError} />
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
    <Card className="flex min-h-dashboard-card-short flex-col gap-2 px-6 py-5">
      <CostsHeader />
      <div className="space-y-0.5">
        <p className="text-size-cost-total font-bold tabular-nums text-marinho">
          ≈ {formatCurrencyBRLWhole(total)}
        </p>
        <p className="text-meta">{periodLine}</p>
      </div>

      <section
        aria-label={ptBR.dashboard.costs.aiSection}
        className="space-y-2"
      >
        <h3 className="pt-1 text-meta font-semibold uppercase">
          {ptBR.dashboard.costs.aiSection}
        </h3>
        <CostRow
          label={ptBR.dashboard.costs.replies(costs.ai.reply.conversations)}
          value={formatCurrencyUSD(costs.ai.reply.cost_usd)}
        />
        <CostRow
          label={ptBR.dashboard.costs.transcription(
            formatNumber(costs.ai.transcription.minutes),
          )}
          value={formatCurrencyUSD(costs.ai.transcription.cost_usd)}
        />
        {costs.ai.test.cost_usd > 0 ? (
          <CostRow
            label={ptBR.dashboard.costs.tests}
            value={formatCurrencyUSD(costs.ai.test.cost_usd)}
          />
        ) : null}
        <CostRow
          label={ptBR.dashboard.costs.averagePerConversation}
          value={averageReplyCost}
        />
      </section>

      <section className="space-y-1">
        <div className="flex items-center justify-between gap-2 text-size-caption">
          <h3 className="font-medium text-marinho">
            {ptBR.dashboard.costs.monthlyLimit}
          </h3>
          <span className="whitespace-nowrap tabular-nums text-texto2">
            {ptBR.dashboard.costs.limitValue(
              formatCurrencyUSD(costs.ai.total_usd),
              formatNumber(costs.ai_budget_usd),
              budgetPercentage,
            )}
          </span>
        </div>
        <ProgressBar
          aria-label={ptBR.dashboard.costs.monthlyLimit}
          className={budgetBarClass}
          label={ptBR.dashboard.costs.monthlyLimit}
          value={totals.budgetShare * 100}
        />
      </section>

      <section className="space-y-2">
        <h3 className="pt-1 text-meta font-semibold uppercase">
          {ptBR.dashboard.costs.fixed}
        </h3>
        {costs.fixed.length === 0 ? (
          <p className="text-size-caption text-texto2">
            {ptBR.dashboard.costs.emptyFixed} —{' '}
            <Link
              className="underline underline-offset-2 hover:text-marinho"
              href="/ajustes/custos"
            >
              {ptBR.dashboard.costs.manageFixed}
            </Link>
          </p>
        ) : (
          costs.fixed.map((cost) => (
            <CostRow
              key={cost.id}
              label={cost.name}
              value={
                cost.currency === 'BRL'
                  ? formatCurrencyBRL(cost.amount)
                  : formatCurrencyUSD(cost.amount)
              }
            />
          ))
        )}
      </section>

      {costs.ai.unpriced_calls > 0 ? (
        <p className="text-size-caption text-texto2">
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
      <header className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <h1 className="text-page-title text-marinho">
            {ptBR.dashboard.title}
          </h1>
          {data.hasDemoData && data.includeDemo ? (
            <Tag className="shrink-0">{ptBR.dashboard.demoTag}</Tag>
          ) : null}
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
          {data.hasDemoData ? (
            <label className="flex items-center gap-1 text-meta">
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
          <SegmentedControl
            aria-label={ptBR.dashboard.periods.ariaLabel}
            className="h-10 *:h-8"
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
              className="!w-dashboard-month-select shrink-0"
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
        </div>
      </header>

      <section
        aria-label={ptBR.dashboard.kpis.sectionLabel}
        className="grid grid-cols-3 gap-2 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3"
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
        <KpiCard
          className="min-h-dashboard-kpi-card"
          comparison={ptBR.dashboard.kpis.qualificationComparison(
            formatCount(data.metrics.qualification.qualified),
            formatCount(data.metrics.qualification.leads),
          )}
          label={ptBR.dashboard.kpis.qualification}
          value={percent(
            data.metrics.qualification.qualified,
            data.metrics.qualification.leads,
          )}
        />
        <KpiCard
          className="min-h-dashboard-kpi-card"
          comparison={ptBR.dashboard.kpis.responseTimeComparison(
            formatCount(data.metrics.qualified_response.answered),
            formatCount(data.metrics.qualified_response.pending),
          )}
          label={ptBR.dashboard.kpis.responseTime}
          value={
            data.metrics.qualified_response.avg_seconds === null
              ? ptBR.dashboard.notAvailable
              : formatDuration(data.metrics.qualified_response.avg_seconds)
          }
        />
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-dashboard-main">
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
            ? 'grid grid-cols-1 gap-4 xl:grid-cols-dashboard-forecast'
            : 'grid grid-cols-1 gap-4 xl:grid-cols-dashboard-reports'
        }
      >
        <LossesCard data={data} />
        <SellersCard currentUserId={currentUserId} data={data} />
        {data.canManageCosts ? <CostsCard data={data} /> : null}
      </section>

      {extras.length > 0 ? (
        <p className="text-meta">{extras.join(' · ')}</p>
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
